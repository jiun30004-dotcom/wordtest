import { LoadingState } from '../components/Feedback'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Eraser, LogOut, Maximize2, Pen, Star, Triangle, Undo2, Volume2, X } from 'lucide-react'
import { db, saveSettings, useSettings } from '../db'
import { gradeTyping } from '../lib/grader'
import { dirFor, gradeInk, handwritten, prepareGrading, promptAnswer, revealItems, shuffleArr } from '../lib/quiz'
import { speak } from '../lib/tts'
import { complete, saveDraft } from '../lib/records'
import type { ID, Direction, InputKind, QuizSession, Res, Settings, Stroke, Word } from '../types'
import HandCanvas, { PEN_SIZES } from '../components/HandCanvas'
import { Btn, Seg, Toggle, isIPad, useSize, useViewportWide } from '../components/ui'
import type { Route } from '../App'

interface Q {
  s: QuizSession
  words: Map<ID, Word>
  settings: Settings
  tool: 'pen' | 'eraser'
  setTool: (tool: 'pen' | 'eraser') => void
  accept: (t: string) => boolean
  setInk: (i: number, st: Stroke[]) => void
  setTyped: (i: number, v: string) => void
  clearCell: (i: number) => void
  reading: number[]
  reveal: (idxs: number[]) => void
  toggleRes: (i: number) => void
  setRes: (i: number, r: Res) => void
  toggleStar: (id: ID) => void
  patch: (p: Partial<QuizSession>) => void
  finish: (graded?: QuizSession['res']) => void
  askExit: () => void
  say: (w: Word | undefined, rate?: number) => void
}

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))

export default function Quiz({ go }: { go: (r: Route) => void }) {
  const settings = useSettings()
  const wide = useViewportWide()
  const [reading, setReading] = useState<number[]>([])
  const [s, setS] = useState<QuizSession | null>(null)
  const [words, setWords] = useState<Map<ID, Word>>(new Map())
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen')
  const sRef = useRef<QuizSession | null>(null)
  const lastCell = useRef(0)
  const finishing = useRef(false)
  sRef.current = s

  // 로드
  useEffect(() => {
    ;(async () => {
      const cur = (await db.kv.get('activeQuiz'))?.value as QuizSession | undefined
      if (!cur) return go({ n: 'home' })
      const ws = await db.words.bulkGet(cur.baseIds)
      setWords(new Map(ws.filter(Boolean).map((w) => [w!.id!, w!])))
      setS(prepareGrading(cur))
    })()
  }, [go])

  // 자동 임시저장 (사파리 새로고침 대비)
  useEffect(() => {
    if (!s) return
    const t = setTimeout(() => saveDraft(s), 250)
    return () => clearTimeout(t)
  }, [s])
  useEffect(() => {
    const flush = () => sRef.current && saveDraft(sRef.current)
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', flush)
    }
  }, [])

  const finger = settings.fingerWrite === 'on' || (settings.fingerWrite === 'auto' && !isIPad())
  const accept = useCallback((t: string) => t === 'pen' || t === 'mouse' || (t === 'touch' && finger), [finger])

  const patch = useCallback((p: Partial<QuizSession>) => setS((prev) => prev && { ...prev, ...p }), [])

  const q = useMemo<Q | null>(() => {
    if (!s) return null
    const upd = (fn: (p: QuizSession) => QuizSession) => setS((prev) => (prev ? fn(prev) : prev))
    return {
      s, words, settings, tool, setTool, accept, patch,
      setInk: (i, st) => { lastCell.current = i; upd((p) => ({ ...p, ink: { ...p.ink, [i]: st } })) },
      setTyped: (i, v) => upd((p) => ({ ...p, typed: { ...p.typed, [i]: v } })),
      clearCell: (i) => upd((p) => ({ ...p, ink: { ...p.ink, [i]: [] }, typed: { ...p.typed, [i]: '' } })),
      reading,
      reveal: async (idxs) => {
        // 채점 표시로 캔버스가 줄어들기 전에 필기 레이어만 복사한다.
        const jobs = idxs.flatMap(i => {
          if (s.rev[i] || !handwritten(s, i)) return []
          const source = document.querySelector<HTMLCanvasElement>(`[data-cell="${i}"] canvas`)
          if (!source) return []
          const copy = document.createElement('canvas')
          copy.width = source.width
          copy.height = source.height
          copy.getContext('2d')?.drawImage(source, 0, 0)
          const item = s.items[i]
          const { answer, foreignAnswer } = promptAnswer(item, words.get(item.wordId), s.mode)
          return [{ i, copy, answer, foreignAnswer }]
        })
        upd(p => revealItems(p, idxs, words))
        if (!jobs.length) return
        setReading(prev => [...prev, ...jobs.map(job => job.i)])
        for (const { i, copy, answer, foreignAnswer } of jobs) {
          try {
            const { recognize } = await import('../ocr/recognize')
            const result = await recognize(copy, foreignAnswer ? 'latin' : 'korean')
            if (result) upd(p => gradeInk(p, i, answer, result))
          } catch {
            // 오프라인 첫 사용 또는 모델 실행 실패 시 직접 채점할 수 있다.
          } finally {
            copy.width = copy.height = 0
            setReading(prev => prev.filter(index => index !== i))
          }
        }
      },
      toggleRes: (i) => upd((p) => ({ ...p, res: { ...p.res, [i]: p.res[i] === 'o' ? 'x' : p.res[i] === 'x' || p.res[i] === 'p' ? (p.res[i] === 'p' ? 'x' : 'o') : 'x' } })),
      setRes: (i, r) => upd((p) => ({ ...p, res: { ...p.res, [i]: r } })),
      toggleStar: async (id) => {
        const w = words.get(id)
        if (!w) return
        const starred = (w.starred ? 0 : 1) as 0 | 1
        await db.words.update(id, { starred })
        setWords((m) => new Map(m).set(id, { ...w, starred }))
      },
      askExit: async () => {
        if (!confirm('시험에서 나갈까요? 진행 상황은 임시저장됩니다.')) return
        try { await saveDraft(s) }
        catch { alert('임시 저장에 실패했어요. 다시 시도해 주세요.'); return }
        localStorage.removeItem('inQuiz')
        go(s.back ?? { n: 'home' })
      },
      // graded: 마지막 문제를 고르자마자 끝낼 때, 아직 화면 상태에 반영되지 않은 채점
      finish: async (graded) => {
        const cur = sRef.current && { ...sRef.current, res: { ...sRef.current.res, ...graded } }
        if (!cur || finishing.current) return
        const pending = cur.items.findIndex((_, i) => cur.rev[i] && !cur.res[i])
        if (pending >= 0) {
          patch({ pos: pending })
          alert('아직 채점하지 않은 답안이 있어요. 맞음 또는 틀림을 선택해 주세요.')
          return
        }
        finishing.current = true
        const open = cur.items.filter((_, i) => !cur.rev[i]).length
        if (open && !confirm(`정답을 확인하지 않은 ${open}문제는 결과에서 제외됩니다. 결과를 볼까요?`)) {
          finishing.current = false
          return
        }
        try { await complete(cur, words) }
        catch {
          finishing.current = false
          alert('시험 결과를 저장하지 못했어요. 저장 공간과 진행 중인 시험을 확인해 주세요.')
          return
        }
        localStorage.removeItem('inQuiz')
        go({ n: 'result' })
      },
      say: (w, rate = 1) => w && speak(w.foreign, w.lang, settings.enVoice, rate),
    }
  }, [s, words, settings, tool, accept, patch, go, reading])

  if (!s || !q) return <LoadingState />

  const doneCount = s.items.reduce((n, _, i) => n + (s.rev[i] && s.res[i] ? 1 : 0), 0)
  const pct = (doneCount / s.items.length) * 100

  // 방향/섞기 변경: 아직 확인하지 않은 문제에만 적용
  const reflow = (direction: Direction, shuffle: boolean) => {
    setS((p) => {
      if (!p) return p
      const slots = p.items.map((_, i) => i).filter((i) => !p.rev[i])
      let ids = slots.map((i) => p.items[i].wordId)
      if (shuffle !== p.shuffle) ids = shuffle ? shuffleArr(ids) : ids.sort((a, b) => p.baseIds.indexOf(a) - p.baseIds.indexOf(b))
      const items = [...p.items]
      const ink = { ...p.ink }
      const typed = { ...p.typed }
      slots.forEach((slot, k) => {
        items[slot] = { wordId: ids[k], dir: dirFor(direction, k) }
        delete ink[slot]
        delete typed[slot]
      })
      return { ...p, direction, shuffle, items, ink, typed }
    })
    saveSettings({ direction, shuffle })
  }
  const setInput = (input: InputKind) => {
    patch({ input })
    saveSettings({ input })
  }
  const undo = () => {
    const i = s.mode === 'sheet' ? lastCell.current : s.pos
    const st = s.ink[i] ?? []
    if (st.length && !s.rev[i]) q.setInk(i, st.slice(0, -1))
  }
  const mode = { sheet: 'test', focus: 'writing', tts: 'listening' }[s.mode]
  return (
    <div className="voku exam fixed inset-0 flex flex-col safe-t safe-b noselect">
      <div className="shrink-0">
        <div className="flex items-center gap-1 md:gap-2 px-3 md:px-4 py-1">
          <button
            className="h-10 pl-1.5 pr-1 md:pr-3 -ml-2 shrink-0 whitespace-nowrap rounded-lg inline-flex items-center gap-0.5 text-sm text-sub hover:text-ink hover:bg-black/[0.05] transition-colors"
            onClick={q.askExit}
            title="나가기 (임시저장됨)"
            aria-label="나가기"
          >
            <ChevronLeft size={20} strokeWidth={1.5} />
            <span className="hidden md:inline">나가기</span>
          </button>
          <img src={`./voku/mode_${mode}.png`} width={28} alt="" />
          <div className="min-w-0 flex-1 font-semibold text-sm md:text-base tracking-tight text-ink truncate" title={s.title}>{s.title}</div>
          {s.input === 'pen' && (
            <div className="md:hidden ml-auto flex items-center gap-0.5 shrink-0">
              <Seg
                small
                value={tool}
                onChange={setTool}
                options={[
                  { v: 'pen', label: <Pen size={14} strokeWidth={1.5} aria-label="펜" /> },
                  { v: 'eraser', label: <Eraser size={14} strokeWidth={1.5} aria-label="지우개" /> },
                ]}
              />
              <button
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-sub hover:text-ink hover:bg-black/[0.05] transition-colors"
                onClick={undo}
                aria-label="되돌리기"
              >
                <Undo2 size={15} strokeWidth={1.5} />
              </button>
            </div>
          )}
          <div className={`${s.input === 'pen' ? 'sm:ml-auto' : 'ml-auto'} shrink-0 text-xs font-medium tabular-nums px-2 py-1 rounded-md bg-accent-soft text-accent`}>
            {doneCount} / {s.items.length}
          </div>
        </div>
        <div className="h-1.5 mx-4 rounded-full overflow-hidden bg-accent-soft">
          <div className="h-full rounded-full bg-accent-brand transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
        <div className="exam-tools flex items-center gap-2 px-3 py-2 overflow-x-auto no-scrollbar">
          <Seg
            small
            disabled={s.mode === 'tts'}
            value={s.direction}
            onChange={(v) => reflow(v, s.shuffle)}
            options={[{ v: 'f2k', label: '외→한' }, { v: 'k2f', label: '한→외' }, { v: 'cross', label: '교차' }]}
          />
          <Toggle small on={s.shuffle} onChange={(v) => reflow(s.direction, v)} label="순서 섞기" shortLabel="섞기" />
          <Seg small value={s.input} onChange={setInput} options={[{ v: 'pen', label: '필기' }, { v: 'type', label: '타이핑' }]} />
          {s.input === 'pen' && (
            <div className="hidden md:block ml-auto"><PenTools q={q} undo={undo} /></div>
          )}
        </div>
      </div>
      {s.mode === 'sheet' ? <Sheet q={q} wide={wide} /> : <Focus q={q} />}
    </div>
  )
}

function InkReading({ q, index }: { q: Q; index: number }) {
  const text = q.s.recognized?.[index]
  const res = q.s.res[index]
  const busy = q.reading.includes(index) && !res
  return (
    <div className="h-6 shrink-0 px-1 text-xs leading-6 text-center overflow-x-auto whitespace-nowrap text-sub" role="status">
      {busy ? '필기 인식 중…' : text ? `인식 · ${text}${res === 'p' ? ' (부분 정답)' : res ? '' : ' (확인 필요)'}` :
        res ? '직접 채점' : '인식 불가 · 직접 채점'}
    </div>
  )
}

function PenTools({ q, undo }: { q: Q; undo: () => void }) {
  return (
    <div className="pen-tools flex items-center gap-1.5">
      <Seg small value={q.tool} onChange={q.setTool} options={[
        { v: 'pen', label: <span className="flex gap-1 items-center"><Pen size={15} />펜</span> },
        { v: 'eraser', label: <span className="flex gap-1 items-center"><Eraser size={15} />지우개</span> },
      ]} />
      <Seg small value={q.settings.penSize} onChange={v => saveSettings({ penSize: v })}
        options={(['s', 'm', 'l'] as const).map(v => ({
          v, label: <span aria-label={{ s: '가늘게', m: '보통', l: '굵게' }[v]} className="grid w-4 place-items-center">
            <span className="rounded-full bg-current" style={{ width: PEN_SIZES[v] + 2, height: PEN_SIZES[v] + 2 }} />
          </span>,
        }))} />
      <button aria-label="되돌리기" title="되돌리기" className="grid place-items-center w-10 h-11 text-accent" onClick={undo}><Undo2 size={18} /></button>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 공통: 답안 칸 (필기 캔버스 / 타이핑 입력 + 채점 오버레이)            */
/* ------------------------------------------------------------------ */
function AnswerArea({ idx, q, className = '', big, onEnter, zoom = 1, onZoom }: { idx: number; q: Q; className?: string; big?: boolean; onEnter?: () => void; zoom?: number; onZoom?: (aspect: number, width: number) => void }) {
  const { s } = q
  const it = s.items[idx]
  const w = q.words.get(it.wordId)
  const { answer, foreignAnswer } = promptAnswer(it, w, s.mode)
  const revealed = !!s.rev[idx]
  const strokes = s.ink[idx] ?? []
  const typed = s.typed[idx] ?? ''
  const typedSize = foreignAnswer ? (big ? 'text-[28px]' : 'text-xl') : (big ? 'text-2xl' : 'text-base')
  const res = s.res[idx]
  const g = revealed && typed.trim() ? gradeTyping(answer, typed) : null
  const showCanvas = (s.input === 'pen' && !revealed) || (revealed && strokes.length > 0)
  const hasContent = strokes.length > 0 || typed !== ''
  const blank = !typed.trim() && strokes.length === 0

  // 정답 보기: 맞은 칸은 내 답을 그대로 두고 체크 + 작은 정답, 틀린 칸·빈칸·아직 채점하지 않은 필기는 아래 띠에 정답
  const ok = res === 'o' && !blank
  const tone = blank ? 'zinc' : !res ? 'open' : res === 'o' ? 'ok' : res === 'p' ? 'mid' : 'bad'
  const bandCls = {
    zinc: 'bg-zinc-100 text-zinc-500',
    open: 'bg-accent-soft text-accent-ink',
    ok: 'bg-emerald-50 text-emerald-700',
    mid: 'bg-amber-50 text-amber-700',
    bad: 'bg-red-50 text-bad',
  }[tone]
  const answerText = g && g.verdict === 'partial'
    ? g.parts.map((p, i) => <span key={i} className={p.ok ? '' : 'opacity-60'}>{i ? ', ' : ''}{p.label}{p.ok ? '' : '(누락)'}</span>)
    : answer
  const mark = (
    <span className="w-6 h-6 inline-flex items-center justify-center">
      {res === 'o' && <Check size={16} strokeWidth={2.25} className="text-accent" />}
      {res === 'p' && <Triangle size={14} strokeWidth={1.75} className="text-amber-500" />}
      {res === 'x' && <X size={16} strokeWidth={2.25} className={blank ? 'text-zinc-400' : 'text-bad'} />}
    </span>
  )
  const [cellRef, cell] = useSize<HTMLDivElement>()
  // 띠 높이만큼 글씨를 가로세로 같은 비율로 줄여 위쪽에 둔다 (찌그러지지 않게)
  const band = revealed && !ok ? (big ? 48 : 30) : 0
  const inkScale = band && cell.h ? Math.max(0.4, (cell.h - band) / cell.h) : 1

  return (
    <div ref={cellRef} data-cell={idx} className={`relative overflow-hidden bg-white ${className}`} onClick={revealed && !handwritten(s, idx) ? () => q.toggleRes(idx) : undefined}>
      {showCanvas && (
        <div className="absolute inset-0" style={inkScale < 1 ? { transform: `scale(${inkScale})`, transformOrigin: 'top center' } : undefined}>
          <HandCanvas strokes={strokes} onChange={(st) => q.setInk(idx, st)} tool={q.tool} size={PEN_SIZES[q.settings.penSize]} locked={revealed} accept={q.accept} zoom={zoom} />
        </div>
      )}
      {!revealed && s.input === 'type' && (
        <input
          data-ti={idx}
          value={typed}
          onChange={(e) => q.setTyped(idx, e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); onEnter?.() } }}
          autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false}
          lang={foreignAnswer ? w?.lang : 'ko'}
          placeholder={big ? '정답을 입력하세요' : ''}
          className={`absolute inset-0 w-full h-full bg-transparent outline-none px-9 text-center text-ink placeholder:text-zinc-300 ${typedSize}`}
        />
      )}
      {!revealed && onZoom && (
        <button
          className="absolute bottom-0 left-0 w-8 h-8 rounded-md inline-flex items-center justify-center text-sub hover:text-sub hover:bg-black/[0.05] z-10 transition-colors"
          title="칸 확대"
          aria-label="칸 확대"
          onClick={(e) => { const r = e.currentTarget.closest('[data-cell]')!.getBoundingClientRect(); onZoom(r.width / r.height, r.width) }}
        >
          <Maximize2 size={13} strokeWidth={1.5} />
        </button>
      )}
      {!revealed && hasContent && (
        <button
          className="absolute top-1 right-1 w-7 h-7 rounded-md inline-flex items-center justify-center text-sub hover:text-ink hover:bg-black/[0.05] z-10 transition-colors"
          title="칸 비우기"
          aria-label="칸 비우기"
          onClick={() => q.clearCell(idx)}
        >
          <X size={14} strokeWidth={1.5} />
        </button>
      )}

      {revealed && (
        <>
          {/* 내 답 (타이핑) 또는 빈칸 표시 — 띠 위쪽 영역 */}
          {(typed.trim() || blank) && (
            <div
              className={`absolute inset-x-0 top-0 flex items-center justify-center px-8 pointer-events-none ${blank ? 'text-zinc-400' : 'text-ink'} ${blank ? (big ? 'text-base' : 'text-[13px]') : typedSize}`}
              style={{ bottom: band }}
            >
              {blank ? '빈칸' : <span className={`truncate ${res === 'x' ? 'line-through decoration-bad/60' : ''}`}>{typed}</span>}
            </div>
          )}
          {ok ? (
            <>
              {/* 타이핑이 정답과 똑같으면 작은 정답은 생략 */}
              {typed.trim() !== answer.trim() && (
                <div className={`absolute right-2 bottom-1 max-w-[70%] truncate text-accent pointer-events-none ${foreignAnswer ? (big ? 'text-xl' : 'text-base') : (big ? 'text-base' : 'text-[13px]')}`}>{answerText}</div>
              )}
            </>
          ) : (
            <div className={`absolute inset-x-0 bottom-0 ${big ? 'h-12' : 'h-[30px]'} ${bandCls} flex items-center gap-1 pl-3 pr-1 pointer-events-none`}>
              <div className={`flex-1 min-w-0 truncate font-semibold leading-snug ${big ? 'text-center pl-6' : ''} ${foreignAnswer ? (big ? 'text-[28px]' : 'text-xl') : (big ? 'text-2xl' : 'text-[17px]')}`}>{answerText}</div>
              {mark}
            </div>
          )}
          <div className="absolute top-1 right-1 z-10 flex items-center gap-1">
            {g && res !== 'o' && (
              <button
                className="h-6 px-2 rounded-md border border-black/[0.08] bg-white shadow-xs text-[12px] font-medium text-ink hover:bg-zinc-50 transition-colors"
                onClick={(e) => { e.stopPropagation(); q.setRes(idx, 'o') }}
              >
                {big ? '정답으로 인정' : '인정'}
              </button>
            )}
            {ok && <span className="pointer-events-none">{mark}</span>}
          </div>
        </>
      )}
    </div>
  )
}

function IconBtn({ children, on, onClick, label }: { children: React.ReactNode; on?: boolean; onClick: () => void; label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={(e) => { e.stopPropagation(); onClick() }}
      className={`w-7 h-7 inline-flex items-center justify-center rounded-md transition-colors ${on ? 'text-ink' : 'text-zinc-300 hover:text-sub'} hover:bg-black/[0.04]`}
    >
      {children}
    </button>
  )
}

/* ------------------------------------------------------------------ */
/* 모드 1: 시험지                                                      */
/* ------------------------------------------------------------------ */
function Sheet({ q, wide }: { q: Q; wide: boolean }) {
  const { s } = q
  const [zoomed, setZoomed] = useState<{ idx: number; aspect: number; width: number } | null>(null)
  const [ref, size] = useSize<HTMLDivElement>()
  const N = s.items.length
  const per = wide && size.h >= 440 ? 2 : 1 // 아이패드 4칸(단어|뜻|단어|뜻), 아이폰 2칸
  const HDR = 34
  const HINT = 36
  const avail = Math.max(88, size.h - HDR - 14)
  const maxRows = clamp(Math.floor(avail / 88), 1, wide ? 12 : 8)
  const perPage = maxRows * per
  // 한 페이지에 다 들어가면 빈 행 없이 필요한 만큼만
  const rows = N <= perPage ? Math.ceil(N / per) : maxRows
  const start = Math.floor(s.pos / perPage) * perPage
  const pages = Math.ceil(N / perPage)
  const page = start / perPage
  const idxs = Array.from({ length: Math.min(perPage, N - start) }, (_, k) => start + k)
  const allRev = idxs.every((i) => s.rev[i])
  const hint = idxs.some((i) => s.rev[i] && handwritten(s, i))
  const pending = idxs.filter((i) => s.rev[i] && !s.res[i]).length
  const rowH = clamp(Math.floor((avail - (hint ? HINT : 0)) / rows), 88, wide ? 110 : 100)
  const gradeHeight = 40
  const reading = idxs.filter(i => q.reading.includes(i) && !s.res[i]).length
  const isLast = page >= pages - 1
  const goto = (p: number) => q.patch({ pos: clamp(p, 0, pages - 1) * perPage })

  const nextInput = (i: number) => {
    const el = document.querySelector<HTMLInputElement>(`[data-ti="${i + 1}"]`)
    el?.focus()
  }

  const cols = per * 2
  const cell = 'border-b border-r border-black/[0.06]'
  return (
    <>
      <div ref={ref} className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0 px-3 md:px-4 pb-3 overflow-auto">
          <div className="rounded-2xl border border-black/[0.06] bg-white shadow-sm overflow-hidden">
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `${HDR}px repeat(${rows}, ${rowH + (hint ? gradeHeight + 24 : 0)}px)` }}>
              {/* 헤더 */}
              {Array.from({ length: cols }, (_, c) => (
                <div key={`h${c}`} className={`${cell} bg-accent-soft text-xs font-semibold text-accent flex items-center justify-center`}>
                  {c % 2 === 0 ? '단어' : '뜻'}
                </div>
              ))}
              {Array.from({ length: rows }, (_, r) =>
                Array.from({ length: per }, (_, c) => {
                  const i = start + r * per + c
                  if (i >= N) return [<div key={`e${r}-${c}a`} className={cell} />, <div key={`e${r}-${c}b`} className={cell} />]
                  const it = s.items[i]
                  const w = q.words.get(it.wordId)
                  const { prompt } = promptAnswer(it, w, s.mode)
                  const revealed = !!s.rev[i]
                  const promptSize = it.dir === 'f2k'
                    ? (prompt.length > 18 ? 'text-[19px]' : 'text-[23px]')
                    : (prompt.length > 18 ? 'text-base' : 'text-[19px]')
                  const promptCell = (
                    <div key={`p${i}`} className={`${cell} relative bg-surface flex items-center justify-center px-2 pt-7 pb-1 text-center text-ink`}>
                      <span lang={it.dir === 'f2k' ? w?.lang : 'ko'} className={`leading-snug [overflow-wrap:anywhere] text-balance min-w-0 max-h-full overflow-auto font-semibold ${promptSize}`}>{prompt}</span>
                      <div className="absolute top-0.5 right-0.5 flex">
                        {revealed && (
                          <IconBtn label="발음" onClick={() => q.say(w)}>
                            <Volume2 size={14} strokeWidth={1.5} className="text-sub" />
                          </IconBtn>
                        )}
                        <IconBtn label="별표" on={!!w?.starred} onClick={() => w && q.toggleStar(w.id!)}>
                          <Star size={14} strokeWidth={1.5} className={w?.starred ? 'favorite-star' : 'text-zinc-300'} />
                        </IconBtn>
                      </div>
                    </div>
                  )
                  const written = revealed && handwritten(s, i)
                  const ansCell = (
                    <div key={`a${i}`} className={`${cell} flex flex-col min-w-0`}>
                      <AnswerArea idx={i} q={q} className="flex-1 min-h-0" onEnter={() => nextInput(i)} onZoom={(aspect, width) => setZoomed({ idx: i, aspect, width })} />
                      {written && <InkReading q={q} index={i} />}
                      {written && (
                        <div role="group" aria-label={`${i + 1}번 필기 채점`} className="flex shrink-0 gap-1 p-0.5" style={{ height: gradeHeight }}>
                          <button aria-pressed={s.res[i] === 'x'} onClick={() => q.setRes(i, 'x')}
                            className="flex-1 flex items-center justify-center rounded-lg"><X size={15} />틀림</button>
                          <button aria-pressed={s.res[i] === 'o'} onClick={() => q.setRes(i, 'o')}
                            className="flex-1 flex items-center justify-center rounded-lg"><Check size={15} />맞음</button>
                        </div>
                      )}
                    </div>
                  )
                  return it.dir === 'f2k' ? [promptCell, ansCell] : [ansCell, promptCell]
                }),
              )}
            </div>
          </div>
        </div>
        {hint && (
          <div role="status" style={{ height: HINT }} className="shrink-0 flex items-center justify-center text-sm bg-accent-soft text-accent-ink">
            <span>{reading ? `필기 인식 중 · 남은 ${reading}개` : pending ? `직접 채점해 주세요 · 남은 ${pending}개` : '채점 완료 · 틀림 또는 맞음으로 수정할 수 있어요'}</span>
          </div>
        )}
      </div>
      <div className="exam-nav shrink-0 flex items-center gap-2 px-3 py-2 bg-white border-t border-black/[0.06]">
        <Btn small title="나가기" className="shrink-0" onClick={q.askExit}><LogOut size={15} strokeWidth={1.5} /><span className="hidden sm:inline">나가기</span></Btn>
        {pages > 1 && (<>
        <Btn small title="이전 페이지" className="shrink-0" disabled={page === 0} onClick={() => goto(page - 1)}>
          <ChevronLeft size={15} strokeWidth={1.5} />
          <span className="hidden sm:inline">이전</span>
        </Btn>
        <div className="text-xs font-medium text-sub tabular-nums min-w-10 sm:w-14 text-center whitespace-nowrap">{page + 1} / {pages}</div>
        <Btn small title="다음 페이지" className="shrink-0" disabled={isLast} onClick={() => goto(page + 1)}>
          <span className="hidden sm:inline">다음</span>
          <ChevronRight size={15} strokeWidth={1.5} />
        </Btn>
        </>)}
        <div className="ml-auto flex gap-2 shrink-0">
          {!allRev ? (
            <Btn primary onClick={() => q.reveal(idxs)}>정답 보기</Btn>
          ) : pending ? (
            <Btn disabled>미채점 {pending}개</Btn>
          ) : isLast ? (
            <Btn primary onClick={() => q.finish()}>결과 보기</Btn>
          ) : (
            <Btn primary onClick={() => goto(page + 1)}>다음 페이지</Btn>
          )}
        </div>
      </div>
      {zoomed && <ZoomCell q={q} z={zoomed} start={start} count={idxs.length} onChange={setZoomed} />}
    </>
  )
}

/** 칸 확대: 같은 비율로 크게 띄워 쓴다. 획은 0~1 좌표라 닫으면 그대로 원래 칸에 들어간다 */
function ZoomCell({ q, z, start, count, onChange }: {
  q: Q; z: { idx: number; aspect: number; width: number }; start: number; count: number
  onChange: (z: { idx: number; aspect: number; width: number } | null) => void
}) {
  const { s } = q
  const it = s.items[z.idx]
  const w = q.words.get(it.wordId)
  const { prompt } = promptAnswer(it, w, s.mode)
  const vw = typeof window !== 'undefined' ? window.innerWidth : 800
  const vh = typeof window !== 'undefined' ? window.innerHeight : 600
  // 가로는 화면의 92%, 세로는 화면의 55%를 넘지 않게 (키보드가 올라와도 보이도록)
  const width = Math.min(vw * 0.92, vh * 0.55 * z.aspect, 900)
  const height = width / z.aspect
  const move = (d: number) => {
    const n = z.idx + d
    if (n < start || n >= start + count || s.rev[n]) return
    onChange({ ...z, idx: n })
  }
  const canPrev = z.idx > start && !s.rev[z.idx - 1]
  const canNext = z.idx < start + count - 1 && !s.rev[z.idx + 1]
  return (
    <div className="fixed inset-0 z-40 bg-[#24232C]/50 flex overflow-auto p-3" onClick={() => onChange(null)}>
      <div className="m-auto flex flex-col items-center gap-3 max-w-full" onClick={(e) => e.stopPropagation()}>
        <div className={`text-center text-white font-semibold tracking-tight break-words max-w-full ${it.dir === 'f2k' ? 'text-[34px]' : 'text-[28px]'}`}>{prompt}</div>
        <div className="rounded-2xl overflow-hidden border border-black/[0.08] bg-white" style={{ width, height }}>
          <AnswerArea key={z.idx} idx={z.idx} q={q} big zoom={width / z.width} className="w-full h-full" onEnter={() => move(1)} />
        </div>
        {s.input === 'pen' && (
          <div className="bg-white rounded-xl px-1">
            <PenTools q={q} undo={() => q.setInk(z.idx, (s.ink[z.idx] ?? []).slice(0, -1))} />
          </div>
        )}
        <div className="flex items-center gap-2">
          <Btn small disabled={!canPrev} onClick={() => move(-1)}><ChevronLeft size={15} strokeWidth={1.5} /><span>이전 칸</span></Btn>
          <Btn small onClick={() => onChange(null)}><X size={15} strokeWidth={1.5} /><span>닫기</span></Btn>
          <Btn small disabled={!canNext} onClick={() => move(1)}><span>다음 칸</span><ChevronRight size={15} strokeWidth={1.5} /></Btn>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 모드 2/3: 집중 쓰기 · TTS 받아쓰기                                   */
/* ------------------------------------------------------------------ */
function Focus({ q }: { q: Q }) {
  const { s } = q
  const N = s.items.length
  const i = clamp(s.pos, 0, N - 1)
  const it = s.items[i]
  const w = q.words.get(it.wordId)
  const { prompt } = promptAnswer(it, w, s.mode)
  const revealed = !!s.rev[i]
  const last = i === N - 1
  const res = s.res[i]
  const tts = s.mode === 'tts'
  const autoPlayed = useRef<number | null>(null)
  const playOnce = (index: number) => {
    if (!tts || !s.ttsAuto || autoPlayed.current === index) return
    const word = q.words.get(s.items[index].wordId)
    if (!word) return
    autoPlayed.current = index
    q.say(word)
  }

  const next = (graded?: QuizSession['res']) => {
    if (last) return q.finish(graded)
    q.patch({ pos: i + 1 })
    // iOS에서는 버튼을 누른 시점에 재생하고, 화면 전환 후 중복 호출을 막는다.
    playOnce(i + 1)
  }
  const written = handwritten(s, i)
  const grade = (r: Res) => {
    q.setRes(i, r)
    next({ [i]: r })
  }
  const enter = () => {
    if (!revealed) q.reveal([i])
    else if (!written || res) next() // 필기는 맞았는지 고르기 전에 넘어가지 않는다
  }

  // 첫 진입 시 자동 재생 시도 (iOS 는 제스처가 필요해 무시될 수 있음)
  useEffect(() => {
    if (autoPlayed.current !== i) autoPlayed.current = null
    if (!s.rev[i]) playOnce(i)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, tts])

  // 하드웨어 키보드: Enter
  useEffect(() => {
    if (s.input === 'type' && !revealed) return // 입력창의 Enter 가 처리
    const f = (e: KeyboardEvent) => e.key === 'Enter' && !e.repeat && enter()
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  })

  return (
    <div className="exam-focus flex-1 min-h-0 flex flex-col gap-3 px-3 pb-3 md:px-5 md:pb-5 max-w-4xl w-full mx-auto overflow-auto">
      {tts ? (
        <div className="exam-prompt shrink-0 flex flex-col items-center gap-2 py-4 md:py-6 rounded-2xl bg-accent-soft">
          <div className="flex gap-2.5">
            <button
              className="py-3 px-4 rounded-xl bg-accent text-white text-sm font-semibold hover:bg-accent-hover active:bg-accent-press inline-flex items-center gap-2 transition-all"
              onClick={() => q.say(w)}
            >
              <Volume2 size={18} strokeWidth={1.5} />
              <span>발음 듣기</span>
            </button>
            <button
              className="py-3 px-4 rounded-xl bg-white border border-black/[0.06] text-ink text-sm font-semibold hover:bg-zinc-50 active:bg-zinc-100 inline-flex items-center gap-2 transition-all"
              onClick={() => q.say(w, 0.7)}
            >
              0.7x 느리게
            </button>
          </div>
          {revealed && <div className="text-sm text-sub">{w?.korean}</div>}
        </div>
      ) : (
        <div className="exam-prompt shrink-0 text-center p-4 md:p-6 rounded-2xl bg-accent-soft">
          <div className="text-xs font-medium text-sub mb-1.5">{it.dir === 'f2k' ? '단어' : '뜻'}</div>
          <div className={`font-bold leading-snug break-words ${it.dir === 'f2k' ? 'text-[34px] md:text-[42px]' : 'text-[28px] md:text-[34px]'}`}>{prompt}</div>
        </div>
      )}

      {tts && (
        <div className="exam-voice shrink-0 flex flex-wrap items-center justify-center gap-2">
          <Toggle small on={s.ttsAuto} onChange={(v) => { q.patch({ ttsAuto: v }); saveSettings({ ttsAuto: v }) }} label="발음 자동 재생" />
        </div>
      )}
      <div className="exam-paper flex-1 min-h-[160px] flex flex-col">
        <AnswerArea idx={i} q={q} big className="flex-1 min-h-0 rounded-2xl border border-[#DCD4EE]" onEnter={enter} />
        {revealed && written && <InkReading q={q} index={i} />}
      </div>

      {revealed && w?.example && (
        <div className="shrink-0 text-center leading-snug px-2">
          <div className="text-lg sm:text-xl text-zinc-700">{w.example}</div>
          {w.exampleKo && <div className="text-[17px] sm:text-base text-zinc-400 mt-1">{w.exampleKo}</div>}
        </div>
      )}

      <div className="exam-nav shrink-0 flex flex-wrap items-center gap-2">
        <Btn title="나가기" onClick={q.askExit} aria-label="나가기"><LogOut size={16} strokeWidth={1.5} /></Btn>
        <Btn disabled={i === 0} onClick={() => q.patch({ pos: i - 1 })} title="이전">
          <ChevronLeft size={18} strokeWidth={1.5} />
        </Btn>
        <button
          className="w-11 h-11 rounded-xl border border-black/[0.06] bg-white shadow-sm inline-flex items-center justify-center hover:bg-zinc-50 transition-colors"
          onClick={() => w && q.toggleStar(w.id!)}
          aria-label="별표"
        >
          <Star size={18} strokeWidth={1.5} className={w?.starred ? 'favorite-star' : 'text-zinc-300'} />
        </button>
        {!tts && (
          <button
            className="w-11 h-11 rounded-xl border border-black/[0.06] bg-white shadow-sm inline-flex items-center justify-center text-sub hover:text-ink hover:bg-zinc-50 transition-colors"
            onClick={() => q.say(w)}
            aria-label="발음"
          >
            <Volume2 size={18} strokeWidth={1.5} />
          </button>
        )}
        <div className="ml-auto flex items-center gap-2">
          {!revealed ? (
            <Btn primary onClick={() => q.reveal([i])}>정답 보기</Btn>
          ) : written && res ? (
            <>
              <Btn onClick={() => q.setRes(i, res === 'o' ? 'x' : 'o')}>{res === 'o' ? '틀림으로 수정' : '맞음으로 수정'}</Btn>
              <Btn primary onClick={() => next()}>{last ? '결과 보기' : '다음'}</Btn>
            </>
          ) : written ? (
            <>
              <Btn danger primary={res === 'x'} onClick={() => grade('x')}><X size={16} strokeWidth={2} />틀렸어요</Btn>
              <Btn primary={res !== 'x'} onClick={() => grade('o')}><Check size={16} strokeWidth={2} />맞았어요</Btn>
            </>
          ) : (
            <>
              {res !== 'o' && <Btn onClick={() => q.setRes(i, 'o')}>정답으로 인정</Btn>}
              <Btn primary onClick={() => next()}>
                {last ? '결과 보기' : <><span>다음</span><ChevronRight size={16} strokeWidth={1.5} /></>}
              </Btn>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
