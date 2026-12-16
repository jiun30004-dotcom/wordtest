import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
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

/* ---------- 학습 기록 (이 기기에만 저장) ---------- */
export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

type Days = Record<string, number>

/** 오늘 공부한 단어 수를 더한다 (시험 결과 확인·학습 모드에서 쓴 카드) */
export async function addActivity(n: number) {
  if (n <= 0) return
  await db.transaction('rw', db.kv, async () => {
    const days: Days = { ...((await db.kv.get('activity'))?.value ?? {}) }
    const k = dayKey()
    days[k] = (days[k] ?? 0) + n
    await db.kv.put({ key: 'activity', value: days })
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

/** 단어별 학습 기록 (이 기기에만 저장): 몇 번 써 봤는지, 마지막으로 언제 했는지 */
export type StudyLog = Record<string, { n: number; at: number }>
export async function recordStudy(id: string) {
  await db.transaction('rw', db.kv, async () => {
    const log: StudyLog = { ...((await db.kv.get('studied'))?.value ?? {}) }
    log[id] = { n: (log[id]?.n ?? 0) + 1, at: Date.now() }
    await db.kv.put({ key: 'studied', value: log })
  })
}
export function useStudyLog(): StudyLog {
  return useLiveQuery(async () => ((await db.kv.get('studied'))?.value ?? {}) as StudyLog, []) ?? {}
}
export function agoText(t: number): string {
  const days = Math.round((new Date(dayKey()).getTime() - new Date(dayKey(new Date(t))).getTime()) / 86400000)
  return days <= 0 ? '오늘' : days === 1 ? '어제' : `${days}일 전`
}

/* ---------- 간격 반복 (카드 암기, 이 기기에만 저장) ---------- */
/** 박스 번호별 다음 복습까지의 일수. 알아요면 한 칸 올라가고, 헷갈려요면 처음(내일)으로 돌아간다 */
export const SRS_DAYS = [1, 3, 7, 14, 30, 60] as const
/** 하루에 새로 시작하는 카드 수 */
export const SRS_NEW_PER_DAY = 10
/** born: 처음 카드로 시작한 날 (하루 새 카드 수 계산용) */
export type SrsMap = Record<string, { box: number; due: string; born?: string }>

const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d) }

export async function srsApply(id: string, ok: boolean) {
  await db.transaction('rw', db.kv, async () => {
    const m: SrsMap = { ...((await db.kv.get('srs'))?.value ?? {}) }
    const box = ok ? Math.min((m[id]?.box ?? -1) + 1, SRS_DAYS.length - 1) : 0
    m[id] = { box, due: addDays(SRS_DAYS[box]), born: m[id]?.born ?? dayKey() }
    await db.kv.put({ key: 'srs', value: m })
  })
}
export function useSrs(): SrsMap {
  return useLiveQuery(async () => ((await db.kv.get('srs'))?.value ?? {}) as SrsMap, []) ?? {}
}
/** 오늘 복습할 카드(기한이 된 것)와 아직 시작 안 한 새 카드로 나눈다 */
export function srsSplit<T extends { id?: string }>(words: T[], m: SrsMap) {
  const today = dayKey()
  // 오늘 이미 시작한 새 카드 수를 빼고 남은 만큼만 새 카드로 보여 준다
  const startedToday = Object.values(m).filter((e) => e.born === today).length
  const quota = Math.max(0, SRS_NEW_PER_DAY - startedToday)
  return {
    due: words.filter((w) => m[w.id!] && m[w.id!].due <= today),
    fresh: words.filter((w) => !m[w.id!]).slice(0, quota),
  }
}

export function useActivity() {
  const days = useLiveQuery(async () => ((await db.kv.get('activity'))?.value ?? {}) as Days, []) ?? {}
  const today = days[dayKey()] ?? 0
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (6 - i))
    return { key: dayKey(d), n: days[dayKey(d)] ?? 0, label: '일월화수목금토'[d.getDay()] }
  })
  return { days, today, streak: streakOf(days), week }
}
