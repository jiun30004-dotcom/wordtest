import { db } from '../db'
import type { ID, Lang, Word } from '../types'
import type { CsvRow } from './csv'

type ImportRow = CsvRow & { file: number; setName: string }
const normalize = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()
const key = (w: Pick<Word, 'foreign' | 'korean'>) => JSON.stringify([normalize(w.foreign), normalize(w.korean)])

export function planImport(rows: ImportRow[], existing: Word[], lang: Lang, keep: boolean) {
  const saved = new Set(existing.filter(w => w.lang === lang).map(key))
  const seen = new Map<string, number>()
  const counts = { folder: 0, within: 0, across: 0 }
  const accepted = rows.filter(row => {
    const k = key(row)
    const previous = seen.get(k)
    seen.set(k, row.file)
    if (saved.has(k)) counts.folder++
    else if (previous === row.file) counts.within++
    else if (previous !== undefined) counts.across++
    else return true
    return keep
  })
  return { accepted, counts }
}

export function importWords(rows: ImportRow[], target: ID, name: string, lang: Lang, keep: boolean) {
  return db.transaction('rw', db.folders, db.sets, db.words, async () => {
    const fresh = target === 'new'
    if (!fresh && (await db.folders.get(target))?.lang !== lang) throw Error('저장할 폴더를 다시 선택해 주세요.')
    const existing = fresh ? [] : await db.words.where('folderId').equals(target).toArray()
    const { accepted } = planImport(rows, existing, lang, keep)
    if (!accepted.length) return null
    const now = Date.now()
    const folderId = fresh ? await db.folders.add({ name: name.trim() || '가져온 단어', lang, createdAt: now }) : target
    const sets = new Map<string, ID>()
    for (const setName of new Set(accepted.map(r => r.setName))) {
      sets.set(setName, await db.sets.add({ folderId, name: setName, createdAt: now + sets.size }))
    }
    await db.words.bulkAdd(accepted.map(({ file, setName, unit, ...word }, i) => ({
      ...word, setId: sets.get(setName)!, folderId, lang,
      starred: 0 as const, wrongCount: 0, correctCount: 0, createdAt: now + i,
    })))
    return folderId
  })
}

export function moveWords(source: ID, target: ID, ids: ID[]) {
  return db.transaction('rw', db.folders, db.sets, db.words, async () => {
    const [from, to] = await db.sets.bulkGet([source, target])
    if (!from || !to || source === target) throw Error('다른 세트를 선택해 주세요.')
    const [a, b] = await db.folders.bulkGet([from.folderId, to.folderId])
    if (!a || !b || a.lang !== b.lang) throw Error('같은 언어의 폴더로만 이동할 수 있습니다.')
    const seen = new Set((await db.words.where('setId').equals(target).toArray()).map(key))
    const changes = []
    for (const w of await db.words.bulkGet([...new Set(ids)])) {
      if (!w || w.setId !== source || w.folderId !== from.folderId || w.lang !== b.lang)
        throw Error('단어가 변경되었습니다. 다시 선택해 주세요.')
      const k = key(w)
      if (seen.has(k)) continue
      seen.add(k)
      changes.push({ key: w.id!, changes: { setId: target, folderId: to.folderId } })
    }
    return changes.length ? db.words.bulkUpdate(changes) : 0
  })
}
