import { useEffect, useState } from 'react'
import { Home as HomeIcon, RefreshCw, RotateCcw, Star } from 'lucide-react'
import { db } from '../db'
import { clearSession, isWrong, loadSession, startQuiz } from '../lib/quiz'
import type { QuizSession, Word } from '../types'
import { Btn, Header } from '../components/ui'
import type { Route } from '../App'

export default function Result({ go }: { go: (r: Route) => void }) {
  const [s, setS] = useState<QuizSession | null>(null)
  const [words, setWords] = useState<Map<number, Word>>(new Map())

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

  const again = async (ids: number[], label: string) => {
    if (!ids.length) return
    await startQuiz({ wordIds: ids, title: `${s.title.split(' · ')[0]} · ${label}`, mode: s.mode })
    go({ n: 'quiz' })
  }

  return (
    <>
      <Header title="결과" sub={s.title} />
      <div className="max-w-4xl mx-auto px-5 sm:px-6 py-6 sm:py-8 space-y-6">
        <div className="grid grid-cols-3 rounded-2xl border border-black/[0.06] bg-white shadow-sm divide-x divide-black/[0.06] text-center">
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

        {wrong.length > 0 && (
          <section>
            <div className="text-xs font-medium text-sub mb-2.5">틀린 단어 (오답 횟수 자동 누적됨)</div>
            <div className="rounded-2xl border border-black/[0.06] bg-white shadow-sm divide-y divide-black/[0.05]">
              {wrong.map(({ it, i }) => {
                const w = words.get(it.wordId)
                return (
                  <div key={i} className="flex items-center px-5 py-3.5 gap-4">
                    <div className="flex-1 min-w-0 font-medium text-[15px] text-ink">{w?.foreign}</div>
                    <div className="flex-1 min-w-0 text-[15px] text-zinc-600">{w?.korean}</div>
                    <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-red-50 text-bad tabular-nums shrink-0">
                      오답 {w?.wrongCount ?? 0}
                    </span>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        <div className="grid gap-2.5 sm:grid-cols-2">
          <Btn primary className="h-auto py-3.5 px-5 rounded-xl" disabled={!wrongIds.length} onClick={() => again(wrongIds, '오답 재시험')}>
            <RotateCcw size={16} strokeWidth={1.5} />
            <span>틀린 단어만 다시 풀기 ({wrongIds.length})</span>
          </Btn>
          <Btn className="h-auto py-3.5 px-5 rounded-xl" disabled={!starred.length} onClick={() => again(starred, '별표 재시험')}>
            <Star size={16} strokeWidth={1.5} className="text-amber-500" />
            <span>별표 단어만 풀기 ({starred.length})</span>
          </Btn>
          <Btn className="h-auto py-3.5 px-5 rounded-xl" onClick={() => again(s.baseIds, '다시')}>
            <RefreshCw size={16} strokeWidth={1.5} />
            <span>전체 다시 풀기</span>
          </Btn>
          <Btn className="h-auto py-3.5 px-5 rounded-xl" onClick={async () => { await clearSession(); go({ n: 'home' }) }}>
            <HomeIcon size={16} strokeWidth={1.5} />
            <span>홈으로</span>
          </Btn>
        </div>
      </div>
    </>
  )
}
