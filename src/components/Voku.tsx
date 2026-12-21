import { Search } from 'lucide-react'
import type { Lang } from '../types'

export function FolderIcon({ id, size = 60 }: { id: string; size?: number }) {
  const colors = ['mint', 'purple', 'blue', 'yellow']
  const hash = Array.from(id).reduce((n, ch) => (31 * n + ch.charCodeAt(0)) | 0, 0)
  return <img src={`./voku/folder_${colors[hash & 3]}.png`} alt="" width={size} height={size} className="object-contain shrink-0 aspect-square" />
}

export function LangBadge({ lang }: { lang?: Lang }) {
  if (!lang) return null
  return <span className={`rounded-lg px-2 py-1 font-bold text-xs ${lang === 'es' ? 'bg-blue-50 text-blue-800' : 'bg-accent-soft text-accent'}`}>{lang.toUpperCase()}</span>
}

export function SearchField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <label className="flex items-center gap-2 rounded-xl bg-surface px-3">
    <Search size={17} className="text-sub shrink-0" />
    <input type="search" aria-label={label} placeholder={label} value={value} onChange={e => onChange(e.target.value)}
      className="min-w-0 flex-1 h-11 bg-transparent placeholder:text-sub" />
  </label>
}
