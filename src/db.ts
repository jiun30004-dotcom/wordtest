import Dexie, { type Table } from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Folder, KV, Settings, WSet, Word } from './types'

class WordDB extends Dexie {
  folders!: Table<Folder, number>
  sets!: Table<WSet, number>
  words!: Table<Word, number>
  kv!: Table<KV, string>
  constructor() {
    super('wordtest')
    this.version(1).stores({
      folders: '++id, lang',
      sets: '++id, folderId',
      words: '++id, setId, folderId, lang, starred, wrongCount',
      kv: 'key',
    })
  }
}
export const db = new WordDB()

export const DEFAULTS: Settings = {
  gradeMode: 'strict',
  enVoice: 'en-GB',
  fingerWrite: 'auto',
  ttsAuto: true,
  direction: 'f2k',
  shuffle: true,
  input: 'pen',
  seeded: false,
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
export const isWeak = (w: Word) => w.wrongCount >= WEAK_MIN

// ---- 백업 / 복원 ----
export async function exportAll() {
  const [folders, sets, words, settings] = await Promise.all([
    db.folders.toArray(), db.sets.toArray(), db.words.toArray(), db.kv.get('settings'),
  ])
  return {
    app: 'wordtest', version: 1, exportedAt: new Date().toISOString(),
    folders, sets, words, settings: settings?.value ?? null,
  }
}

export async function importAll(data: any) {
  if (!data || data.app !== 'wordtest' || !Array.isArray(data.words)) throw new Error('백업 파일 형식이 올바르지 않습니다.')
  await db.transaction('rw', db.folders, db.sets, db.words, db.kv, async () => {
    await Promise.all([db.folders.clear(), db.sets.clear(), db.words.clear(), db.kv.delete('activeQuiz')])
    await db.folders.bulkPut(data.folders ?? [])
    await db.sets.bulkPut(data.sets ?? [])
    await db.words.bulkPut(data.words ?? [])
    if (data.settings) await db.kv.put({ key: 'settings', value: { ...DEFAULTS, ...data.settings, seeded: true } })
  })
  localStorage.removeItem('inQuiz')
}

export async function deleteSet(id: number) {
  await db.transaction('rw', db.sets, db.words, async () => {
    await db.words.where('setId').equals(id).delete()
    await db.sets.delete(id)
  })
}
export async function deleteFolder(id: number) {
  await db.transaction('rw', db.folders, db.sets, db.words, async () => {
    await db.words.where('folderId').equals(id).delete()
    await db.sets.where('folderId').equals(id).delete()
    await db.folders.delete(id)
  })
}
