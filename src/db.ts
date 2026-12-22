import { resetExamSync } from './lib/examSync'
import { readHistory, replaceHistory } from './lib/history'
import { checkBackup, checkLinks } from './lib/backup'
import Dexie, { type Table, type Transaction } from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Folder, ID, KV, Outbox, Settings, SyncTable, WSet, Word } from './types'

export const uuid = (): ID =>
  crypto.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })

/**
 * v2 저장소. 동기화를 위해 숫자 자동 ID 대신 UUID를 쓰고, 모든 항목에 updatedAt 을 기록한다.
 * 이전 저장소('wordtest', 숫자 ID)는 지우지 않고 남겨 두며 처음 열 때 한 번 옮겨 온다 (migrateV1).
 */
function indexEntry(row: KV) {
  if (!row.key.startsWith('entry:')) return
  const entry: import('./lib/records').Entry = row.value
  Object.assign(row, {
    entryDay: entry.day,
    entryWords: [...new Set(entry.items.map(item => item.id))],
    examAt: ['sheet','focus','tts'].includes(entry.mode) ? entry.at : undefined,
  })
}

class WordDB extends Dexie {
  folders!: Table<Folder, ID>
  sets!: Table<WSet, ID>
  words!: Table<Word, ID>
  kv!: Table<KV, string>
  outbox!: Table<Outbox, string>
  constructor() {
    super('wordtest2')
    this.version(1).stores({
      folders: 'id, lang, updatedAt',
      sets: 'id, folderId, updatedAt',
      words: 'id, setId, folderId, lang, starred, wrongCount, updatedAt',
      kv: 'key',
      outbox: 'key, table',
    })
    this.version(2).stores({ kv: 'key, entryDay, *entryWords, examAt' })
      .upgrade(tx => tx.table('kv').where('key').startsWith('entry:').modify(indexEntry))
    this.kv.hook('creating', (_, row) => { indexEntry(row) })
  }
}
export const db = new WordDB()

// ---- 변경 추적: 로컬 변경을 outbox 에 쌓아 두면 동기화가 서버로 올린다 ----
/** 서버에서 받은 항목 표시. 이 표시가 있으면 updatedAt 을 덮어쓰지 않고 outbox 에도 넣지 않는다 */
export const REMOTE = '_r'
/** 서버에서 삭제된 항목을 지우는 중인 ID (outbox 에 넣지 않음) */
export const remoteDeleting = new Set<ID>()

const pending = new WeakMap<Transaction, Outbox[]>()
let changeListener: (() => void) | null = null
export const onLocalChange = (fn: (() => void) | null) => { changeListener = fn }

export const notifyChange = () => changeListener?.()

function queue(trans: Transaction, table: SyncTable, id: ID, deleted: 0 | 1, at: number) {
  let list = pending.get(trans)
  if (!list) {
    list = []
    pending.set(trans, list)
    trans.on('complete', () => {
      const items = pending.get(trans) ?? []
      pending.delete(trans)
      if (!items.length) return
      db.outbox.bulkPut(items).then(() => changeListener?.())
    })
  }
  list.push({ key: `${table}:${id}`, table, id, deleted, at })
}

for (const name of ['folders', 'sets', 'words'] as const) {
  const t = db[name] as Table<{ id?: ID; updatedAt?: number; [REMOTE]?: 1 }, ID>
  t.hook('creating', function (_pk, obj, trans) {
    if (!obj.id) obj.id = uuid()
    if (obj[REMOTE]) { delete obj[REMOTE]; return obj.id }
    obj.updatedAt = Date.now()
    queue(trans, name, obj.id, 0, obj.updatedAt)
    return obj.id
  })
  t.hook('updating', function (mods, pk, _obj, trans) {
    if ((mods as Record<string, unknown>)[REMOTE]) return { [REMOTE]: undefined }
    const at = Date.now()
    queue(trans, name, pk as ID, 0, at)
    return { updatedAt: at }
  })
  t.hook('deleting', function (pk, _obj, trans) {
    if (remoteDeleting.has(pk as ID)) return
    queue(trans, name, pk as ID, 1, Date.now())
  })
}

export const DEFAULTS: Settings = {
  gradeMode: 'strict',
  enVoice: 'en-GB',
  fingerWrite: 'auto',
  ttsAuto: true,
  direction: 'f2k',
  shuffle: true,
  input: 'pen',
  seeded: false,
  penSize: 'm',
  dailyGoal: 20,
  newCards: 10,
  cardFolders: null,
  nickname: '',
  setSort: 'name',
  setView: 'card',
}

export async function getSettings(): Promise<Settings> {
  const r = await db.kv.get('settings')
  return { ...DEFAULTS, ...(r?.value ?? {}) }
}
export async function saveSettings(p: Partial<Settings>) {
  const cur = await getSettings()
  await db.kv.put({ key: 'settings', value: { ...cur, ...p } })
}
export function useSettings(): Settings {
  return useLiveQuery(() => getSettings(), []) ?? DEFAULTS
}

export const WEAK_MIN = 2 // 취약 단어: 오답 2회 이상


/** 폴더·세트·단어 전체 삭제 (clear() 는 삭제 기록이 남지 않아 동기화되지 않으므로 쓰지 않음) */
async function clearLibrary() {
  await db.words.toCollection().delete()
  await db.sets.toCollection().delete()
  await db.folders.toCollection().delete()
  await db.kv.delete('activeQuiz')
}

export async function deleteAllData() {
  await db.transaction('rw', db.folders, db.sets, db.words, db.kv, async () => {
    await clearLibrary()
    await replaceHistory()
    await resetExamSync()
    await db.kv.where('key').startsWith('entry:').delete()
  })
  notifyChange()
  localStorage.removeItem('inQuiz')
}

// ---- 숫자 ID(이전 버전) → UUID 변환 ----
type Old = Record<string, any>
/** 이전 형식(숫자 ID) 데이터를 UUID 로 바꿔 준다. 샘플 폴더는 기기 간 같은 ID 를 쓰도록 고정 ID 를 준다 */
export function convertLegacy(folders: Old[], sets: Old[], words: Old[]) {
  const fMap = new Map<unknown, ID>(), sMap = new Map<unknown, ID>()
  const now = Date.now()
  const outF: Folder[] = folders.map((f) => {
    const id = typeof f.id === 'string' ? f.id : sampleFolderId(f.name, f.lang) ?? uuid()
    fMap.set(f.id, id)
    return { ...f, id, updatedAt: f.updatedAt ?? now } as Folder
  })
  const outS: WSet[] = sets.map((s) => {
    const fid = fMap.get(s.folderId) ?? s.folderId
    const id = typeof s.id === 'string' ? s.id : sampleSetId(fid, s.name) ?? uuid()
    sMap.set(s.id, id)
    return { ...s, id, folderId: fid, updatedAt: s.updatedAt ?? now } as WSet
  })
  const outW: Word[] = words.map((w) => {
    const sid = sMap.get(w.setId) ?? w.setId
    const id = typeof w.id === 'string' ? w.id : sampleWordId(sid, w.foreign) ?? uuid()
    return { ...w, id, setId: sid, folderId: fMap.get(w.folderId) ?? w.folderId, updatedAt: w.updatedAt ?? now } as Word
  })
  return { folders: outF, sets: outS, words: outW }
}

// 샘플 데이터의 고정 ID (seed.ts 와 공유)
export const SAMPLE = {
  es: { folder: '샘플 · 스페인어', set: 'Unit 1 기초 단어', n: 1 },
  en: { folder: '샘플 · 영어', set: 'Day 1 필수 어휘', n: 2 },
} as const
export const fixedId = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`
const sampleFolderId = (name: string, lang: string) => {
  const s = SAMPLE[lang as 'es' | 'en']
  return s && s.folder === name ? fixedId(s.n * 1000) : null
}
const sampleSetId = (folderId: ID, name: string) => {
  for (const s of Object.values(SAMPLE)) if (folderId === fixedId(s.n * 1000) && name === s.set) return fixedId(s.n * 1000 + 1)
  return null
}
export const sampleWordIdByIndex = (lang: 'es' | 'en', i: number) => fixedId(SAMPLE[lang].n * 1000 + 100 + i)
let sampleWords: Record<'es' | 'en', string[]> | null = null
export const registerSampleWords = (w: Record<'es' | 'en', string[]>) => { sampleWords = w }
const sampleWordId = (setId: ID, foreign: string) => {
  for (const lang of ['es', 'en'] as const) {
    if (setId !== fixedId(SAMPLE[lang].n * 1000 + 1)) continue
    const i = sampleWords?.[lang].indexOf(foreign) ?? -1
    if (i >= 0) return sampleWordIdByIndex(lang, i)
  }
  return null
}

/** 이전 저장소(숫자 ID)에서 한 번만 옮겨 오기. 이전 저장소는 그대로 남겨 둔다 */
export async function migrateV1() {
  // 완료 표시는 새 저장소 안에 같은 트랜잭션으로 기록 → 두 번 옮겨지는 일이 없음
  if (await db.kv.get('migratedV1')) return
  if (!(await Dexie.exists('wordtest'))) { await db.kv.put({ key: 'migratedV1', value: Date.now() }); return }
  const old = new Dexie('wordtest')
  old.version(1).stores({ folders: '++id', sets: '++id', words: '++id', kv: 'key' })
  try {
    const [f, s, w, settings] = await Promise.all([
      old.table('folders').toArray(), old.table('sets').toArray(), old.table('words').toArray(), old.table('kv').get('settings'),
    ])
    const conv = convertLegacy(f, s, w)
    await db.transaction('rw', db.folders, db.sets, db.words, db.kv, async () => {
      if (await db.kv.get('migratedV1')) return
      await db.kv.put({ key: 'migratedV1', value: Date.now() })
      // 옮겨 온 항목은 수정 시각을 보존하기 위해 서버 항목처럼 넣고, 첫 동기화 때 전체 업로드로 올린다
      await db.folders.bulkPut(conv.folders.map((x) => ({ ...x, [REMOTE]: 1 as const })))
      await db.sets.bulkPut(conv.sets.map((x) => ({ ...x, [REMOTE]: 1 as const })))
      await db.words.bulkPut(conv.words.map((x) => ({ ...x, [REMOTE]: 1 as const })))
      if (settings) await db.kv.put({ key: 'settings', value: settings.value })
    })
    // 풀던 시험은 숫자 ID 를 참조하므로 옮기지 않음
    localStorage.removeItem('inQuiz')
  } finally {
    old.close()
  }
}

// ---- 백업 / 복원 ----
export async function exportAll() {
  return db.transaction('r', db.folders, db.sets, db.words, db.kv, async () => ({
    app: 'wordtest', version: 4, entries: (await db.kv.where('key').startsWith('entry:').toArray()).map(r => r.value), exportedAt: new Date().toISOString(),
    folders: await db.folders.toArray(), sets: await db.sets.toArray(), words: await db.words.toArray(),
    settings: (await db.kv.get('settings'))?.value ?? null, history: await readHistory(),
  }))
}

/** 백업으로 전체 교체. 이전 버전(숫자 ID) 백업도 UUID 로 바꿔서 넣는다 */
export async function importAll(data: any) {
  checkBackup(data)
  const conv = convertLegacy(data.folders, data.sets, data.words)
  checkLinks(conv)
  await db.transaction('rw', db.folders, db.sets, db.words, db.kv, async () => {
    await clearLibrary()
    if (data.version >= 3) {
      await replaceHistory(data.history)
      await resetExamSync()
      await db.kv.where('key').startsWith('entry:').delete()
      if (data.version === 4) await db.kv.bulkAdd(data.entries.map((value: import('./lib/records').Entry) => ({ key: 'entry:' + value.id, value })))
    }
    const strip = <T extends { updatedAt?: number }>(x: T) => { const { updatedAt: _u, ...rest } = x; return rest as T }
    await db.folders.bulkAdd(conv.folders.map(strip))
    await db.sets.bulkAdd(conv.sets.map(strip))
    await db.words.bulkAdd(conv.words.map(strip))
    await db.kv.put({ key: 'settings', value: { ...DEFAULTS, ...data.settings, seeded: true } })
  })
  notifyChange()
  localStorage.removeItem('inQuiz')
}

export async function deleteSet(id: ID) {
  await db.transaction('rw', db.sets, db.words, async () => {
    await db.words.where('setId').equals(id).delete()
    await db.sets.delete(id)
  })
}
export async function deleteFolder(id: ID) {
  await db.transaction('rw', db.folders, db.sets, db.words, db.outbox, async tx => {
    await db.words.where('folderId').equals(id).delete()
    await db.sets.where('folderId').equals(id).delete()
    await db.folders.delete(id)
    // 삭제 직후 앱을 닫아도 다음 동기화에서 폴더가 되살아나지 않게 함께 저장한다.
    const changes = pending.get(tx)
    if (changes?.length) {
      await db.outbox.bulkPut(changes)
      pending.delete(tx)
      tx.on('complete', notifyChange)
    }
  })
}
