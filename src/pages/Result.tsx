import { useEffect, useState } from 'react'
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
      <div className="max-w-2xl mx-auto px-4 py-6">
        <div className="grid grid-cols-3 border border-line rounded-xl overflow-hidden mb-6 text-center">
          <div className="py-5"><div className="text-3xl font-semibold">{ok}</div><div className="text-sm text-sub">정답</div></div>
          <div className="py-5 border-x border-line"><div className="text-3xl font-semibold text-bad">{wrong.length}</div><div className="text-sm text-sub">오답</div></div>
          <div className="py-5"><div className="text-3xl font-semibold">{starred.length}</div><div className="text-sm text-sub">별표 ★</div></div>
        </div>

        {wrong.length > 0 && (
          <div className="mb-6">
            <div className="text-sm text-sub mb-2">틀린 단어 (오답 횟수 자동 누적됨)</div>
            <div className="rounded-xl border border-line divide-y divide-line">
              {wrong.map(({ it, i }) => {
                const w = words.get(it.wordId)
                return (
                  <div key={i} className="flex items-center px-4 py-3 gap-3">
                    <div className="flex-1 min-w-0 font-medium">{w?.foreign}</div>
                    <div className="flex-1 min-w-0 text-neutral-700">{w?.korean}</div>
                    <div className="text-xs text-bad">×{(w?.wrongCount ?? 0)}</div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div className="grid gap-2">
          <Btn primary disabled={!wrongIds.length} onClick={() => again(wrongIds, '오답 재시험')}>틀린 단어만 다시 풀기 ({wrongIds.length})</Btn>
          <Btn disabled={!starred.length} onClick={() => again(starred, '별표 재시험')}>별표 단어만 풀기 ({starred.length})</Btn>
          <Btn onClick={() => again(s.baseIds, '다시')}>전체 다시 풀기</Btn>
          <Btn onClick={async () => { await clearSession(); go({ n: 'home' }) }}>홈으로</Btn>
        </div>
      </div>
    </>
  )
}
