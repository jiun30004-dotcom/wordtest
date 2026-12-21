import { type ReactNode, useEffect, useRef, useState } from 'react'
import { ChevronLeft, X } from 'lucide-react'

/** 마우스·터치로 누른 버튼은 포커스를 풀어 포커스 테두리와 Enter 키 중복 실행을 막음 */
const blurOnPointer = (e: React.PointerEvent<HTMLButtonElement>) => e.currentTarget.blur()

export function Btn({ children, onClick, primary, ghost, danger, disabled, small, className = '', title }: {
  children: ReactNode; onClick?: () => void; primary?: boolean; ghost?: boolean; danger?: boolean; disabled?: boolean; small?: boolean; className?: string; title?: string
}) {
  const variant = primary
    ? 'bg-accent border-accent text-white shadow-sm hover:bg-accent-hover hover:border-accent-hover active:bg-accent-press'
    : ghost
      ? danger
        ? 'bg-transparent border-transparent text-sub hover:text-bad hover:bg-red-50/80 active:bg-red-100/70'
        : 'bg-transparent border-transparent text-sub hover:text-ink hover:bg-black/[0.04] active:bg-black/[0.07]'
      : danger
        ? 'bg-white border-black/[0.06] text-bad shadow-sm hover:bg-red-50/70 hover:border-red-200/80 active:bg-red-100/60'
        : 'bg-white border-black/[0.06] text-ink shadow-sm hover:bg-zinc-50 hover:border-black/[0.1] active:bg-zinc-100'
  return (
    <button
      title={title}
      type={onClick ? 'button' : 'submit'}
      disabled={disabled}
      onClick={onClick}
      onPointerUp={blurOnPointer}
      className={`inline-flex items-center justify-center gap-1.5 border font-medium whitespace-nowrap transition-all duration-150 disabled:opacity-40 disabled:pointer-events-none ${
        small ? 'px-3 h-9 text-sm rounded-lg' : 'px-4 h-11 text-[17px] rounded-xl'
      } ${variant} ${className}`}
    >
      {children}
    </button>
  )
}

export function Seg<T extends string>({ value, options, onChange, small, disabled, className = '' }: {
  value: T; options: { v: T; label: ReactNode }[]; onChange: (v: T) => void; small?: boolean; disabled?: boolean; className?: string
}) {
  return (
    <div className={`flex max-w-full items-center bg-[#F1F3F5] border border-black/[0.03] ${small ? 'w-fit p-0.5 rounded-lg' : 'w-full sm:w-fit p-1 rounded-xl'} ${disabled ? 'opacity-40 pointer-events-none' : ''} ${className}`}>
      {options.map((o) => {
        const active = value === o.v
        return (
          <button
            key={o.v}
            aria-pressed={active}
            onClick={() => onChange(o.v)}
            onPointerUp={blurOnPointer}
            className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all duration-150 ${
              small ? 'px-2 sm:px-3 h-8 text-[13px] sm:text-sm rounded-md' : 'flex-1 sm:flex-none px-2 sm:px-4 h-10 sm:h-9 text-[15px] sm:text-base rounded-lg'
            } ${active ? 'bg-white text-accent-ink font-medium shadow-xs' : 'text-sub hover:text-ink'}`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function Toggle({ on, onChange, label, shortLabel, small }: { on: boolean; onChange: (v: boolean) => void; label: string; shortLabel?: string; small?: boolean }) {
  return (
    <button
      onClick={() => onChange(!on)}
      onPointerUp={blurOnPointer}
      className={`inline-flex items-center gap-2 border font-medium whitespace-nowrap transition-all duration-150 ${
        small ? 'px-2.5 sm:px-3 h-8 sm:h-9 text-[13px] sm:text-sm rounded-lg' : 'px-4 h-11 text-base rounded-xl'
      } ${
        on
          ? 'bg-accent-soft text-accent-ink border-accent-brand/40 hover:bg-[#E3E7FF]'
          : 'bg-white text-sub border-black/[0.06] shadow-sm hover:text-ink hover:bg-zinc-50'
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-zinc-300'}`} />
      {shortLabel ? <><span className="sm:hidden">{shortLabel}</span><span className="hidden sm:inline">{label}</span></> : label}
    </button>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/25 backdrop-blur-[2px]" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-black/[0.06] shadow-xl p-6 max-h-[90dvh] overflow-auto safe-b" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center mb-5">
          <h2 className="font-semibold text-lg tracking-tight text-ink">{title}</h2>
          <button
            className="ml-auto w-10 h-10 -mr-2 rounded-lg inline-flex items-center justify-center text-sub hover:text-ink hover:bg-black/[0.05] transition-colors"
            onClick={onClose}
            aria-label="닫기"
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block mb-4">
      <div className="text-xs font-medium text-sub mb-1.5">{label}</div>
      {children}
    </label>
  )
}
export const inputCls = 'w-full h-11 rounded-xl border border-black/[0.08] px-3.5 bg-white text-ink placeholder:text-zinc-400 transition-all focus:border-accent-brand focus:ring-2 focus:ring-accent-brand/20'

export function Header({ title, onBack, right, sub, logo }: { title: string; onBack?: () => void; right?: ReactNode; sub?: ReactNode; logo?: ReactNode }) {
  return (
    <div className="sticky top-0 z-20 bg-[#F7F8FA]/80 backdrop-blur-md border-b border-black/[0.05] safe-t">
      <div className="max-w-4xl mx-auto flex items-center gap-2.5 px-5 sm:px-6 h-14 sm:h-16">
        {onBack && (
          <button
            className="w-10 h-10 -ml-2.5 rounded-lg inline-flex items-center justify-center text-sub hover:text-ink hover:bg-black/[0.05] transition-colors shrink-0"
            onClick={onBack}
            aria-label="뒤로"
          >
            <ChevronLeft size={20} strokeWidth={1.5} />
          </button>
        )}
        {logo}
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-[18px] tracking-tight text-ink truncate">{title}</div>
          {sub && <div className="text-xs text-sub mt-0.5 flex items-center gap-1.5 whitespace-nowrap overflow-hidden">{sub}</div>}
        </div>
        <div className="flex items-center gap-1 shrink-0">{right}</div>
      </div>
    </div>
  )
}

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, set] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => set({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    set({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

export function useViewportWide() {
  const [w, set] = useState(window.innerWidth)
  useEffect(() => {
    const f = () => set(window.innerWidth)
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  return w >= 768
}

export const isIPad = () =>
  /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
