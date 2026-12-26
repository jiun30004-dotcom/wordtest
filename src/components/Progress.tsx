import VokuMotion from './VokuMotion'
import { Flame } from 'lucide-react'
import { useSettings } from '../db'
import { STAGES, stageCounts, useActivity } from '../lib/progress'
import type { Word } from '../types'

export function StreakCard({ activity, onStats, children }: { activity: ReturnType<typeof useActivity>; onStats: () => void; children: React.ReactNode }) {
  const { today, streak, week } = activity
  const goal = useSettings().dailyGoal
  const pct = Math.min(100, today / goal * 100)
  return (
    <section className="rounded-[20px] bg-accent-soft p-4 md:p-6 grid md:grid-cols-[55%_45%] text-sm">
      <div className="grid grid-cols-2 items-center md:pr-6 md:border-r border-purple-200">
        <strong>오늘의 학습</strong>
        <span className="justify-self-end md:justify-self-start md:order-3 md:col-span-2 inline-flex items-center gap-1 text-xs font-semibold">
          <Flame size={23} className="text-accent rounded-lg p-1" style={{background: streak ? 'var(--lemon)' : 'white'}} />
          {streak}일 연속 학습
        </span>
        <div className="col-span-2 flex items-baseline gap-2 text-sub">
          <b className="text-4xl text-accent">{today}</b> / {goal} 단어
          <strong className="ml-auto text-accent">{Math.round(pct)}%</strong>
        </div>
        <div className="col-span-2 h-2 my-3 rounded-full bg-[#DFD5F1]">
          <div className="h-full rounded-full bg-accent" style={{ width: pct + '%' }} />
        </div>
        <div className="hidden md:flex order-4 col-span-2 gap-1 mt-3">
          {week.map((d,i) => <div key={d.key} className="flex-1 text-center text-xs text-sub">
            <div title={d.n + '단어'} className={`h-5 rounded-md text-white ${i === 6 ? 'ring-1 ring-purple-400' : ''}`}
              style={{background:d.n >= goal ? 'var(--purple)' : d.n ? 'var(--lavender)' : '#E2DAF3'}}>{d.n ? '✓' : ''}</div>
            {d.label}
          </div>)}
        </div>
      </div>
      <div className="flex flex-col md:flex-col-reverse md:pl-5 md:justify-between">
        <button className="text-xs font-bold text-accent text-left min-h-9" onClick={onStats}>학습 통계 · 달력 · 복습 일정 <span className="float-right">›</span></button>
        {children}
      </div>
    </section>
  )
}


export function Greeting({ goalMet, onSettings }: { goalMet: boolean; onSettings: () => void }) {
  const name = useSettings().nickname
  const h = new Date().getHours()
  const hello = h < 5 ? '늦은 시간이에요' : h < 11 ? '좋은 아침이에요' : h < 18 ? '좋은 하루예요' : '좋은 저녁이에요'
  return (
    <div className="flex items-center gap-2">
      <div className="w-3/5 md:w-[45%] break-words">
        <div className="text-sm text-sub">{name ? name + '님,' : <button onClick={onSettings}>닉네임 정하기 ›</button>}</div>
        <h2 className="text-[23px] md:text-3xl font-bold">{hello}!</h2>
      </div>
      <VokuMotion motion="greet" goalMet={goalMet} className="w-20 md:w-24" />
    </div>
  )
}
