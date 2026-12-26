import { queueExam } from './examSync'
import { db, uuid } from '../db'
import type { QuizSession, Word, Mode } from '../types'
import { promptAnswer, isWrong, loadSession } from './quiz'
import { addActivity, dayKey, recordBatch, recordStudy, srsMiss, stageFor, type SrsMap } from './progress'

export type Attempt = {
  id: string
  prompt: string
  answer: string
  given: string
  ok?: boolean
  partial?: boolean
}
export type Entry = {
  id: string
  day: string
  at: number
  mode: Mode | 'flash' | 'choice' | 'writing'
  title: string
  elapsed: number
  items: Attempt[]
}
export const isExam = (e: Entry) => ['sheet','focus','tts'].includes(e.mode)
export const records = async (): Promise<Entry[]> =>
  (await db.kv.where('key').startsWith('entry:').toArray()).map(row => row.value).sort((a,b) => b.at - a.at)

export async function viewRecords(view: 'exams'|'word'|'stats'|'errors', id: string, today: string, date: string, limit = 30, filter = '최근 7일'): Promise<Entry[]> {
  if (view === 'exams') {
    if (id) {
      const row = await db.kv.get('entry:' + id)
      return row && isExam(row.value) ? [row.value] : []
    }
    return (await db.kv.orderBy('examAt').reverse().limit(limit+1).toArray()).map(r=>r.value)
  }
  if (view === 'errors') {
    if (filter === '전체' || filter === '반복 오답') return records()
    return (await db.kv.where('entryDay').between(filter === '오늘' ? today : offset(today,-6),today,true,true)
      .filter(row=>row.value.items.some((i:Attempt)=>i.ok===false)).toArray()).map(r=>r.value).sort((a,b)=>b.at-a.at)
  }
  const start = offset(today,-59)
  const rows = view === 'word'
    ? await db.kv.where('entryWords').equals(id).toArray()
    : await db.kv.where('entryDay').between(start,today,true,true).toArray()
  if (view === 'stats' && (date < start || date > today)) {
    rows.push(...await db.kv.where('entryDay').equals(date).toArray())
  }
  return rows.map(r=>r.value).sort((a,b)=>b.at-a.at)
}

export async function single(item: Attempt, mode: 'flash' | 'choice' | 'writing', day: string) {
  const id = uuid()
  const value: Entry = { id, day, at: Date.now(), mode, title: '', elapsed: 0, items: [item] }
  await db.kv.add({ key: 'entry:' + id, value })
  return id
}

export function writing(w: Word) {
  const day = dayKey()
  return db.transaction('rw', db.kv, async () => {
    await single({ id: w.id!, prompt: w.foreign, answer: w.korean, given: '' }, 'writing', day)
    await recordStudy(w.id!)
    await addActivity(1, day)
  })
}

export function saveDraft(s: QuizSession) {
  return db.transaction('rw', db.kv, async () => {
    const current = await loadSession()
    if (current?.id === s.id && !current.finished) await db.kv.put({ key: 'activeQuiz', value: s })
  })
}

export function complete(s: QuizSession, shown: Map<string,Word>) {
  return db.transaction('rw', db.words, db.kv, async () => {
    const current = await loadSession()
    if (current?.id !== s.id) throw new Error('다른 시험이 열려 있어요.')
    const key = 'entry:' + s.id
    if (current.applied || await db.kv.get(key)) return
    const at = Date.now()
    const day = dayKey(new Date(at))
    const items: Attempt[] = []
    const missed: string[] = []
    let grew = 0
    for (const [i,it] of s.items.entries()) {
      if (!s.rev[i]) continue
      if (!s.res[i]) throw new Error('채점하지 않은 답안이 있어요.')
      const id = it.wordId
      const w = await db.words.get(id)
      const { prompt, answer } = promptAnswer(it, shown.get(id) ?? w, s.mode)
      const ok = !isWrong(s,i)
      items.push({ id, prompt: prompt || (s.mode === 'tts' ? '받아쓰기' : '삭제된 단어'), answer,
        given: s.typed[i]?.trim() ? s.typed[i] : s.ink[i]?.length ? '필기 (원본 미보관)' : '빈칸', ok, partial: s.res[i] === 'p' })
      if (!w) continue
      if (!ok) missed.push(id)
      const correctCount = w.correctCount + Number(ok)
      const wrongCount = w.wrongCount + Number(!ok)
      if (stageFor(correctCount, wrongCount) > stageFor(w.correctCount, w.wrongCount)) grew++
      await db.words.update(id, { correctCount, wrongCount })
    }
    const value: Entry = { id: s.id, title: s.title, mode: s.mode, at, day, elapsed: Math.max(0, at-s.startedAt), items }
    await db.kv.add({ key, value })
    await queueExam(value.id)
    await recordBatch(items)
    await srsMiss(missed)
    await addActivity(items.length, day)
    await db.kv.put({ key: 'activeQuiz', value: { ...s, finished: true, applied: true, grew } })
  })
}

export function offset(day: string, n: number) {
  const d = new Date(day + 'T12:00:00')
  d.setDate(d.getDate()+n)
  return dayKey(d)
}

export function forecast(words: Word[], srs: SrsMap, folders: string[] | null, today: string) {
  const dates = Array.from({length:7}, (_,i) => offset(today,i))
  const counts = new Map(dates.map(d => [d,0]))
  let overdue = 0
  for (const w of words) {
    if (folders && !folders.includes(w.folderId)) continue
    const due = srs[w.id!]?.due
    if (!due) continue
    if (due < today) overdue++
    else if (counts.has(due)) counts.set(due, counts.get(due)!+1)
  }
  return { counts, overdue }
}

export function score(items: Attempt[]) {
  const correct = items.filter(i => i.ok).length
  const wrong = items.filter(i => i.ok === false).length
  const total = correct + wrong
  return { correct, wrong, pct: total ? Math.round(correct*100/total) + '%' : '—' }
}
export function retryIds(items: Attempt[], live: Map<string,Word>) {
  return [...new Set(items.filter(i => i.ok === false && live.has(i.id)).map(i => i.id))]
}
