import { Component, type ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'

export function ErrorNotice({ children }: { children: ReactNode }) {
  return <div role="alert" className="flex gap-2 items-start my-3 rounded-xl bg-rose-50 text-[#A22541] p-3 text-sm">
    <CircleAlert size={18} className="shrink-0 mt-0.5" />
    <div className="min-w-0 [overflow-wrap:anywhere]">{children}</div>
  </div>
}

export class PageBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return <main role="alert" className="min-h-dvh bg-[#FCFCFF] grid place-content-center text-center p-6">
      <img width="104" height="104" alt="" src="./voku/mistake.png" className="mx-auto"/>
      <h1 className="text-xl font-bold mt-3">화면을 열지 못했어요</h1>
      <p className="text-sm my-3 text-sub">새로고침하면 저장하지 않은 변경은 사라질 수 있어요.</p>
      <button className="bg-[#FFE43D] rounded-xl min-h-11 font-bold" onClick={() => location.reload()}>새로고침</button>
    </main>
  }
}

export function LoadingState() {
  return <div role="status" className="flex items-center justify-center gap-3 py-12 text-sm text-[#736D82]">
    <span aria-hidden className="w-5 h-5 rounded-full border-[3px] border-[#E9E6F0] border-t-[#7451CB] motion-safe:animate-spin" />
    불러오는 중…
  </div>
}

export function EmptyState({ children, image = 'thinking' }: {
  children: ReactNode
  image?: 'thinking' | 'mode_flashcards' | 'studying'
}) {
  return <div role="status" className="text-center py-6 px-3 text-sm leading-relaxed text-sub [word-break:keep-all]">
    <img src={`./voku/${image}.png`} alt="" width="88" height="88" className="mx-auto mb-2" />
    {children}
  </div>
}
