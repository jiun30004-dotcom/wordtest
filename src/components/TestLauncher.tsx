import { useState } from 'react'
import { AlertCircle, BookOpen, Layers, ListChecks, Play, Star } from 'lucide-react'
import { isWeak } from '../db'
import type { Mode, Word } from '../types'
import { Btn, Seg } from './ui'
import { Garden } from './Progress'
import { agoText, srsSplit, useSrs, useStudyLog } from '../lib/progress'

const MODE_KEY = 'lastMode'
const loadMode = (): Mode => {
  const m = localStorage.getItem(MODE_KEY)
  return m === 'focus' || m === 'tts' ? m : 'sheet'
}

/** 폴더·세트 화면 공용 시험 시작 카드: 모드 선택 + 전체/별표/취약 시험 */
export default function TestLauncher({ words, allLabel, onRun, onStudy, onDrill }: {
  words: Word[]
  allLabel: string
  onRun: (list: Word[], label: string, mode: Mode) => void
  onStudy: (list: Word[], label: string) => void
  onDrill: (list: Word[], kind: 'flash' | 'choice', label: string, cram?: boolean) => void
}) {
  const [mode, setModeState] = useState<Mode>(loadMode)
  const setMode = (m: Mode) => { localStorage.setItem(MODE_KEY, m); setModeState(m) }
  const stars = words.filter((w) => w.starred)
  const log = useStudyLog()
  const studied = words.filter((w) => log[w.id!])
  const lastAt = studied.reduce((m, w) => Math.max(m, log[w.id!].at), 0)
  const weak = words.filter(isWeak)
  const srs = useSrs()
  const { due, fresh } = srsSplit(words, srs)
  const todayCards = [...due, ...fresh]

  return (
    <section className="rounded-2xl border border-black/[0.06] bg-white shadow-sm p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-5 pb-5 border-b border-black/[0.06]">
        <div className="min-w-0 sm:flex-1">
          <div className="text-[17px] font-medium text-ink inline-flex items-center gap-2"><BookOpen size={17} strokeWidth={1.5} className="text-accent" />학습 모드</div>
          <div className="text-sm text-sub mt-0.5">플래시카드를 보면서 직접 써 보며 외웁니다. 채점은 없어요.</div>
          <div className="text-xs text-sub mt-1 tabular-nums">{studied.length ? `학습 기록: ${studied.length} / ${words.length}단어 써 봄 · 마지막 ${agoText(lastAt)}` : '아직 학습한 단어가 없어요'}</div>
        </div>
        <div className="grid grid-cols-2 sm:flex gap-2">
        <Btn className="justify-between sm:justify-center" disabled={!words.length} onClick={() => onStudy(words, '학습')}>
          <span>전체 학습</span>
          <span className="text-xs px-2 py-0.5 rounded-md bg-[#F1F3F5] text-sub tabular-nums">{words.length}</span>
        </Btn>
        <Btn className="justify-between sm:justify-center" disabled={!stars.length} onClick={() => onStudy(stars, '별표 학습')}>
          <Star size={15} strokeWidth={1.5} className="text-amber-500" />
          <span>별표 학습</span>
          <span className="text-xs px-2 py-0.5 rounded-md bg-[#F1F3F5] text-sub tabular-nums">{stars.length}</span>
        </Btn>
        </div>
      </div>
      <div className="mb-5 pb-5 border-b border-black/[0.06]">
        <div className="text-[17px] font-medium text-ink">눌러서 외우기 <span className="text-xs font-normal text-sub ml-1">폰에서 쓰기 편해요</span></div>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <Btn disabled={!todayCards.length} onClick={() => onDrill(todayCards, 'flash', '카드 암기')}>
            <Layers size={16} strokeWidth={1.5} className="text-accent" />
            <span>카드 암기</span>
            <span className="text-xs px-2 py-0.5 rounded-md bg-[#F1F3F5] text-sub tabular-nums">{todayCards.length}</span>
          </Btn>
          <Btn disabled={words.length < 1} onClick={() => onDrill(words, 'choice', '객관식')}><ListChecks size={16} strokeWidth={1.5} className="text-accent" /><span>객관식</span></Btn>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-sub tabular-nums">
          {words.length === 0 ? null : todayCards.length ? (
            <span>카드 암기: 오늘 복습 <b className="font-semibold text-ink">{due.length}</b> · 새 카드 <b className="font-semibold text-ink">{fresh.length}</b></span>
          ) : (
            <span>🎉 오늘 복습 끝! 다음 복습 때 다시 나와요</span>
          )}
          {words.length > 0 && (
            <button className="underline underline-offset-2 hover:text-ink" onClick={() => onDrill(words, 'flash', '카드 암기', true)}>
              전체 다시 보기 (일정엔 반영 안 됨)
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 mb-5">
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
      {words.length > 0 && <div className="mt-5 pt-5 border-t border-black/[0.06]"><Garden words={words} /></div>}
    </section>
  )
}
