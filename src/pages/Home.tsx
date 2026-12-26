import { HomeUpdate } from '../components/UpdateCard'
import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight } from 'lucide-react'
import { db, useSettings } from '../db'
import { FolderIcon, LangBadge } from '../components/Voku'
import { Greeting, StreakCard } from '../components/Progress'
import ResumeCard from '../components/ResumeCard'
import { dayKey, srsSplit, useActivity, useSrs, useStudyLog, weakWord } from '../lib/progress'
import type { Word } from '../types'
import type { Route } from '../App'

const card = 'rounded-2xl border border-black/[0.06] bg-white shadow-sm'

export default function Home({ go }: { go: (r: Route) => void }) {
  const loadedWords = useLiveQuery(() => db.words.toArray(), [])
  const words = loadedWords ?? []
  const folders = useLiveQuery(() => db.folders.toArray(), []) ?? []
  const settings = useSettings()
  const activity = useActivity()
  const log = useStudyLog()
  const isWeak = (w: Word) => weakWord(w, log)
  const srs = useSrs()
  const sets = useLiveQuery(() => db.sets.toArray(), []) ?? []
  const scope = words.filter(w => settings.cardFolders === null || settings.cardFolders.includes(w.folderId))
  const { due, fresh } = srsSplit(scope, srs, settings.newCards)
  const [day, setDay] = useState(() => dayKey())
  useEffect(() => {
    const refresh = () => setDay(dayKey())
    const timer = window.setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  const mistakes = words.filter(w => {
    const at = log[w.id!]?.wrongAt
    return at && dayKey(new Date(at)) === day
  })
  const last = new Map<string, number>()
  for (const w of words) {
    const at = log[w.id!]?.at
    if (at && at > (last.get(w.setId) ?? 0)) last.set(w.setId, at)
  }
  const studied = sets.filter(s => last.has(s.id!)).sort((a,b) => last.get(b.id!)! - last.get(a.id!)!).slice(0,3)
  const today = [...due, ...fresh]
  const stars = words.filter((w) => w.starred)
  const weak = words.filter(isWeak)
  const recent = [...folders].sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt)).slice(0, 3)
  const ids = (ws: typeof words) => ws.map((w) => w.id!)

  return (
    <>
      <div className="max-w-4xl mx-auto px-5 sm:px-6 py-4 md:py-6 space-y-4 md:space-y-6">
        <h1 className="text-xl font-bold"><span className="md:hidden">써보카</span><span className="hidden md:inline">홈</span></h1>
        <HomeUpdate />
        <Greeting goalMet={activity.today >= settings.dailyGoal} onSettings={() => go({ n: 'settings' })} />
        <StreakCard activity={activity} onStats={() => go({ n: 'records', view: 'stats' })}>
        {words.length > 0 && (
          <button
            disabled={!!scope.length && !today.length}
            onClick={() => !scope.length ? go({ n: 'settings' }) : go({ n: 'drill', kind: 'flash', ids: ids(today), title: '오늘의 카드' })}
            className="flex items-center gap-2 text-left pt-3 border-t border-purple-200 md:border-none md:pt-0 md:flex-col md:items-start"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-semibold tracking-tight">오늘의 카드 암기</span>
              <span className="block text-xs text-sub mt-0.5">
                {today.length ? `복습 ${due.length}장 · 새 카드 ${fresh.length}장` : scope.length ? '오늘 남은 카드가 없어요' : '설정에서 학습할 폴더를 선택하세요'}
              </span>
            </span>
            {today.length > 0 && <span className="action primary min-w-20 md:min-w-28">시작</span>}
          </button>
        )}

        </StreakCard>
        <ResumeCard go={go} />

        {loadedWords?.length === 0 && (
          <section className={`${card} p-5 text-center`}>
            <h2 className="font-semibold text-ink">첫 단어를 추가해 보세요</h2>
            <p className="mt-1 text-sm text-sub">단어장에서 직접 입력하거나 CSV 파일을 가져올 수 있어요.</p>
            <button className="mt-4 rounded-xl bg-accent-brand px-5 py-3 text-white font-medium" onClick={() => go({ n: 'folders' })}>
              단어장 열기
            </button>
          </section>
        )}

        {words.length > 0 && (
          <div className="flex divide-x border-b pb-3 text-xs text-sub font-semibold">
            {[
              { label: '별표 단어', list: stars, open: () => go({ n: 'study', ids: ids(stars), title: '별표 학습' }) },
              { label: '취약 단어', list: weak, open: () => go({ n: 'drill', kind: 'choice', ids: ids(weak), title: '취약 단어 객관식' }) },
              ...(mistakes.length ? [{ label: '오늘의 오답', list: mistakes, open: () => go({ n: 'drill', kind: 'choice', ids: ids(mistakes), title: '오늘의 오답' }) }] : []),
            ].map(({ label, list, open }) => (
              <button key={label} disabled={!list.length} onClick={open} className="flex-1 px-2 text-left">
                {label}
                <span className="flex items-center justify-between text-[#24232C] text-2xl">{list.length}
                  {!!list.length && <ChevronRight size={13} className="text-accent" />}
                </span>
              </button>
            ))}
          </div>
        )}

        {studied.length > 0 && (
          <section>
            <h2 className="text-[17px] font-semibold text-ink mb-3">최근 학습한 세트</h2>
            <div className="divide-y border-t">
              {studied.map(s => (
                <button key={s.id} onClick={() => go({ n: 'set', id: s.id! })} className="flex w-full items-center gap-3 py-2 md:py-4 text-left">
                  <LangBadge lang={folders.find(f => f.id === s.folderId)?.lang} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs text-sub">{folders.find(f => f.id === s.folderId)?.name}</span>
                    <span className="block truncate font-medium">{s.name}</span>
                  </span>
                  <ChevronRight size={16} className="text-sub" />
                </button>
              ))}
            </div>
          </section>
        )}

        {recent.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[17px] font-semibold tracking-tight text-ink">최근 폴더</h2>
              <button className="text-xs font-bold text-accent" onClick={() => go({ n: 'folders' })}>전체 보기 ›</button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {recent.map((f) => (
                <button key={f.id} onClick={() => go({ n: 'folder', id: f.id! })} className="min-w-0 rounded-xl bg-surface flex flex-col items-center p-3 gap-2">
                  <FolderIcon id={f.id!} size={42} />
                  <span title={f.name} className="max-w-full font-semibold text-xs truncate">{f.name}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  )
}
