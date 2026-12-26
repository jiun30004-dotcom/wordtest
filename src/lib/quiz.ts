import { db, getSettings, uuid } from '../db'
import { gradeTyping, norm } from './grader'
import type { ID, Direction, Mode, QuizItem, QuizSession, Res, Word } from '../types'

const verdictToRes = (v: 'correct' | 'partial' | 'wrong'): Res => (v === 'correct' ? 'o' : v === 'partial' ? 'p' : 'x')

export function shuffleArr<T>(a: T[]): T[] {
  const r = [...a]
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

/** 목록에서 최대 limit개를 무작위로 뽑는다 (limit <= 0이거나 목록이 더 짧으면 그대로 반환) */
export function pickWords<T>(list: T[], limit: number): T[] {
  if (limit <= 0 || list.length <= limit) return list
  return shuffleArr(list).slice(0, limit)
}

/** 카드 암기(SRS)용 추출: 복습 예정(due) 카드를 우선하고, 남은 자리를 새 카드(fresh)에서 무작위로 채운다 */
export function pickSrsCards<T>(due: T[], fresh: T[], limit: number): T[] {
  if (limit <= 0 || due.length + fresh.length <= limit) return [...due, ...fresh]
  if (due.length >= limit) return shuffleArr(due).slice(0, limit)
  return [...due, ...shuffleArr(fresh).slice(0, limit - due.length)]
}

export function dirFor(direction: Direction, k: number): 'f2k' | 'k2f' {
  return direction === 'cross' ? (k % 2 ? 'k2f' : 'f2k') : direction
}

export function buildItems(ids: ID[], direction: Direction, shuffle: boolean): QuizItem[] {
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

let starting = false

/** 풀던 시험은 확인을 받아야 교체한다. 시작하지 않았으면 false */
export async function startQuiz(o: { wordIds: ID[]; title: string; mode: Mode; back?: QuizSession['back'] }): Promise<boolean> {
  if (starting) return false
  starting = true
  try {
    const active = await loadSession()
    if (active && !active.finished && !confirm('풀던 시험을 새 시험으로 교체할까요? 취소하면 기존 시험을 그대로 이어갈 수 있어요.')) return false
    const st = await getSettings()
    const s: QuizSession = {
      id: uuid(),
      title: o.title,
      mode: o.mode,
      direction: st.direction,
      shuffle: st.shuffle,
      input: st.input,
      strict: st.gradeMode === 'strict',
      baseIds: o.wordIds,
      items: buildItems(o.wordIds, st.direction, st.shuffle),
      pos: 0,
      typed: {}, ink: {}, res: {}, rev: {}, manualInkGrading: true,
      applied: false, finished: false,
      ttsAuto: st.ttsAuto,
      startedAt: Date.now(),
      back: o.back,
    }
    await db.kv.put({ key: 'activeQuiz', value: s })
    localStorage.setItem('inQuiz', '1')
    return true
  } finally {
    starting = false
  }
}

export async function loadSession(): Promise<QuizSession | null> {
  return ((await db.kv.get('activeQuiz'))?.value as QuizSession) ?? null
}
export async function clearSession() {
  await db.kv.delete('activeQuiz')
  localStorage.removeItem('inQuiz')
}

/** 손으로만 쓴 답. 자동으로 채점할 수 없어 맞았는지 직접 골라야 한다 */
export const handwritten = (s: QuizSession, i: number) => !s.typed[i]?.trim() && !!s.ink[i]?.length

/** 이전 시험지의 자동 정답은 직접 확인한 정답과 구분할 수 없어 다시 확인한다. */
export function prepareGrading(s: QuizSession): QuizSession {
  if (s.mode !== 'sheet' || s.manualInkGrading || s.finished) return s
  const res = { ...s.res }
  s.items.forEach((_, i) => {
    if (handwritten(s, i) && res[i] === 'o') delete res[i]
  })
  return { ...s, res, manualInkGrading: true }
}

/** 필기는 인식 결과를 기다리고 빈칸과 키보드 답안은 즉시 채점한다. */
export function revealItems(s: QuizSession, idxs: number[], words: Map<ID, Word>): QuizSession {
  const res = { ...s.res }
  const rev = { ...s.rev }
  for (const i of idxs) {
    if (rev[i]) continue
    rev[i] = true
    if (handwritten(s, i)) continue
    if (!s.typed[i]?.trim()) res[i] = 'x'
    else {
      const { answer } = promptAnswer(s.items[i], words.get(s.items[i].wordId), s.mode)
      res[i] = verdictToRes(gradeTyping(answer, s.typed[i] ?? '').verdict)
    }
  }
  return { ...s, res, rev }
}

/** 오답 판정 (엄격 모드면 부분 정답도 오답) */
export function isWrong(s: QuizSession, i: number) {
  const r = s.res[i]
  return r === 'x' || (r === 'p' && s.strict)
}

// 직접 채점한 결과는 늦게 도착한 인식 결과로 덮어쓰지 않는다.
export function gradeInk(s: QuizSession, i: number, answer: string, reading: { text: string; confidence: number }): QuizSession {
  if (!s.rev[i] || !handwritten(s, i) || s.res[i] || !norm(reading.text)) return s
  const recognized = { ...s.recognized, [i]: reading.text }
  if (!Number.isFinite(reading.confidence) || reading.confidence < 0.8 || !answer) return { ...s, recognized }
  const result = verdictToRes(gradeTyping(answer, reading.text).verdict)
  return { ...s, recognized, res: { ...s.res, [i]: result } }
}
