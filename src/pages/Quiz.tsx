import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { db, saveSettings, useSettings } from '../db'
import { gradeTyping } from '../lib/grader'
import { buildItems, dirFor, promptAnswer, shuffleArr, isWrong } from '../lib/quiz'
import { speak } from '../lib/tts'
import type { Direction, InputKind, QuizSession, Res, Settings, Stroke, Word } from '../types'
import HandCanvas from '../components/HandCanvas'
import { Btn, Seg, Toggle, isIPad, useSize, useViewportWide } from '../components/ui'
import type { Route } from '../App'

interface Q {
  s: QuizSession
  words: Map<number, Word>
  settings: Settings
  tool: 'pen' | 'eraser'
  accept: (t: string) => boolean
  setInk: (i: number, st: Stroke[]) => void
  setTyped: (i: number, v: string) => void
  clearCell: (i: number) => void
  reveal: (idxs: number[]) => void
  toggleRes: (i: number) => void
  setRes: (i: number, r: Res) => void
  toggleStar: (id: number) => void
  patch: (p: Partial<QuizSession>) => void
  finish: () => void
  say: (w: Word | undefined, rate?: number) => void
}

const verdictToRes = (v: 'correct' | 'partial' | 'wrong'): Res => (v === 'correct' ? 'o' : v === 'partial' ? 'p' : 'x')
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))

export default function Quiz({ go }: { go: (r: Route) => void }) {
  const settings = useSettings()
  const wide = useViewportWide()
  const [s, setS] = useState<QuizSession | null>(null)
  const [words, setWords] = useState<Map<number, Word>>(new Map())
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
      setS(cur)
    })()
  }, [go])

  // 자동 임시저장 (사파리 새로고침 대비)
  useEffect(() => {
    if (!s) return
    const t = setTimeout(() => db.kv.put({ key: 'activeQuiz', value: s }), 250)
    return () => clearTimeout(t)
  }, [s])
  useEffect(() => {
    const flush = () => sRef.current && db.kv.put({ key: 'activeQuiz', value: sRef.current })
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
      s, words, settings, tool, accept, patch,
      setInk: (i, st) => { lastCell.current = i; upd((p) => ({ ...p, ink: { ...p.ink, [i]: st } })) },
      setTyped: (i, v) => upd((p) => ({ ...p, typed: { ...p.typed, [i]: v } })),
      clearCell: (i) => upd((p) => ({ ...p, ink: { ...p.ink, [i]: [] }, typed: { ...p.typed, [i]: '' } })),
      reveal: (idxs) =>
        upd((p) => {
          const res = { ...p.res }
          const rev = { ...p.rev }
          for (const i of idxs) {
            if (rev[i]) continue
            rev[i] = true
            if (p.input === 'pen' && !(p.typed[i] ?? '').trim()) res[i] = res[i] ?? 'o'
            else {
              const { answer } = promptAnswer(p.items[i], words.get(p.items[i].wordId), p.mode)
              res[i] = verdictToRes(gradeTyping(answer, p.typed[i] ?? '').verdict)
            }
          }
          return { ...p, res, rev }
        }),
      toggleRes: (i) => upd((p) => ({ ...p, res: { ...p.res, [i]: p.res[i] === 'o' ? 'x' : p.res[i] === 'x' || p.res[i] === 'p' ? (p.res[i] === 'p' ? 'x' : 'o') : 'x' } })),
      setRes: (i, r) => upd((p) => ({ ...p, res: { ...p.res, [i]: r } })),
      toggleStar: async (id) => {
        const w = words.get(id)
        if (!w) return
        const starred = (w.starred ? 0 : 1) as 0 | 1
        await db.words.update(id, { starred })
        setWords((m) => new Map(m).set(id, { ...w, starred }))
      },
      finish: async () => {
        const cur = sRef.current
        if (!cur || finishing.current) return
        finishing.current = true
        const open = cur.items.filter((_, i) => !cur.rev[i]).length
        if (open && !confirm(`정답을 확인하지 않은 ${open}문제는 결과에서 제외됩니다. 결과를 볼까요?`)) {
          finishing.current = false
          return
        }
        if (!cur.applied) {
          await db.transaction('rw', db.words, async () => {
            for (let i = 0; i < cur.items.length; i++) {
              if (!cur.rev[i]) continue
              const w = await db.words.get(cur.items[i].wordId)
              if (!w) continue
              if (isWrong(cur, i)) await db.words.update(w.id!, { wrongCount: w.wrongCount + 1 })
              else await db.words.update(w.id!, { correctCount: w.correctCount + 1 })
            }
          })
        }
        await db.kv.put({ key: 'activeQuiz', value: { ...cur, finished: true, applied: true } })
        localStorage.removeItem('inQuiz')
        go({ n: 'result' })
      },
      say: (w, rate = 1) => w && speak(w.foreign, w.lang, settings.enVoice, rate),
    }
  }, [s, words, settings, tool, accept, patch, go])

  if (!s || !q) return <div className="p-6 text-sub">불러오는 중…</div>

  const doneCount = s.items.reduce((n, _, i) => n + (s.rev[i] ? 1 : 0), 0)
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
  const exit = () => {
    localStorage.removeItem('inQuiz')
    go({ n: 'home' })
  }

  return (
    <div className="fixed inset-0 flex flex-col bg-white safe-t safe-b noselect">
      <div className="shrink-0">
        <div className="flex items-center gap-2 px-3 h-12">
          <button className="w-9 h-9 text-xl" onClick={exit} title="나가기 (임시저장됨)">✕</button>
          <div className="font-medium truncate">{s.title}</div>
          <div className="ml-auto text-sm text-sub tabular-nums">{doneCount}/{s.items.length}</div>
        </div>
        <div className="h-px bg-line"><div className="h-px bg-ink transition-all" style={{ width: `${pct}%` }} /></div>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-line">
          <Seg small disabled={s.mode === 'tts'} value={s.direction} onChange={(v) => reflow(v, s.shuffle)}
            options={[{ v: 'f2k', label: '외→한' }, { v: 'k2f', label: '한→외' }, { v: 'cross', label: '교차' }]} />
          <Toggle small on={s.shuffle} onChange={(v) => reflow(s.direction, v)} label="순서 섞기" />
          <Seg small value={s.input} onChange={setInput} options={[{ v: 'pen', label: '필기' }, { v: 'type', label: '타이핑' }]} />
          {s.input === 'pen' && (
            <div className="ml-auto flex gap-2">
              <Seg small value={tool} onChange={setTool} options={[{ v: 'pen', label: '펜' }, { v: 'eraser', label: '지우개' }]} />
              <Btn small onClick={undo}>되돌리기</Btn>
            </div>
          )}
        </div>
      </div>
      {s.mode === 'sheet' ? <Sheet q={q} wide={wide} /> : <Focus q={q} />}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 공통: 답안 칸 (필기 캔버스 / 타이핑 입력 + 채점 오버레이)            */
/* ------------------------------------------------------------------ */
function AnswerArea({ idx, q, className = '', big, onEnter }: { idx: number; q: Q; className?: string; big?: boolean; onEnter?: () => void }) {
  const { s } = q
  const it = s.items[idx]
  const w = q.words.get(it.wordId)
  const { answer, foreignAnswer } = promptAnswer(it, w, s.mode)
  const revealed = !!s.rev[idx]
  const strokes = s.ink[idx] ?? []
  const typed = s.typed[idx] ?? ''
  const res = s.res[idx]
  const g = revealed && typed.trim() ? gradeTyping(answer, typed) : null
  const showCanvas = (s.input === 'pen' && !revealed) || (revealed && strokes.length > 0)
  const hasContent = strokes.length > 0 || typed !== ''

  return (
    <div className={`relative overflow-hidden bg-white ${className}`} onClick={revealed ? () => q.toggleRes(idx) : undefined}>
      {showCanvas && (
        <div className="absolute inset-0 transition-opacity" style={{ opacity: revealed ? 0.28 : 1 }}>
          <HandCanvas strokes={strokes} onChange={(st) => q.setInk(idx, st)} tool={q.tool} locked={revealed} accept={q.accept} />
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
          className={`absolute inset-0 w-full h-full bg-transparent outline-none px-3 pr-9 ${big ? 'text-2xl text-center' : 'text-base'}`}
        />
      )}
      {!revealed && hasContent && (
        <button className="absolute top-0.5 right-0.5 w-8 h-8 text-sm text-sub z-10 active:text-ink" title="칸 비우기" onClick={() => q.clearCell(idx)}>✕</button>
      )}
      {revealed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center px-2 text-center pointer-events-none">
          {typed.trim() && (
            <div className={`text-xs text-sub max-w-full truncate ${res === 'x' ? 'line-through' : ''}`}>{typed}</div>
          )}
          <div className={`font-semibold leading-tight ${big ? 'text-3xl' : 'text-[15px]'} ${res === 'x' ? 'text-ink' : ''}`}>
            {g && g.verdict === 'partial'
              ? g.parts.map((p, i) => (
                  <span key={i} className={p.ok ? '' : 'text-bad'}>{i ? ', ' : ''}{p.label}{p.ok ? '' : '(누락)'}</span>
                ))
              : answer}
          </div>
        </div>
      )}
      {revealed && res === 'x' && <span className="absolute top-0.5 right-1.5 text-bad text-xl font-bold leading-none pointer-events-none">✕</span>}
      {revealed && res === 'p' && <span className="absolute top-1 right-1.5 text-bad text-sm font-bold leading-none pointer-events-none">△</span>}
      {revealed && g && res !== 'o' && (
        <button
          className="absolute top-0.5 left-0.5 z-10 h-6 px-2 rounded-md border border-line bg-white text-[11px] active:bg-surface"
          onClick={(e) => { e.stopPropagation(); q.setRes(idx, 'o') }}
        >
          {big ? '정답으로 인정' : '정답 인정'}
        </button>
      )}
    </div>
  )
}

function IconBtn({ children, on, onClick, label }: { children: React.ReactNode; on?: boolean; onClick: () => void; label: string }) {
  return (
    <button aria-label={label} title={label} onClick={(e) => { e.stopPropagation(); onClick() }}
      className={`w-8 h-8 inline-flex items-center justify-center rounded-md text-base ${on ? 'text-ink' : 'text-neutral-300'} active:bg-surface`}>
      {children}
    </button>
  )
}

/* ------------------------------------------------------------------ */
/* 모드 1: 시험지                                                      */
/* ------------------------------------------------------------------ */
function Sheet({ q, wide }: { q: Q; wide: boolean }) {
  const { s } = q
  const [ref, size] = useSize<HTMLDivElement>()
  const N = s.items.length
  const per = wide ? 2 : 1 // 아이패드 4칸(단어|뜻|단어|뜻), 아이폰 2칸
  const HDR = 32
  const avail = Math.max(160, size.h - HDR)
  const rows = wide ? clamp(Math.floor(avail / 60), 10, 12) : clamp(Math.floor(avail / 64), 6, 8)
  const rowH = clamp(Math.floor(avail / rows), 40, wide ? 72 : 84)
  const perPage = rows * per
  const start = Math.floor(s.pos / perPage) * perPage
  const pages = Math.ceil(N / perPage)
  const page = start / perPage
  const idxs = Array.from({ length: Math.min(perPage, N - start) }, (_, k) => start + k)
  const allRev = idxs.every((i) => s.rev[i])
  const isLast = page >= pages - 1
  const goto = (p: number) => q.patch({ pos: clamp(p, 0, pages - 1) * perPage })

  const nextInput = (i: number) => {
    const el = document.querySelector<HTMLInputElement>(`[data-ti="${i + 1}"]`)
    el?.focus()
  }

  const cols = per * 2
  const cell = 'border-b border-r border-line'
  return (
    <>
      <div ref={ref} className="flex-1 min-h-0 px-3 pt-2">
        <div className="border-t border-l border-line" style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `${HDR}px repeat(${rows}, ${rowH}px)` }}>
          {/* 헤더 */}
          {Array.from({ length: cols }, (_, c) => (
            <div key={`h${c}`} className={`${cell} bg-surface text-xs text-sub flex items-center justify-center`} >
              {c % 2 === 0 ? '단어' : '뜻'}
            </div>
          ))}
          {Array.from({ length: rows }, (_, r) =>
            Array.from({ length: per }, (_, c) => {
              const i = start + r * per + c
              if (i >= N) return [<div key={`e${r}-${c}a`} className={`${cell} bg-surface/60`} />, <div key={`e${r}-${c}b`} className={`${cell} bg-surface/60`} />]
              const it = s.items[i]
              const w = q.words.get(it.wordId)
              const { prompt } = promptAnswer(it, w, s.mode)
              const revealed = !!s.rev[i]
              const promptCell = (
                <div key={`p${i}`} className={`${cell} relative bg-white flex items-center justify-center px-2 text-center ${it.dir === 'f2k' ? 'font-medium' : ''}`}>
                  <span className={`leading-tight line-clamp-3 ${prompt.length > 18 ? 'text-sm' : 'text-base'}`}>{prompt}</span>
                  <div className="absolute top-0 right-0 flex">
                    {revealed && <IconBtn label="발음" onClick={() => q.say(w)}>🔊</IconBtn>}
                    <IconBtn label="별표" on={!!w?.starred} onClick={() => w && q.toggleStar(w.id!)}>{w?.starred ? '★' : '☆'}</IconBtn>
                  </div>
                </div>
              )
              const ansCell = (
                <AnswerArea key={`a${i}`} idx={i} q={q} className={cell} onEnter={() => nextInput(i)} />
              )
              return it.dir === 'f2k' ? [promptCell, ansCell] : [ansCell, promptCell]
            }),
          )}
        </div>
      </div>
      <div className="shrink-0 flex items-center gap-2 px-3 py-2">
        <Btn small disabled={page === 0} onClick={() => goto(page - 1)}>‹ 이전</Btn>
        <div className="text-sm text-sub tabular-nums w-14 text-center">{page + 1} / {pages}</div>
        <Btn small disabled={isLast} onClick={() => goto(page + 1)}>다음 ›</Btn>
        <div className="ml-auto flex gap-2">
          {!allRev ? (
            <Btn primary onClick={() => q.reveal(idxs)}>정답 보기</Btn>
          ) : isLast ? (
            <Btn primary onClick={q.finish}>결과 보기</Btn>
          ) : (
            <Btn primary onClick={() => goto(page + 1)}>다음 페이지</Btn>
          )}
        </div>
      </div>
    </>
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

  const next = () => {
    if (last) return q.finish()
    q.patch({ pos: i + 1 })
    if (tts && s.ttsAuto) q.say(q.words.get(s.items[i + 1].wordId))
  }
  const enter = () => (revealed ? next() : q.reveal([i]))

  // 첫 진입 시 자동 재생 시도 (iOS 는 제스처가 필요해 무시될 수 있음)
  useEffect(() => {
    if (tts && s.ttsAuto && !s.rev[i]) q.say(w)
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
    <div className="flex-1 min-h-0 flex flex-col gap-3 p-4 max-w-3xl w-full mx-auto">
      {tts ? (
        <div className="shrink-0 flex flex-col items-center gap-3 py-2">
          <div className="flex gap-2">
            <button className="h-14 px-6 rounded-xl bg-ink text-white text-lg active:bg-neutral-700" onClick={() => q.say(w)}>🔊 발음 듣기</button>
            <button className="h-14 px-5 rounded-xl border border-line text-lg active:bg-surface" onClick={() => q.say(w, 0.7)}>0.7x 느리게</button>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Toggle small on={s.ttsAuto} onChange={(v) => { q.patch({ ttsAuto: v }); saveSettings({ ttsAuto: v }) }} label="발음 자동 재생" />
            {w?.lang === 'en' && (
              <Seg small value={q.settings.enVoice} onChange={(v) => saveSettings({ enVoice: v })} options={[{ v: 'en-GB', label: 'en-GB' }, { v: 'en-US', label: 'en-US' }]} />
            )}
          </div>
          {revealed && <div className="text-sub">{w?.korean}</div>}
        </div>
      ) : (
        <div className="shrink-0 text-center py-3">
          <div className="text-xs text-sub mb-1">{it.dir === 'f2k' ? '단어' : '뜻'}</div>
          <div className="text-4xl font-semibold leading-tight break-words">{prompt}</div>
        </div>
      )}

      <AnswerArea idx={i} q={q} big className="flex-1 min-h-[160px] rounded-xl border border-line" onEnter={enter} />

      <div className="shrink-0 flex flex-wrap items-center gap-2">
        <Btn disabled={i === 0} onClick={() => q.patch({ pos: i - 1 })}>‹</Btn>
        <button className={`w-11 h-11 rounded-lg border border-line text-xl ${w?.starred ? 'text-ink' : 'text-neutral-300'}`} onClick={() => w && q.toggleStar(w.id!)}>{w?.starred ? '★' : '☆'}</button>
        {!tts && <button className="w-11 h-11 rounded-lg border border-line text-lg" onClick={() => q.say(w)}>🔊</button>}
        <div className="ml-auto flex items-center gap-2">
          {!revealed ? (
            <Btn primary onClick={() => q.reveal([i])}>정답 보기</Btn>
          ) : (
            <>
              {s.typed[i]?.trim() ? (
                res !== 'o' && <Btn onClick={() => q.setRes(i, 'o')}>정답으로 인정</Btn>
              ) : (
                <Seg value={res === 'x' ? 'x' : 'o'} onChange={(v) => q.setRes(i, v)} options={[{ v: 'o', label: '정답' }, { v: 'x', label: '오답 ✕' }]} />
              )}
              <Btn primary onClick={next}>{last ? '결과 보기' : '다음 ›'}</Btn>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
