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
