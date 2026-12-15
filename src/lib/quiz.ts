import { db, getSettings } from '../db'
import type { Direction, Mode, QuizItem, QuizSession, Word } from '../types'

export function shuffleArr<T>(a: T[]): T[] {
  const r = [...a]
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

export function dirFor(direction: Direction, k: number): 'f2k' | 'k2f' {
  return direction === 'cross' ? (k % 2 ? 'k2f' : 'f2k') : direction
}

export function buildItems(ids: number[], direction: Direction, shuffle: boolean): QuizItem[] {
  const order = shuffle ? shuffleArr(ids) : [...ids]
  return order.map((wordId, k) => ({ wordId, dir: dirFor(direction, k) }))
}

export function promptAnswer(it: QuizItem, w: Word | undefined, mode: Mode) {
  if (!w) return { prompt: '', answer: '', foreignAnswer: false }
  if (mode === 'tts') return { prompt: '', answer: w.foreign, foreignAnswer: true }
  return it.dir === 'f2k'
    ? { prompt: w.foreign, answer: w.korean, foreignAnswer: false }
    : { prompt: w.korean, answer: w.foreign, foreignAnswer: true }
}

export async function startQuiz(o: { wordIds: number[]; title: string; mode: Mode; back?: QuizSession['back'] }) {
  const st = await getSettings()
  const s: QuizSession = {
    id: crypto.randomUUID?.() ?? String(Date.now()),
    title: o.title,
    mode: o.mode,
    direction: st.direction,
    shuffle: st.shuffle,
    input: st.input,
    strict: st.gradeMode === 'strict',
    baseIds: o.wordIds,
    items: buildItems(o.wordIds, st.direction, st.shuffle),
    pos: 0,
    typed: {}, ink: {}, res: {}, rev: {},
    applied: false, finished: false,
    ttsAuto: st.ttsAuto,
    startedAt: Date.now(),
    back: o.back,
  }
  await db.kv.put({ key: 'activeQuiz', value: s })
  localStorage.setItem('inQuiz', '1')
}

export async function loadSession(): Promise<QuizSession | null> {
  return ((await db.kv.get('activeQuiz'))?.value as QuizSession) ?? null
}
export async function clearSession() {
  await db.kv.delete('activeQuiz')
  localStorage.removeItem('inQuiz')
}

/** 오답 판정 (엄격 모드면 부분 정답도 오답) */
export function isWrong(s: QuizSession, i: number) {
  const r = s.res[i]
  return r === 'x' || (r === 'p' && s.strict)
}
