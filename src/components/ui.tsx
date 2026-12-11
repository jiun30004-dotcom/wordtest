import { type ReactNode, useEffect, useRef, useState } from 'react'

export function Btn({ children, onClick, primary, disabled, small, className = '', title }: {
  children: ReactNode; onClick?: () => void; primary?: boolean; disabled?: boolean; small?: boolean; className?: string; title?: string
}) {
  return (
    <button
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-lg border ${small ? 'px-3 h-9 text-sm' : 'px-4 h-11'} whitespace-nowrap transition-colors disabled:opacity-40 ${
        primary ? 'bg-ink border-ink text-white active:bg-neutral-700' : 'bg-white border-line active:bg-surface'
      } ${className}`}
    >
      {children}
    </button>
  )
}

export function Seg<T extends string>({ value, options, onChange, small, disabled }: {
  value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; small?: boolean; disabled?: boolean
}) {
  return (
    <div className={`inline-flex rounded-lg border border-line overflow-hidden ${disabled ? 'opacity-40 pointer-events-none' : ''}`}>
      {options.map((o, i) => (
        <button
          key={o.v}
          onClick={() => onChange(o.v)}
          className={`${small ? 'px-3 h-8 text-sm' : 'px-4 h-10'} ${i ? 'border-l border-line' : ''} ${
            value === o.v ? 'bg-ink text-white' : 'bg-white active:bg-surface'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ on, onChange, label, small }: { on: boolean; onChange: (v: boolean) => void; label: string; small?: boolean }) {
  return (
    <button
      onClick={() => onChange(!on)}
      className={`inline-flex items-center gap-2 rounded-lg border border-line ${small ? 'px-3 h-8 text-sm' : 'px-3 h-10'} ${on ? 'bg-ink text-white border-ink' : 'bg-white'}`}
    >
      <span className={`w-2 h-2 rounded-full ${on ? 'bg-white' : 'bg-neutral-300'}`} />
      {label}
    </button>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-line p-5 max-h-[90dvh] overflow-auto safe-b" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center mb-4">
          <h2 className="font-semibold text-lg">{title}</h2>
          <button className="ml-auto w-9 h-9 text-xl text-sub" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block mb-3">
      <div className="text-xs text-sub mb-1">{label}</div>
      {children}
    </label>
  )
}
export const inputCls = 'w-full h-11 rounded-lg border border-line px-3 bg-white outline-none focus:border-ink'

export function Header({ title, onBack, right, sub }: { title: string; onBack?: () => void; right?: ReactNode; sub?: string }) {
  return (
    <div className="sticky top-0 z-10 bg-white border-b border-line safe-t">
      <div className="max-w-4xl mx-auto flex items-center gap-2 px-4 h-14">
        {onBack && <button className="w-9 h-9 -ml-2 text-2xl leading-none" onClick={onBack}>‹</button>}
        <div className="min-w-0">
          <div className="font-semibold truncate">{title}</div>
          {sub && <div className="text-xs text-sub truncate">{sub}</div>}
        </div>
        <div className="ml-auto flex items-center gap-2">{right}</div>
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
