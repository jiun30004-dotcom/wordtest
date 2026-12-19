import { useEffect, useState } from 'react'
import { ArrowLeft, Home as HomeIcon, RefreshCw, RotateCcw, Star } from 'lucide-react'
import { db } from '../db'
import { STAGES, useActivity } from '../lib/progress'
import { clearSession, isWrong, loadSession, promptAnswer, startQuiz } from '../lib/quiz'
import type { ID, QuizSession, Word } from '../types'
import { Btn, Header } from '../components/ui'
import { Mascot } from '../components/Mascot'
import type { Route } from '../App'

export default function Result({ go }: { go: (r: Route) => void }) {
  const [s, setS] = useState<QuizSession | null>(null)
  const [words, setWords] = useState<Map<ID, Word>>(new Map())
  const [pick] = useState(() => Math.random())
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
  if (!s) return null

  const done = s.items.map((it, i) => ({ it, i })).filter(({ i }) => s.rev[i])
  const wrong = done.filter(({ i }) => isWrong(s, i))
  const ok = done.length - wrong.length
  const starred = [...new Set(done.map(({ it }) => it.wordId))].filter((id) => words.get(id)?.starred)
  const wrongIds = wrong.map(({ it }) => it.wordId)
  const pct = done.length ? Math.round((ok / done.length) * 100) : 0
  const pose = pct === 100 && done.length > 0 ? 'perfect' : pct < 60 ? 'confused' : 'streak'
  const lines = CHEERS[pose]
  const cheer = lines[Math.floor(pick * lines.length)]
  const backLabel = s.back?.n === 'set' ? '세트로' : s.back?.n === 'folder' ? '폴더로' : s.back?.n === 'tests' ? '시험으로' : '홈으로'
  const leave = async () => { await clearSession(); go(s.back ?? { n: 'home' }) }

  const again = async (ids: ID[], label: string) => {
    if (!ids.length) return
    await startQuiz({ wordIds: ids, title: `${s.title.split(' · ')[0]} · ${label}`, mode: s.mode, back: s.back })
    go({ n: 'quiz' })
  }

  return (
    <>
      <Header title="결과" sub={s.title} onBack={leave} />
      <div className="max-w-4xl mx-auto px-5 sm:px-6 py-6 sm:py-8 space-y-6">
        <div className="flex items-center gap-3 px-1 -mb-2">
          <Mascot pose={pose} className="-my-2 w-[96px] h-[96px] sm:w-[120px] sm:h-[120px]" />
          <div className="relative min-w-0 rounded-2xl rounded-bl-md bg-white border border-black/[0.06] shadow-sm px-4 py-2.5">
            <div className="text-xs font-semibold text-accent">워디</div>
            <div className="text-[17px] sm:text-lg font-semibold tracking-tight text-ink mt-0.5 break-keep">{cheer}</div>
          </div>
        </div>
        <div className="rounded-2xl border border-black/[0.06] bg-white shadow-sm overflow-hidden">
          <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-black/[0.06]">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-medium text-sub">정답률</span>
              <span className="text-2xl font-semibold tracking-tight text-ink tabular-nums">{pct}%</span>
            </div>
            <div className="mt-2.5 h-1.5 rounded-full bg-[#F1F3F5] overflow-hidden">
              <div className="h-full rounded-full bg-accent-brand transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <div className="grid grid-cols-3 divide-x divide-black/[0.06] text-center">
            <div className="py-6">
              <div className="text-3xl font-semibold tracking-tight text-ink tabular-nums">{ok}</div>
              <div className="text-xs font-medium text-sub mt-1">정답</div>
            </div>
            <div className="py-6">
              <div className="text-3xl font-semibold tracking-tight text-bad tabular-nums">{wrong.length}</div>
              <div className="text-xs font-medium text-sub mt-1">오답</div>
            </div>
            <div className="py-6">
              <div className="text-3xl font-semibold tracking-tight text-ink tabular-nums">{starred.length}</div>
              <div className="text-xs font-medium text-sub mt-1 inline-flex items-center justify-center gap-1">
                <Star size={12} strokeWidth={1.5} className="text-amber-500 fill-amber-500" />
                <span>별표</span>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-black/[0.06] bg-white shadow-sm px-5 sm:px-6 py-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]">
          <span className="text-ink">{(s.grew ?? 0) > 0 ? `${STAGES[1].emoji} ` : ''}{(s.grew ?? 0) > 0 ? <><b className="font-semibold">{s.grew}단어</b>가 한 단계 자랐어요</> : '꾸준히 하면 단어가 자라요'}</span>
          <span className="text-sub tabular-nums">🔥 {streak}일 연속 · 오늘 {today}단어</span>
        </div>

        <div className="space-y-2.5">
          <Btn primary className="w-full h-auto py-3.5 px-5 rounded-xl" disabled={!wrongIds.length} onClick={() => again(wrongIds, '오답 재시험')}>
            <RotateCcw size={16} strokeWidth={1.5} />
            <span>틀린 단어만 다시 풀기 ({wrongIds.length})</span>
          </Btn>
          <div className="grid grid-cols-2 sm:grid-flow-col sm:auto-cols-fr gap-2.5">
            {starred.length > 0 && (
              <Btn className="col-span-2 sm:col-span-1 h-auto py-3 px-4 rounded-xl" onClick={() => again(starred, '별표 재시험')}>
                <Star size={16} strokeWidth={1.5} className="text-amber-500" />
                <span>별표 단어만 ({starred.length})</span>
              </Btn>
            )}
            <Btn className="h-auto py-3 px-4 rounded-xl" onClick={() => again(s.baseIds, '다시')}>
              <RefreshCw size={16} strokeWidth={1.5} />
              <span>전체 다시 풀기</span>
            </Btn>
            <Btn className="h-auto py-3 px-4 rounded-xl" onClick={leave}>
              {s.back ? <ArrowLeft size={16} strokeWidth={1.5} /> : <HomeIcon size={16} strokeWidth={1.5} />}
              <span>{backLabel}</span>
            </Btn>
          </div>
        </div>

        {wrong.length > 0 && (
          <section>
            <div className="text-xs font-medium text-sub mb-2.5">틀린 단어 (오답 횟수 자동 누적됨)</div>
            <div className="rounded-2xl border border-black/[0.06] bg-white shadow-sm divide-y divide-black/[0.05]">
              {wrong.map(({ it, i }) => {
                const w = words.get(it.wordId)
                const mine = (s.typed[i] ?? '').trim()
                const { foreignAnswer } = promptAnswer(it, w, s.mode)
                return (
                  <div key={i} className="flex items-center px-4 sm:px-5 py-3 gap-3 sm:gap-4">
                    <div className="flex-1 min-w-0 sm:grid sm:grid-cols-2 sm:gap-x-4">
                      <div className="font-medium text-[17px] text-ink break-words">{w?.foreign}</div>
                      <div className="mt-0.5 sm:mt-0 text-[17px] text-zinc-600 break-words">{w?.korean}</div>
                      {mine && (
                        <div className={`mt-1 text-xs text-sub ${foreignAnswer ? 'sm:col-start-1' : 'sm:col-start-2'}`}>
                          내 답 <span className="text-bad line-through decoration-bad/50">{mine}</span>
                        </div>
                      )}
                    </div>
                    <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-red-50 text-bad tabular-nums shrink-0">
                      오답 {w?.wrongCount ?? 0}
                    </span>
                  </div>
                )
              })}
            </div>
          </section>
        )}

      </div>
    </>
  )
}

/** 결과 화면에서 워디가 하는 말 (결과에 따라 하나를 골라 보여 준다) */
const CHEERS = {
  perfect: ['만점이에요! 워디가 박수 칠게요 👏', '완벽해요! 오늘의 단어왕이에요', '하나도 안 틀렸어요! 정말 대단해요'],
  streak: ['잘했어요! 조금만 더 하면 만점이에요', '좋아요! 틀린 것만 한 번 더 보면 완벽해요', '많이 늘었어요! 워디가 응원할게요'],
  confused: ['괜찮아요, 헷갈리는 건 당연해요. 한 번 더 써 봐요!', '틀린 단어가 오늘 외울 단어예요. 워디랑 다시 해 봐요', '천천히 다시 써 보면 금방 외워져요!'],
} as const
