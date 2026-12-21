import { LoadingState } from '../components/Feedback'
import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, ClipboardList, NotebookPen } from 'lucide-react'
import { db } from '../db'
import type { Lang, Mode, Word } from '../types'
import { Seg } from '../components/ui'
import TestLauncher from '../components/TestLauncher'
import ResumeCard from '../components/ResumeCard'
import { loadSession, startQuiz } from '../lib/quiz'
import type { Route } from '../App'

type Tab = 'all' | Lang

/** 시험 시작과 기록 진입 화면 */
export default function Tests({ go }: { go: (r: Route) => void }) {
  const [tab, setTab] = useState<Tab>('all')
  const loaded = useLiveQuery(() => db.words.toArray(), [])
  const all = loaded ?? []
  const words = all.filter(w => tab === 'all' || w.lang === tab)
  const name = tab === 'all' ? '전체' : tab === 'es' ? '스페인어' : '영어'
  const back = { n: 'tests' } as const
  const starting = useRef(false)

  const run = async (ws: Word[], label: string, mode: Mode) => {
    if (!ws.length || starting.current) return
    starting.current = true
    try {
      const active = await loadSession()
      if (active && !active.finished && !confirm('풀던 시험을 새 시험으로 교체할까요? 취소하면 기존 시험을 그대로 이어갈 수 있어요.')) return
      await startQuiz({ wordIds: ws.map(w => w.id!), title: `${name} · ${label}`, mode, back })
      go({ n: 'quiz' })
    } finally {
      starting.current = false
    }
  }
  const study = (ws: Word[], label: string) => go({ n: 'study', ids: ws.map(w => w.id!), title: `${name} · ${label}`, back })
  const drill = (ws: Word[], kind: 'flash' | 'choice', label: string, cram?: boolean) =>
    go({ n: 'drill', kind, cram, ids: ws.map(w => w.id!), title: `${name} · ${label}`, back })

  return (
    <main className="tests-screen max-w-4xl mx-auto px-4 sm:px-6 py-5 md:py-7">
      <header className="test-heading">
        <img src="./voku/mode_test.png" alt="" />
        <div><h1>시험</h1><p>단어 범위와 모드를 골라 시험을 시작하세요.</p></div>
      </header>
      <ResumeCard go={go} />
      {loaded === undefined ? <LoadingState /> : all.length === 0 ? (
        <section className="test-empty">
          <img src="./voku/thinking.png" alt="" />
          <h2>시험에 쓸 단어가 없어요</h2>
          <p>단어장에서 폴더를 만들고 단어를 추가하세요.</p>
          <button className="action primary" onClick={() => go({ n: 'folders' })}>단어장 열기</button>
        </section>
      ) : (
        <>
          <section className="test-language">
            <div className="flex items-center justify-between gap-2">
              <h2>언어 범위</h2><span className="test-help">{words.length}개 단어</span>
            </div>
            <Seg className="segments" value={tab} onChange={setTab}
              options={[{ v: 'all', label: '전체' }, { v: 'es', label: '스페인어' }, { v: 'en', label: '영어' }]} />
          </section>
          {!words.length ? (
            <section className="test-empty">
              <img src="./voku/thinking.png" alt="" />
              <h2>{name} 단어가 없어요</h2>
              <p>다른 언어를 선택하거나 단어장에 단어를 추가하세요.</p>
              <button className="action primary" onClick={() => go({ n: 'folders' })}>단어장 열기</button>
            </section>
          ) : <TestLauncher testTab words={words} allLabel="전체 시험" defaultLimit={30} onRun={run} onStudy={study} onDrill={drill} />}
        </>
      )}
      <section className="test-panel">
        <h2>시험 기록</h2>
        <div className="test-records">
          {([
            ['exams', '시험 기록', '완료한 시험과 답안 보기', ClipboardList],
            ['errors', '오답노트', '틀린 단어를 모아 복습하기', NotebookPen],
          ] as const).map(([view, title, desc, Icon]) => (
            <button key={view} onClick={() => go({ n: 'records', view })}>
              <span className="test-record-icon"><Icon size={21} /></span>
              <span className="min-w-0 text-left flex-1"><strong>{title}</strong><small>{desc}</small></span>
              <ChevronRight size={17} className="text-sub shrink-0" />
            </button>
          ))}
        </div>
      </section>
    </main>
  )
}
