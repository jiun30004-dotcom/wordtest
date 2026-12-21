import { useActionDialog } from './ActionDialog'
import { useLiveQuery } from 'dexie-react-hooks'
import { Play } from 'lucide-react'
import { Btn } from './ui'
import { clearSession, loadSession } from '../lib/quiz'
import type { Route } from '../App'

/** 풀던 시험 이어서 하기 카드 (홈·시험 탭 공용) */
export default function ResumeCard({ go }: { go: (r: Route) => void }) {
  const { open, dialog } = useActionDialog()
  const active = useLiveQuery(() => loadSession(), [])
  if (!active || active.finished) return null
  return (
      <div className="resume-card flex flex-wrap items-center gap-x-3.5 gap-y-3 rounded-2xl bg-accent-soft border border-accent-brand/20 p-4 sm:p-5">
        {dialog}
        <div className="hidden sm:flex w-10 h-10 rounded-xl bg-white items-center justify-center text-accent shrink-0">
          <Play size={17} strokeWidth={1.5} />
        </div>
        <div className="min-w-0 flex-1 basis-40">
          <div className="text-xs text-accent-ink/80 whitespace-nowrap">풀던 시험 · <span className="tabular-nums">{Object.keys(active.rev).length} / {active.items.length}</span> 확인함</div>
          <div className="text-sm font-semibold text-accent-ink truncate mt-0.5">{active.title}</div>
          <div className="mt-2.5 h-1.5 rounded-full bg-white overflow-hidden">
            <div className="h-full rounded-full bg-accent-brand" style={{ width: `${(Object.keys(active.rev).length / active.items.length) * 100}%` }} />
          </div>
        </div>
        <div className="ml-auto flex items-center gap-1.5 shrink-0">
          <Btn small ghost className="text-accent-ink/70" onClick={() => open({
            kind: 'delete', title: '진행 중인 시험 삭제', description: `‘${active.title}’ 시험의 임시 답안을 삭제해요.`,
            run: async () => { if ((await loadSession())?.id === active.id) await clearSession() },
          })}>삭제</Btn>
          <Btn small primary onClick={() => { localStorage.setItem('inQuiz', '1'); go({ n: 'quiz' }) }}>이어서</Btn>
        </div>
      </div>
  )
}
