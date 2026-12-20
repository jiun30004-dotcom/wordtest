import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, Layers, Star, TriangleAlert } from 'lucide-react'
import { db, isWeak } from '../db'
import { Header } from '../components/ui'
import { Garden, Greeting, StreakCard } from '../components/Progress'
import ResumeCard from '../components/ResumeCard'
import { srsSplit, useSrs } from '../lib/progress'
import type { Route } from '../App'

const card = 'rounded-2xl border border-black/[0.06] bg-white shadow-sm'

export default function Home({ go }: { go: (r: Route) => void }) {
  const loadedWords = useLiveQuery(() => db.words.toArray(), [])
  const words = loadedWords ?? []
  const folders = useLiveQuery(() => db.folders.toArray(), []) ?? []
  const srs = useSrs()
  const { due, fresh } = srsSplit(words, srs)
  const today = [...due, ...fresh]
  const stars = words.filter((w) => w.starred)
  const weak = words.filter(isWeak)
  const recent = [...folders].sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt)).slice(0, 3)
  const ids = (ws: typeof words) => ws.map((w) => w.id!)

  return (
    <>
      <Header
        title="써보카"
        logo={<img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" aria-hidden className="w-8 h-8 rounded-[10px] shadow-sm shrink-0" />}
      />
      <div className="max-w-4xl mx-auto px-5 sm:px-6 py-6 sm:py-8 space-y-6">
        <Greeting onSettings={() => go({ n: 'settings' })} />
        <StreakCard />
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
          <button
            disabled={!today.length}
            onClick={() => go({ n: 'drill', kind: 'flash', ids: ids(today), title: '오늘의 카드' })}
            className="w-full text-left flex items-center gap-4 rounded-2xl bg-accent-brand text-white shadow-sm p-5 transition-all active:scale-[0.995] disabled:bg-zinc-200 disabled:text-zinc-400"
          >
            <span className="w-11 h-11 rounded-xl bg-white/20 inline-flex items-center justify-center shrink-0"><Layers size={22} strokeWidth={1.5} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-semibold tracking-tight">오늘의 카드 암기</span>
              <span className="block text-sm opacity-85 mt-0.5">
                {today.length ? `복습 ${due.length}장 · 새 카드 ${fresh.length}장` : '오늘 볼 카드를 모두 끝냈어요 👏'}
              </span>
            </span>
            {today.length > 0 && <ChevronRight size={20} strokeWidth={1.5} className="shrink-0 opacity-80" />}
          </button>
        )}

        {words.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            <button
              disabled={!stars.length}
              onClick={() => go({ n: 'study', ids: ids(stars), title: '별표 학습' })}
              className={`${card} text-left p-4 transition-colors hover:bg-zinc-50/70 active:scale-[0.99] disabled:opacity-50`}
            >
              <span className="inline-flex items-center gap-1.5 text-sm text-sub"><Star size={15} strokeWidth={1.5} className="text-amber-500 fill-amber-500" />별표 단어</span>
              <span className="block mt-1.5 text-2xl font-semibold tracking-tight text-ink tabular-nums">{stars.length}</span>
            </button>
            <button
              disabled={!weak.length}
              onClick={() => go({ n: 'drill', kind: 'choice', ids: ids(weak), title: '취약 단어 객관식' })}
              className={`${card} text-left p-4 transition-colors hover:bg-zinc-50/70 active:scale-[0.99] disabled:opacity-50`}
            >
              <span className="inline-flex items-center gap-1.5 text-sm text-sub"><TriangleAlert size={15} strokeWidth={1.5} className="text-rose-500" />취약 단어</span>
              <span className="block mt-1.5 text-2xl font-semibold tracking-tight text-ink tabular-nums">{weak.length}</span>
            </button>
          </div>
        )}

        {words.length > 0 && <div className={`${card} p-5`}><Garden words={words} /></div>}

        {recent.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[17px] font-semibold tracking-tight text-ink">최근 폴더</h2>
              <button className="text-sm text-sub hover:text-ink" onClick={() => go({ n: 'folders' })}>전체 보기</button>
            </div>
            <div className={`${card} divide-y divide-black/[0.05]`}>
              {recent.map((f) => (
                <button key={f.id} onClick={() => go({ n: 'folder', id: f.id! })} className="w-full flex items-center gap-2.5 px-5 py-3.5 text-left hover:bg-zinc-50/70 transition-colors first:rounded-t-2xl last:rounded-b-2xl">
                  <span className="text-[12px] font-semibold tracking-wider px-2 py-0.5 rounded-md bg-accent-soft text-accent-ink shrink-0">{f.lang.toUpperCase()}</span>
                  <span title={f.name} className="min-w-0 font-medium text-ink truncate">{f.name}</span>
                  <ChevronRight size={16} strokeWidth={1.5} className="ml-auto text-zinc-300 shrink-0" />
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  )
}
