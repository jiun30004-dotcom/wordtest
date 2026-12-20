import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import type { Lang, Mode, Word } from '../types'
import { Header, Seg } from '../components/ui'
import TestLauncher from '../components/TestLauncher'
import ResumeCard from '../components/ResumeCard'
import { EmptyState } from '../components/Mascot'
import { startQuiz } from '../lib/quiz'
import type { Route } from '../App'

type Tab = 'all' | Lang

/** 시험 탭: 모든 폴더의 단어를 모아 언어별로 시험·학습 */
export default function Tests({ go }: { go: (r: Route) => void }) {
  const [tab, setTab] = useState<Tab>('all')
  const all = useLiveQuery(() => db.words.toArray(), []) ?? []
  const words = all.filter((w) => tab === 'all' || w.lang === tab)
  const name = tab === 'all' ? '전체' : tab === 'es' ? '스페인어' : '영어'
  const back = { n: 'tests' } as const

  const run = async (ws: Word[], label: string, mode: Mode) => {
    if (!ws.length) return alert('해당하는 단어가 없습니다.')
    await startQuiz({ wordIds: ws.map((w) => w.id!), title: `${name} · ${label}`, mode, back })
    go({ n: 'quiz' })
  }
  const study = (ws: Word[], label: string) => go({ n: 'study', ids: ws.map((w) => w.id!), title: `${name} · ${label}`, back })
  const drill = (ws: Word[], kind: 'flash' | 'choice', label: string, cram?: boolean) =>
    go({ n: 'drill', kind, cram, ids: ws.map((w) => w.id!), title: `${name} · ${label}`, back })

  return (
    <>
      <Header title="시험" />
      <div className="max-w-4xl mx-auto px-5 sm:px-6 py-6 sm:py-8 space-y-6">
        <div className="grid grid-cols-2 gap-3">
          {(['exams', 'errors'] as const).map(view => <button key={view} className="bg-accent-soft rounded-2xl py-4 text-accent-brand font-semibold" onClick={() => go({ n: 'records', view })}>{view === 'exams' ? '시험 기록' : '오답노트'} ›</button>)}
        </div>
        <ResumeCard go={go} />
        <Seg
          value={tab}
          onChange={setTab}
          options={[{ v: 'all', label: '전체' }, { v: 'es', label: '스페인어(ES)' }, { v: 'en', label: '영어(EN)' }]}
        />
        {all.length === 0 ? (
          <EmptyState pose="cards" className="py-12">단어가 없습니다. 단어장 탭에서 폴더를 만들고 단어를 추가하세요.</EmptyState>
        ) : (
          <TestLauncher words={words} allLabel={tab === 'all' ? '전체 시험' : `${name} 전체 시험`} defaultLimit={30} onRun={run} onStudy={study} onDrill={drill} />
        )}
      </div>
    </>
  )
}
