import { useState } from 'react'
import { AlertCircle, BookOpen, Layers, ListChecks, Play, Shuffle, Star } from 'lucide-react'
import { useSettings } from '../db'
import type { Mode, Word } from '../types'
import { Btn, Seg } from './ui'
import { srsSplit, useSrs, useStudyLog, weakWord } from '../lib/progress'
import { pickSrsCards, pickWords } from '../lib/quiz'

const MODE_KEY = 'lastMode'
const loadMode = (): Mode => {
  const m = localStorage.getItem(MODE_KEY)
  return m === 'focus' || m === 'tts' ? m : 'sheet'
}

const LIMIT_PRESETS = [10, 20, 30] as const
type LimitOpt = '10' | '20' | '30' | 'all'
const loadLimit = (key: string, fallback: LimitOpt): LimitOpt => {
  const v = localStorage.getItem(key)
  return v === '10' || v === '20' || v === '30' || v === 'all' ? v : fallback
}

/** 폴더·세트 화면 공용 시험 시작 카드: 단어 수(랜덤 추출) + 모드 선택 + 전체/별표/취약 시험 */
export default function TestLauncher({ folderLayout, words, allLabel, onRun, onStudy, onDrill, defaultLimit = 0 }: {
  folderLayout?: boolean
  words: Word[]
  allLabel: string
  onRun: (list: Word[], label: string, mode: Mode) => void
  onStudy: (list: Word[], label: string) => void
  onDrill: (list: Word[], kind: 'flash' | 'choice', label: string, cram?: boolean) => void
  /** 기본 랜덤 추출 개수 (0이면 전체). 폴더·전체 시험처럼 단어가 많을 때 30으로 설정 */
  defaultLimit?: number
}) {
  const [mode, setModeState] = useState<Mode>(loadMode)
  const setMode = (m: Mode) => { localStorage.setItem(MODE_KEY, m); setModeState(m) }
  const limitKey = defaultLimit > 0 ? 'launchLimit:all' : 'launchLimit:set'
  const fallbackLimit: LimitOpt = defaultLimit === 10 || defaultLimit === 20 || defaultLimit === 30 ? String(defaultLimit) as LimitOpt : 'all'
  const [limitOpt, setLimitOptState] = useState<LimitOpt>(() => loadLimit(limitKey, fallbackLimit))
  const setLimitOpt = (v: LimitOpt) => { localStorage.setItem(limitKey, v); setLimitOptState(v) }

  const availPresets = LIMIT_PRESETS.filter((n) => n < words.length)
  const activeOpt: LimitOpt = limitOpt !== 'all' && Number(limitOpt) < words.length ? limitOpt : 'all'
  const limit = activeOpt === 'all' ? 0 : Number(activeOpt)
  const cap = (n: number) => (limit > 0 ? Math.min(n, limit) : n)
  const tag = (label: string, total: number) => (limit > 0 && total > limit ? `${label} (랜덤 ${limit})` : label)

  const stars = words.filter((w) => w.starred)
  const settings = useSettings()
  const log = useStudyLog()
  const isWeak = (w: Word) => weakWord(w, log)
  const weak = words.filter(isWeak)
  const srs = useSrs()
  const { due, fresh } = srsSplit(words, srs, settings.newCards)
  const todayCards = [...due, ...fresh]

  return (
    <section className={folderLayout ? 'launcher' : 'rounded-2xl border border-black/[0.06] bg-white shadow-sm p-5 sm:p-6'}>
      {availPresets.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 mb-5 pb-5 border-b border-black/[0.06]">
          <div className="inline-flex items-center gap-2">
            <Shuffle size={16} strokeWidth={1.5} className="text-accent" />
            <span className="text-sm font-medium text-ink">단어 수</span>
            {limit > 0 && <span className="text-xs text-sub tabular-nums">최대 {limit}개 랜덤</span>}
          </div>
          <Seg className={folderLayout ? 'segments' : undefined}
            small
            value={activeOpt}
            onChange={setLimitOpt}
            options={[
              ...availPresets.map((n) => ({ v: String(n) as LimitOpt, label: `${n}개` })),
              { v: 'all', label: '전체' },
            ]}
          />
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-5 pb-5 border-b border-black/[0.06]">
        <div className="min-w-0 sm:flex-1">
          <div className="text-[17px] font-medium text-ink inline-flex items-center gap-2"><BookOpen size={17} strokeWidth={1.5} className="text-accent" />학습 모드</div>
        </div>
        <div className="grid grid-cols-2 sm:flex gap-2">
        <Btn className="justify-between sm:justify-center" disabled={!words.length} onClick={() => onStudy(pickWords(words, limit), tag('학습', words.length))}>
          <span>전체 학습</span>
          <span className="text-xs px-2 py-0.5 rounded-md bg-[#F1F3F5] text-sub tabular-nums">{cap(words.length)}</span>
        </Btn>
        <Btn className="justify-between sm:justify-center" disabled={!stars.length} onClick={() => onStudy(pickWords(stars, limit), tag('별표 학습', stars.length))}>
          <Star size={15} strokeWidth={1.5} className="favorite-star" />
          <span>별표 학습</span>
          <span className="text-xs px-2 py-0.5 rounded-md bg-[#F1F3F5] text-sub tabular-nums">{cap(stars.length)}</span>
        </Btn>
        </div>
      </div>
      <div className="mb-5 pb-5 border-b border-black/[0.06]">
        <div className="text-[17px] font-medium text-ink">눌러서 외우기</div>
        <div className="grid grid-cols-2 gap-2 mt-3">
          {/* 오늘 볼 카드를 다 봤으면 전체를 다시 본다 (이때는 복습 일정에 반영하지 않음) */}
          <Btn disabled={!words.length} onClick={() => (todayCards.length ? onDrill(pickSrsCards(due, fresh, limit), 'flash', tag('카드 암기', todayCards.length)) : onDrill(pickWords(words, limit), 'flash', tag('카드 암기', words.length), true))}>
            {folderLayout ? <img src="./voku/mode_flashcards.png" alt="" width={26} /> : <Layers size={16} strokeWidth={1.5} className="text-accent" />}
            <span>카드 암기</span>
            {todayCards.length > 0 && <span className="text-xs px-2 py-0.5 rounded-md bg-[#F1F3F5] text-sub tabular-nums">{cap(todayCards.length)}</span>}
          </Btn>
          <Btn disabled={words.length < 1} onClick={() => onDrill(pickWords(words, limit), 'choice', tag('객관식', words.length))}>
            {folderLayout ? <img src="./voku/mode_test.png" alt="" width={26} /> : <ListChecks size={16} strokeWidth={1.5} className="text-accent" />}
            <span>객관식</span>
            {words.length > 0 && <span className="text-xs px-2 py-0.5 rounded-md bg-[#F1F3F5] text-sub tabular-nums">{cap(words.length)}</span>}
          </Btn>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 mb-5">
        <span className="text-sm font-medium text-sub">시험 모드</span>
        <Seg className={folderLayout ? 'segments' : undefined}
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
        <Btn primary disabled={folderLayout && !words.length} className="h-auto py-3.5 px-5 rounded-xl justify-between" onClick={() => onRun(pickWords(words, limit), tag('전체 시험', words.length), mode)}>
          <span className="inline-flex items-center gap-2">
            <Play size={16} strokeWidth={1.5} />
            <span>{folderLayout ? '전체 시험' : allLabel}</span>
          </span>
          <span className="text-xs px-2 py-0.5 rounded-md bg-white/15 text-white/90 tabular-nums">{cap(words.length)}</span>
        </Btn>
        <Btn className="h-auto py-3.5 px-5 rounded-xl justify-between" disabled={!stars.length} onClick={() => onRun(pickWords(stars, limit), tag('별표 시험', stars.length), mode)}>
          <span className="inline-flex items-center gap-2">
            <Star size={16} strokeWidth={1.5} className="favorite-star" />
            <span>{folderLayout ? '별표 시험' : '별표 단어 시험'}</span>
          </span>
          <span className="text-xs px-2 py-0.5 rounded-md bg-[#F1F3F5] text-sub tabular-nums">{cap(stars.length)}</span>
        </Btn>
        <Btn className="h-auto py-3.5 px-5 rounded-xl justify-between" disabled={!weak.length} onClick={() => onRun(pickWords(weak, limit), tag('취약 단어 시험', weak.length), mode)}>
          <span className="inline-flex items-center gap-2">
            <AlertCircle size={16} strokeWidth={1.5} className="text-sub" />
            <span>{folderLayout ? '취약 시험' : '취약 단어 시험'}</span>
          </span>
          <span className="text-xs px-2 py-0.5 rounded-md bg-[#F1F3F5] text-sub tabular-nums">{cap(weak.length)}</span>
        </Btn>
      </div>
    </section>
  )
}
