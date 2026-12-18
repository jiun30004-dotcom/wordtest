import { Flame } from 'lucide-react'
import { useSettings } from '../db'
import { STAGES, stageCounts, useActivity } from '../lib/progress'
import type { Word } from '../types'
import { Mascot, type Pose } from './Mascot'

/** 홈 위쪽: 연속 학습일 + 오늘의 목표 + 최근 7일 */
export function StreakCard() {
  const { today, streak, week } = useActivity()
  const goal = useSettings().dailyGoal
  const done = today >= goal
  const pct = Math.min(100, (today / goal) * 100)
  return (
    <div className={`rounded-2xl border p-4 sm:p-5 shadow-sm transition-colors ${done ? 'bg-amber-50/70 border-amber-200/70' : 'bg-white border-black/[0.06]'}`}>
      <div className="flex items-center gap-3.5">
        <div className={`w-12 h-12 rounded-2xl inline-flex items-center justify-center shrink-0 ${streak ? 'bg-orange-50 text-orange-500' : 'bg-[#F1F3F5] text-zinc-300'}`}>
          <Flame size={26} strokeWidth={1.75} className={streak ? 'fill-orange-400/80' : ''} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-ink tabular-nums">{streak}</span>
            <span className="text-sm text-sub">{streak ? '일 연속 학습 중' : '오늘 시작해 볼까요?'}</span>
          </div>
          <div className="mt-2 flex items-center gap-2.5">
            <div className="h-2 flex-1 rounded-full bg-[#F1F3F5] overflow-hidden">
              <div className={`h-full rounded-full transition-all duration-500 ${done ? 'bg-amber-400' : 'bg-accent-brand'}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="text-xs font-medium text-sub tabular-nums shrink-0">{done ? '🎉 목표 달성!' : `오늘 ${today} / ${goal}단어`}</span>
          </div>
        </div>
        <div className="hidden sm:flex items-end gap-1.5 shrink-0">
          {week.map((d, i) => (
            <div key={d.key} className="flex flex-col items-center gap-1">
              <span className={`w-5 h-5 rounded-md ${d.n >= goal ? 'bg-amber-400' : d.n > 0 ? 'bg-accent-brand/55' : 'bg-[#F1F3F5]'} ${i === 6 ? 'ring-2 ring-accent-brand/30' : ''}`} />
              <span className="text-[10px] text-zinc-400">{d.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/** 단어가 자란 정도: 새싹 → 줄기 → 꽃 → 열매 */
export function Garden({ words }: { words: Word[] }) {
  if (!words.length) return null
  const c = stageCounts(words)
  const ripe = c[3]
  return (
    <div>
      <div className="flex items-center justify-between text-sm mb-2">
        <span className="font-medium text-sub">단어 숙련도</span>
        <span className="text-xs text-sub tabular-nums">🍎 {ripe} / {words.length} 외움</span>
      </div>
      <div className="flex h-2.5 rounded-full overflow-hidden bg-[#F1F3F5]">
        {c.map((n, i) => n > 0 && <div key={i} className={['bg-zinc-300', 'bg-lime-400', 'bg-pink-300', 'bg-red-400'][i]} style={{ width: `${(n / words.length) * 100}%` }} />)}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-sub tabular-nums">
        {STAGES.map((s, i) => <span key={s.name}>{s.emoji} {s.name} <b className="font-semibold text-ink">{c[i]}</b></span>)}
      </div>
    </div>
  )
}

/** 홈 인사말: 닉네임 + 시간대 */
export function Greeting({ onSettings }: { onSettings: () => void }) {
  const name = useSettings().nickname
  const { today, streak } = useActivity()
  const goal = useSettings().dailyGoal
  const h = new Date().getHours()
  const late = h < 5 || h >= 22
  const pose: Pose = today >= goal ? 'perfect' : late ? 'night' : today > 0 ? 'write' : streak >= 2 ? 'streak' : 'hello'
  const hello = h < 5 ? '늦은 시간이에요' : h < 11 ? '좋은 아침이에요' : h < 18 ? '좋은 하루예요' : '좋은 저녁이에요'
  const ask = today >= goal ? '오늘 목표를 이미 채웠어요! 더 해볼까요?' : today > 0 ? '조금 더 이어서 해볼까요?' : '오늘도 단어 암기 시작해볼까요?'
  return (
    <div className="px-1 flex items-center gap-3 sm:gap-4">
      <div className="min-w-0 flex-1">
        <div className="text-xl sm:text-2xl font-semibold tracking-tight text-ink">
          {name ? `${name}님! ` : ''}{hello}
        </div>
        <div className="text-sm text-sub mt-1">
          {ask}
          {!name && <button className="ml-2 text-accent underline underline-offset-2" onClick={onSettings}>닉네임 정하기</button>}
        </div>
      </div>
      <Mascot pose={pose} className="-my-3 w-[84px] h-[84px] sm:w-[104px] sm:h-[104px]" />
    </div>
  )
}
