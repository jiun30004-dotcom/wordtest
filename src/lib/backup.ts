import type { Folder, WSet, Word } from '../types'
import type { HistoryData } from './history'

const map = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
const count = (v: number) => Number.isSafeInteger(v) && v >= 0
const validId = (v: string) => typeof v === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)
const text = (v: string) => typeof v === 'string' && v.trim().length > 0
const date = (v: string) => /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v)

export function checkHistory(h: HistoryData) {
  if (!map(h) || !map(h?.activity) || !map(h.studied) || !map(h.srs) ||
    Object.entries(h.activity).some(([k,n]) => !date(k) || !count(n)) ||
    Object.entries(h.studied).some(([id,x]) => !validId(id) || !x || !count(x.n) || !count(x.at) ||
      (x.wrongAt !== undefined && !count(x.wrongAt)) ||
      (x.hits !== undefined && (!Array.isArray(x.hits) || x.hits.length > 3 || !x.hits.every(count)))) ||
    Object.entries(h.srs).some(([id,x]) => !validId(id) || !x || !count(x.box) || x.box > 5 ||
      !date(x.due) || (x.born !== undefined && !date(x.born)) || (x.at !== undefined && !count(x.at)))) {
    throw new Error('학습 기록 형식이 올바르지 않습니다.')
  }
}

export function checkBackup(data: any) {
  if (data?.app !== 'wordtest' || ![1, 2, 3, 4].includes(data.version ?? 1) ||
    ![data.folders,data.sets,data.words].every(Array.isArray) || (data.settings != null && !map(data.settings))) {
    throw new Error('지원하지 않는 백업 파일 형식입니다.')
  }
  for (const rows of [data.folders,data.sets,data.words]) {
    const ids = new Set()
    for (const row of rows) {
      if (!row || (!validId(row.id) && !((data.version ?? 1) === 1 && count(row.id))) ||
          ids.has(row.id) || !count(row.createdAt) || '_r' in row) throw new Error('백업 항목 ID 또는 생성 시각이 잘못되었습니다.')
      ids.add(row.id)
    }
  }
  const settings = data.settings ?? {}
  if ((settings.newCards !== undefined && (!count(settings.newCards) || settings.newCards > 999)) ||
      (settings.cardFolders != null && (!Array.isArray(settings.cardFolders) || !settings.cardFolders.every(validId))) ||
      (settings.nickname !== undefined && typeof settings.nickname !== 'string') ||
      (settings.dailyGoal !== undefined && (!count(settings.dailyGoal) || !settings.dailyGoal))) {
    throw new Error('백업 설정이 올바르지 않습니다.')
  }
  if (data.version >= 3) checkHistory(data.history)
  if (data.version === 4) checkEntries(data.entries)
}

export function checkEntries(entries: import('./records').Entry[]) {
  const ids = new Set<string>()
  if (!Array.isArray(entries)) throw new Error('상세 기록이 없습니다.')
  for (const e of entries) {
    if (!e || typeof e.id !== 'string' || !(validId(e.id) || /^\d+$/.test(e.id)) || ids.has(e.id) ||
      !date(e.day) || !count(e.at) || !count(e.elapsed) || typeof e.title !== 'string' ||
      !['flash','choice','writing','sheet','focus','tts'].includes(e.mode) || !Array.isArray(e.items) ||
      e.items.some(i => !i || !validId(i.id) || ![i.prompt,i.answer,i.given].every(x => typeof x === 'string') ||
        (i.partial !== undefined && typeof i.partial !== 'boolean') ||
        (e.mode === 'writing' ? i.ok !== undefined : typeof i.ok !== 'boolean'))) {
      throw new Error('상세 기록 형식이 올바르지 않습니다.')
    }
    ids.add(e.id)
  }
}

export function checkLinks({ folders, sets, words }: {folders: Folder[]; sets: WSet[]; words: Word[]}) {
  const langs = new Map(folders.map(f => [f.id, f.lang]))
  const parents = new Map(sets.map(s => [s.id, s.folderId]))
  if (folders.some(f => !text(f.name) || !['en','es'].includes(f.lang)) ||
      sets.some(s => !text(s.name) || !langs.has(s.folderId)) ||
      words.some(w => parents.get(w.setId) !== w.folderId || !langs.has(w.folderId) || langs.get(w.folderId) !== w.lang ||
        !text(w.foreign) || !text(w.korean) || ![0,1].includes(w.starred) || !count(w.correctCount) || !count(w.wrongCount) ||
        [w.example,w.exampleKo].some(x => x != null && typeof x !== 'string'))) {
    throw new Error('폴더·세트 연결 또는 단어 정보가 잘못되었습니다.')
  }
}
