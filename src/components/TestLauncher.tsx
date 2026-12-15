import { useState } from 'react'
import { AlertCircle, Play, Star } from 'lucide-react'
import { isWeak } from '../db'
import type { Mode, Word } from '../types'
import { Btn, Seg } from './ui'

const MODE_KEY = 'lastMode'
const loadMode = (): Mode => {
  const m = localStorage.getItem(MODE_KEY)
  return m === 'focus' || m === 'tts' ? m : 'sheet'
}

/** 폴더·세트 화면 공용 시험 시작 카드: 모드 선택 + 전체/별표/취약 시험 */
export default function TestLauncher({ words, allLabel, onRun }: {
  words: Word[]
  allLabel: string
  onRun: (list: Word[], label: string, mode: Mode) => void
}) {
  const [mode, setModeState] = useState<Mode>(loadMode)
  const setMode = (m: Mode) => { localStorage.setItem(MODE_KEY, m); setModeState(m) }
  const stars = words.filter((w) => w.starred)
  const weak = words.filter(isWeak)

  return (
    <section className="rounded-2xl border border-black/[0.06] bg-white shadow-sm p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <span className="text-sm font-medium text-sub">시험 모드</span>
        <Seg
          value={mode}
          onChange={setMode}
          options={[
            { v: 'sheet', label: '시험지' },
            { v: 'focus', label: '집중 쓰기' },
            { v: 'tts', label: 'TTS 받아쓰기' },
          ]}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Btn primary className="h-auto py-3.5 px-5 rounded-xl justify-between" onClick={() => onRun(words, '전체 시험', mode)}>
          <span className="inline-flex items-center gap-2">
            <Play size={16} strokeWidth={1.5} />
            <span>{allLabel}</span>
          </span>
          <span className="text-xs px-2 py-0.5 rounded-md bg-white/15 text-white/90 tabular-nums">{words.length}</span>
        </Btn>
        <Btn className="h-auto py-3.5 px-5 rounded-xl justify-between" disabled={!stars.length} onClick={() => onRun(stars, '별표 시험', mode)}>
          <span className="inline-flex items-center gap-2">
            <Star size={16} strokeWidth={1.5} className="text-amber-500" />
            <span>별표 단어 시험</span>
          </span>
          <span className="text-xs px-2 py-0.5 rounded-md bg-[#F1F3F5] text-sub tabular-nums">{stars.length}</span>
        </Btn>
        <Btn className="h-auto py-3.5 px-5 rounded-xl justify-between" disabled={!weak.length} onClick={() => onRun(weak, '취약 단어 시험', mode)}>
          <span className="inline-flex items-center gap-2">
            <AlertCircle size={16} strokeWidth={1.5} className="text-sub" />
            <span>취약 단어 시험</span>
          </span>
          <span className="text-xs px-2 py-0.5 rounded-md bg-[#F1F3F5] text-sub tabular-nums">{weak.length}</span>
        </Btn>
      </div>
      <div className="text-xs text-sub mt-3.5">취약 단어 = 오답 2회 이상</div>
    </section>
  )
}
