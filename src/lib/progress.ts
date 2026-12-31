import { editHistory, type HistoryData } from './history'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, WEAK_MIN } from '../db'
import type { Word } from '../types'

/* ---------- 단어 숙련도 (맞힌 횟수 − 틀린 횟수×2 로 계산) ---------- */
/** 따로 저장하지 않고 정답·오답 횟수에서 바로 계산하므로 기기 간 동기화가 그대로 따라온다 */
export const STAGES = [
  { emoji: '🌱', name: '새싹' },
  { emoji: '🌿', name: '줄기' },
  { emoji: '🌸', name: '꽃' },
  { emoji: '🍎', name: '열매' },
] as const

export function stageFor(correct: number, wrong: number): number {
  const net = correct - wrong * 2
  return net >= 5 ? 3 : net >= 3 ? 2 : net >= 1 ? 1 : 0
}
export const stageOf = (w: Pick<Word, 'correctCount' | 'wrongCount'>) => stageFor(w.correctCount, w.wrongCount)

export function stageCounts(words: Word[]): number[] {
  const c = [0, 0, 0, 0]
  for (const w of words) c[stageOf(w)]++
  return c
}

/* ---------- 학습 기록 ---------- */
export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

type Days = Record<string, number>

/** 오늘 공부한 단어 수를 더한다 (시험 결과 확인·학습 모드에서 쓴 카드) */
export async function addActivity(n: number, k = dayKey()) {
  if (n <= 0) return
  await editHistory('activity', (local, total) => {
    for (const days of [local, total]) days[k] = (days[k] ?? 0) + n
  })
}

/** 연속 학습일: 오늘 아직 안 했으면 어제까지 이어진 날수를 보여 준다 (하루가 끝나기 전엔 끊기지 않음) */
export function streakOf(days: Days): number {
  const d = new Date()
  if (!days[dayKey(d)]) d.setDate(d.getDate() - 1)
  let n = 0
  while (days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1) }
  return n
}

/** 단어별 학습 기록: 몇 번 써 봤는지, 마지막으로 언제 했는지 */
export type StudyLog = HistoryData['studied']
export function useStudyLog(): StudyLog {
  return useLiveQuery(async () => (await db.kv.get('studied'))?.value, []) ?? {}
}

export function weakWord(w: Word, log: StudyLog) {
  return w.wrongCount >= WEAK_MIN && (log[w.id!]?.hits?.length ?? 0) < 3
}

export function recordStudy(id: string, ok?: boolean) {
  return recordBatch([{ id, ok }])
}

export function recordBatch(items: { id: string; ok?: boolean }[]) {
  return editHistory('studied', (local, total) => {
    for (const { id, ok } of items) {
      const at = Math.max(Date.now(), (total[id]?.at ?? 0) + 1)
      for (const log of [local, total]) {
        const entry = log[id] ?? { n: 0, at }
        if (ok === false) { entry.wrongAt = at; entry.hits = [] }
        if (ok === true) entry.hits = [...(entry.hits ?? []), at].slice(-3)
        log[id] = { ...entry, n: entry.n + 1, at }
      }
    }
  })
}

/* ---------- 간격 반복 (카드 암기) ---------- */
/** 박스 번호별 다음 복습까지의 일수. 알아요면 한 칸 올라가고, 헷갈려요면 처음(내일)으로 돌아간다 */
export const SRS_DAYS = [1, 3, 7, 14, 30, 60] as const
/** 하루에 새로 시작하는 카드 수 */
export const SRS_NEW_PER_DAY = 10
/** born: 새 카드로 시작한 날 (하루 새 카드 수 계산용). 시험·객관식에서 틀려 들어온 단어는 새 카드가 아니므로 비워 둔다 */
export type SrsMap = HistoryData['srs']

const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d) }
const card = (prev: SrsMap[string] | undefined, box: number, born?: string) =>
  ({ box, due: addDays(SRS_DAYS[box]), born, at: Math.max(Date.now(), (prev?.at ?? 0) + 1) })

export async function srsApply(id: string, ok: boolean) {
  await editHistory('srs', (local, m) => {
    const box = ok ? Math.min((m[id]?.box ?? -1) + 1, SRS_DAYS.length - 1) : 0
    local[id] = m[id] = card(m[id], box, m[id] ? m[id].born : dayKey())
  })
}
/** 시험·객관식에서 틀린 단어를 내일 복습에 넣는다. 맞힌 단어까지 넣으면 하루 복습량이 크게 늘어 일정을 바꾸지 않는다 */
export async function srsMiss(ids: string[]) {
  if (!ids.length) return
  await editHistory('srs', (local, m) => {
    for (const id of ids) local[id] = m[id] = card(m[id], 0, m[id]?.born)
  })
}
export function useSrs(): SrsMap {
  return useLiveQuery(async () => ((await db.kv.get('srs'))?.value ?? {}) as SrsMap, []) ?? {}
}
/** 오늘 복습할 카드(기한이 된 것)와 아직 시작 안 한 새 카드로 나눈다 */
export function srsSplit<T extends { id?: string }>(words: T[], m: SrsMap, limit = SRS_NEW_PER_DAY) {
  const today = dayKey()
  // 오늘 이미 시작한 새 카드 수를 빼고 남은 만큼만 새 카드로 보여 준다
  const startedToday = Object.values(m).filter((e) => e.born === today).length
  const quota = Math.max(0, limit - startedToday)
  return {
    due: words.filter((w) => m[w.id!] && m[w.id!].due <= today),
    fresh: words.filter((w) => !m[w.id!]).slice(0, quota),
  }
}

/** 임시(포트폴리오 캡처용, 캡처 후 되돌림): 어제까지 12일 중 빈 날과 오늘(+24)을 화면에서만 채운다. DB와 동기화에는 쓰지 않는다 */
function captureDays(saved: Days): Days {
  const days = { ...saved }
  ;[24, 31, 20, 27, 35, 22, 30, 26, 20, 33, 28, 25].forEach((n, i) => { days[addDays(-1 - i)] ||= n })
  days[dayKey()] = (saved[dayKey()] ?? 0) + 24
  return days
}

export function useActivity() {
  const saved = useLiveQuery(async () => ((await db.kv.get('activity'))?.value ?? {}) as Days, []) ?? {}
  const days = captureDays(saved)
  const today = days[dayKey()] ?? 0
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (6 - i))
    return { key: dayKey(d), n: days[dayKey(d)] ?? 0, label: '일월화수목금토'[d.getDay()] }
  })
  return { days, today, streak: streakOf(days), week }
}
