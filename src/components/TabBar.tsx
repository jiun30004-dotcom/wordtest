import { BookOpen, Home, PenLine, Settings } from 'lucide-react'
import type { Route } from '../App'

export type TabId = 'home' | 'folders' | 'tests' | 'settings'

const TABS: { id: TabId; label: string; icon: typeof Home; route: Route }[] = [
  { id: 'home', label: '홈', icon: Home, route: { n: 'home' } },
  { id: 'folders', label: '단어장', icon: BookOpen, route: { n: 'folders' } },
  { id: 'tests', label: '시험', icon: PenLine, route: { n: 'tests' } },
  { id: 'settings', label: '설정', icon: Settings, route: { n: 'settings' } },
]

/** 화면이 어느 탭에 속하는지. null 이면 탭바를 숨긴다 (시험·학습 등 집중 화면) */
export const tabOf = (r: Route): TabId | null => {
  switch (r.n) {
    case 'home': return 'home'
    case 'folders': case 'folder': case 'set': return 'folders'
    case 'records': return r.view === 'stats' ? 'home' : r.view === 'word' ? 'folders' : 'tests'
    case 'tests': return 'tests'
    case 'settings': return 'settings'
    default: return null
  }
}

export const TAB_H = 56

export default function TabBar({ active, go }: { active: TabId; go: (r: Route) => void }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 bg-white/90 backdrop-blur-md border-t border-black/[0.08] safe-b" aria-label="메인 메뉴">
      <div className="max-w-4xl mx-auto grid grid-cols-4" style={{ height: TAB_H }}>
        {TABS.map(({ id, label, icon: Icon, route }) => {
          const on = id === active
          return (
            <button
              key={id}
              onClick={() => go(route)}
              aria-current={on ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 transition-colors ${on ? 'text-accent' : 'text-zinc-400 hover:text-sub'}`}
            >
              <Icon size={22} strokeWidth={on ? 2 : 1.5} />
              <span className="text-[11px] font-medium">{label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
