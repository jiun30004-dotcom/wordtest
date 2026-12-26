import VokuMotion from '../components/VokuMotion'
import { LoadingState } from '../components/Feedback'
import { useEffect, useState } from 'react'
import { ArrowLeft, Home as HomeIcon, RefreshCw, RotateCcw, Star } from 'lucide-react'
import { db } from '../db'
import { useActivity } from '../lib/progress'
import { clearSession, isWrong, loadSession, promptAnswer, startQuiz } from '../lib/quiz'
import type { ID, QuizSession, Word } from '../types'
import type { Route } from '../App'

export default function Result({ go }: { go: (r: Route) => void }) {
  const [s, setS] = useState<QuizSession | null>(null)
  const [words, setWords] = useState<Map<ID, Word>>(new Map())
  const { today, streak } = useActivity()

  useEffect(() => {
    ;(async () => {
      const cur = await loadSession()
      if (!cur) return go({ n: 'home' })
      const ws = await db.words.bulkGet(cur.baseIds)
      setWords(new Map(ws.filter(Boolean).map((w) => [w!.id!, w!])))
      setS(cur)
    })()
  }, [go])
  if (!s) return <LoadingState />

  const done = s.items.map((it, i) => ({ it, i })).filter(({ i }) => s.rev[i])
  const wrong = done.filter(({ i }) => isWrong(s, i))
  const ok = done.length - wrong.length
  const starred = [...new Set(done.map(({ it }) => it.wordId))].filter((id) => words.get(id)?.starred)
  const wrongIds = wrong.map(({ it }) => it.wordId)
  const pct = done.length ? Math.round((ok / done.length) * 100) : 0
  const backLabel = s.back?.n === 'set' ? '세트로' : s.back?.n === 'folder' ? '폴더로' : s.back?.n === 'tests' ? '시험으로' : '홈으로'
  const leave = async () => { await clearSession(); go(s.back ?? { n: 'home' }) }

  const again = async (ids: ID[], label: string) => {
    if (!ids.length) return
    if (await startQuiz({ wordIds: ids, title: `${s.title.split(' · ')[0]} · ${label}`, mode: s.mode, back: s.back })) go({ n: 'quiz' })
  }

  const perfect = done.length > 0 && !wrong.length
  const cheer = !done.length ? '채점한 문제가 없어요' : perfect ? '모두 맞혔어요!' :
    pct >= 60 ? '잘했어요!' : '한 번 더 도전해 봐요!'

  return (
    <main className="voku exam">
      <div className="max-w-3xl mx-auto px-4 md:px-8 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <header className="flex items-center gap-2 py-4 md:py-6">
          <button className="w-11 h-11 -ml-2 grid place-items-center shrink-0" aria-label="뒤로 가기" onClick={leave}>
            <ArrowLeft size={22} />
          </button>
          <div className="min-w-0">
            <h1 className="font-bold text-lg md:text-xl">시험 결과</h1>
            <p className="text-sm text-sub truncate" title={s.title}>{s.title}</p>
          </div>
        </header>

        <section className="bg-accent-soft rounded-3xl p-4 md:p-6 tabular-nums">
          <div className="flex items-center justify-between gap-2 px-1 md:px-5">
            <div>
              <h2 className="font-bold md:text-xl break-keep">{cheer}</h2>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="text-sm font-semibold text-sub">정답률</span>
                <strong className="text-4xl md:text-5xl text-accent">{done.length ? pct + '%' : '—'}</strong>
              </div>
            </div>
            <VokuMotion motion={perfect ? 'jump' : 'nod'} className="w-1/3 max-w-28 md:max-w-36" />
          </div>
          <div className="my-4 h-2 bg-white rounded-full">
            <div className="h-full bg-accent rounded-full" style={{ width: pct + '%' }} />
          </div>
          <dl className="grid grid-cols-3 text-center bg-white rounded-2xl py-3 divide-x divide-[var(--line)]">
            <div><dt className="text-sm text-sub">정답</dt><dd className="font-bold text-2xl">{ok}</dd></div>
            <div><dt className="text-sm text-sub">오답</dt><dd className="font-bold text-2xl">{wrong.length}</dd></div>
            <div>
              <dt className="flex items-center justify-center gap-1 text-sm text-sub"><Star size={15} className="favorite-star" />별표</dt>
              <dd className="font-bold text-2xl">{starred.length}</dd>
            </div>
          </dl>
        </section>
        <p className="text-center text-sm text-sub my-4">{streak}일 연속 학습 · 오늘 {today}단어</p>

        <div className="grid grid-cols-2 gap-2">
          {!!wrongIds.length && (
            <button className="action primary col-span-2 h-[52px]" onClick={() => again(wrongIds, '오답 재시험')}>
              <RotateCcw size={17} /> 틀린 단어만 다시 풀기 ({wrongIds.length})
            </button>
          )}
          {!!starred.length && (
            <button className="action col-span-2" onClick={() => again(starred, '별표 재시험')}>
              <Star size={16} className="favorite-star" /> 별표 단어만 ({starred.length})
            </button>
          )}
          <button className={wrong.length ? 'action' : 'action primary'} onClick={() => again(s.baseIds, '다시')}>
            <RefreshCw size={16} /> 전체 다시 풀기
          </button>
          <button className="action" onClick={leave}>
            {s.back ? <ArrowLeft size={16} /> : <HomeIcon size={16} />} {backLabel}
          </button>
        </div>

        {!!wrong.length && (
          <section className="mt-7">
            <h2 className="font-bold mb-3">틀린 단어 <span className="text-accent">{wrong.length}</span></h2>
            <ul className="rounded-2xl border border-[var(--line)] bg-white divide-y divide-[var(--line)]">
              {wrong.map(({ it, i }) => {
                const w = words.get(it.wordId)
                const mine = s.typed[i]?.trim() || s.recognized?.[i]
                const { foreignAnswer } = promptAnswer(it, w, s.mode)
                return (
                  <li key={i} className="flex items-start p-4 gap-3">
                    <div className="flex-1 min-w-0 break-words md:grid md:grid-cols-2 md:gap-x-4">
                      <strong>{w?.foreign}</strong>
                      <p>{w?.korean}</p>
                      {mine && (
                        <p className={`mt-1 text-sm text-sub ${foreignAnswer ? 'md:col-start-1' : 'md:col-start-2'}`}>
                          {s.recognized?.[i] ? '필기 인식' : '내 답'} <span className="text-bad line-through">{mine}</span>
                        </p>
                      )}
                    </div>
                    <span className="text-xs font-medium rounded-lg bg-surface text-sub px-2 py-1 shrink-0">
                      누적 오답 {w?.wrongCount ?? 0}
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </div>
    </main>
  )
}
