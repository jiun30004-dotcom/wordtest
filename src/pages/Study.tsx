import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Eraser, Eye, LogOut, Pen, Star, Trash2, Undo2, Volume2, X } from 'lucide-react'
import { db, saveSettings, useSettings } from '../db'
import { shuffleArr } from '../lib/quiz'
import { addActivity, recordStudy } from '../lib/progress'
import { speak } from '../lib/tts'
import type { ID, Stroke, Word } from '../types'
import HandCanvas, { PEN_SIZES } from '../components/HandCanvas'
import { Btn, Seg, Toggle, isIPad } from '../components/ui'
import type { Route } from '../App'

type How = 'see' | 'recall'
const HOW_KEY = 'studyHow'

/**
 * 학습 모드: 플래시카드를 보면서 직접 손으로 써 본다. 채점·기록 없음.
 * - 보고 쓰기: 단어와 뜻을 보면서 따라 쓴다
 * - 외워서 쓰기: 뜻만 보고 먼저 쓴 뒤 "정답 보기"로 확인한다
 */
export default function Study({ go, ids, title, back }: { go: (r: Route) => void; ids: ID[]; title: string; back?: { n: 'folder' | 'set'; id: ID } }) {
  const settings = useSettings()
  const [words, setWords] = useState<Map<ID, Word>>(new Map())
  const [loaded, setLoaded] = useState(false)
  const [order, setOrder] = useState<ID[]>(ids)
  const [shuffle, setShuffle] = useState(false)
  const [pos, setPos] = useState(0)
  const [how, setHowState] = useState<How>(() => (localStorage.getItem(HOW_KEY) === 'recall' ? 'recall' : 'see'))
  const [shown, setShown] = useState<Record<ID, boolean>>({})
  const [ink, setInk] = useState<Record<ID, Stroke[]>>({})
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen')
  const counted = useRef(new Set<ID>()) // 오늘의 목표에 이미 더한 카드

  useEffect(() => {
    db.words.bulkGet(ids).then((ws) => { setWords(new Map(ws.filter(Boolean).map((w) => [w!.id!, w!]))); setLoaded(true) })
  }, [ids])

  const setHow = (h: How) => { localStorage.setItem(HOW_KEY, h); setHowState(h) }
  const finger = settings.fingerWrite === 'on' || (settings.fingerWrite === 'auto' && !isIPad())
  const accept = useCallback((t: string) => t === 'pen' || t === 'mouse' || (t === 'touch' && finger), [finger])

  // 다른 기기에서 지워졌거나 없는 단어는 건너뛴다 (그대로 두면 "불러오는 중"에서 멈춤)
  const list = useMemo(() => (loaded ? order.filter((x) => words.has(x)) : order), [loaded, order, words])
  const N = list.length
  const i = Math.min(pos, Math.max(0, N - 1))
  const id = list[i]
  const w = id ? words.get(id) : undefined
  const strokes = (id && ink[id]) || []
  const revealed = how === 'see' || !!(id && shown[id])
  const last = i >= N - 1
  const say = useCallback((rate = 1) => w && speak(w.foreign, w.lang, settings.enVoice, rate), [w, settings.enVoice])

  const goTo = useCallback((p: number) => setPos(Math.max(0, Math.min(N - 1, p))), [N])
  const exit = () => go(back ?? { n: 'home' })
  const next = () => (last ? exit() : goTo(i + 1))

  // 방향키 / 하드웨어 키보드
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goTo(i - 1)
      else if (e.key === 'ArrowRight') goTo(i + 1)
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [goTo, i])

  // 카드가 바뀔 때 발음 자동 재생 (보고 쓰기일 때만. iOS 는 제스처가 없으면 무시될 수 있음)
  useEffect(() => {
    if (w && how === 'see' && settings.ttsAuto) say()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, how, !!w])

  const reorder = (sh: boolean) => {
    setShuffle(sh)
    setOrder(sh ? shuffleArr(ids) : ids)
    setPos(0)
  }
  const toggleStar = async () => {
    if (!w) return
    const starred = (w.starred ? 0 : 1) as 0 | 1
    await db.words.update(w.id!, { starred })
    setWords((m) => new Map(m).set(w.id!, { ...w, starred }))
  }
  const undo = () => id && strokes.length && setInk((m) => ({ ...m, [id]: strokes.slice(0, -1) }))
  const clear = () => id && setInk((m) => ({ ...m, [id]: [] }))

  const pct = N ? ((i + 1) / N) * 100 : 0
  const lines = useMemo(() => ({ backgroundImage: 'linear-gradient(to bottom, transparent calc(68% - 1px), rgba(84,104,232,0.28) calc(68% - 1px), rgba(84,104,232,0.28) 68%, transparent 68%)' }), [])

  if (!loaded) return <div className="p-6 text-sub">불러오는 중…</div>
  if (!N) return <div className="p-6 text-sub">학습할 단어가 없습니다. <button className="underline" onClick={exit}>돌아가기</button></div>
  if (!w) return <div className="p-6 text-sub">불러오는 중…</div>

  return (
    <div className="fixed inset-0 flex flex-col bg-[#F7F8FA] safe-t safe-b noselect">
      <div className="shrink-0 bg-white">
        <div className="flex items-center gap-2 px-4 py-2">
          <button
            className="h-10 pl-1.5 pr-3 -ml-2 rounded-lg inline-flex items-center gap-0.5 text-sm text-sub hover:text-ink hover:bg-black/[0.05] transition-colors"
            onClick={exit}
            aria-label="나가기"
          >
            <ChevronLeft size={20} strokeWidth={1.5} />
            <span>나가기</span>
          </button>
          <div className="min-w-0 font-semibold text-[17px] tracking-tight text-ink truncate">{title}</div>
          <div className="ml-auto shrink-0 text-xs font-medium text-sub tabular-nums px-2 py-1 rounded-md bg-[#F1F3F5]">{i + 1} / {N}</div>
        </div>
        <div className="h-[3px] bg-accent-soft"><div className="h-[3px] bg-accent-brand transition-all duration-300" style={{ width: `${pct}%` }} /></div>
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-black/[0.06] overflow-x-auto no-scrollbar">
          <Seg small value={how} onChange={setHow} options={[{ v: 'see', label: '보고 쓰기' }, { v: 'recall', label: '외워서 쓰기' }]} />
          <Toggle small on={shuffle} onChange={reorder} label="순서 섞기" shortLabel="섞기" />
          <div className="ml-auto pl-2 flex items-center gap-1.5 shrink-0">
            <Seg
              small value={tool} onChange={setTool}
              options={[
                { v: 'pen', label: <span className="inline-flex items-center gap-1"><Pen size={12} strokeWidth={1.5} /><span className="hidden sm:inline">펜</span></span> },
                { v: 'eraser', label: <span className="inline-flex items-center gap-1"><Eraser size={12} strokeWidth={1.5} /><span className="hidden sm:inline">지우개</span></span> },
              ]}
            />
            <Seg
              small value={settings.penSize} onChange={(v) => saveSettings({ penSize: v })}
              options={(['s', 'm', 'l'] as const).map((v) => ({
                v,
                label: <span aria-label={{ s: '가늘게', m: '보통', l: '굵게' }[v]} className="inline-flex w-4 justify-center"><span className="rounded-full bg-current" style={{ width: PEN_SIZES[v] + 2, height: PEN_SIZES[v] + 2 }} /></span>,
              }))}
            />
            <Btn small ghost onClick={undo} title="되돌리기"><Undo2 size={14} strokeWidth={1.5} /></Btn>
            <Btn small ghost onClick={clear} title="이 카드 지우기"><Trash2 size={14} strokeWidth={1.5} /></Btn>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col gap-3 p-4 sm:p-5 max-w-4xl w-full mx-auto">
        {/* 플래시카드 */}
        <div className="relative shrink-0 rounded-2xl border border-black/[0.06] bg-white shadow-sm px-5 py-5 text-center">
          {(how === 'see' || revealed) && (
            <button
              className="absolute top-3 right-3 w-11 h-11 rounded-xl border border-black/[0.06] bg-white shadow-sm inline-flex items-center justify-center text-sub hover:text-ink hover:bg-zinc-50 active:bg-zinc-100 transition-colors"
              onClick={() => say()}
              aria-label="발음 듣기"
            >
              <Volume2 size={20} strokeWidth={1.5} />
            </button>
          )}
          {how === 'see' || revealed ? (
            <>
              <div className="text-4xl sm:text-5xl font-semibold tracking-tight text-ink leading-tight break-words">{w.foreign}</div>
              <div className="text-xl text-sub mt-1.5">{w.korean}</div>
              {w.example && (
                <div className="mt-3 leading-snug">
                  <div className="text-lg text-zinc-700">{w.example}</div>
                  {w.exampleKo && <div className="text-base text-zinc-400 mt-0.5">{w.exampleKo}</div>}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="text-xs font-medium text-sub mb-1.5">뜻</div>
              <div className="text-4xl sm:text-5xl font-semibold tracking-tight text-ink leading-tight break-words">{w.korean}</div>
              <div className="mt-3">
                <Btn small onClick={() => id && setShown((m) => ({ ...m, [id]: true }))}><Eye size={15} strokeWidth={1.5} /><span>정답 보기</span></Btn>
              </div>
            </>
          )}
        </div>

        {/* 쓰기 영역 */}
        <div className="flex-1 min-h-[140px] rounded-2xl border border-black/[0.06] bg-white shadow-sm overflow-hidden relative" style={lines}>
          {!strokes.length && <div className="absolute inset-0 flex items-center justify-center text-zinc-300 text-lg pointer-events-none">여기에 써 보세요</div>}
          <HandCanvas
            key={id}
            strokes={strokes}
            onChange={(st) => {
              if (!id) return
              setInk((m) => ({ ...m, [id]: st }))
              if (st.some((x) => x.t === 'p') && !counted.current.has(id)) { counted.current.add(id); addActivity(1); recordStudy(id) }
            }}
            tool={tool}
            size={PEN_SIZES[settings.penSize] * 1.5}
            accept={accept}
          />
        </div>

        <div className="shrink-0 flex items-center gap-2">
          <Btn onClick={exit}><LogOut size={16} strokeWidth={1.5} /><span>나가기</span></Btn>
          <Btn disabled={i === 0} onClick={() => goTo(i - 1)}><ChevronLeft size={18} strokeWidth={1.5} /></Btn>
          <button
            className="w-11 h-11 rounded-xl border border-black/[0.06] bg-white shadow-sm inline-flex items-center justify-center hover:bg-zinc-50 transition-colors"
            onClick={toggleStar}
            aria-label="별표"
          >
            <Star size={18} strokeWidth={1.5} className={w.starred ? 'text-amber-500 fill-amber-500' : 'text-zinc-300'} />
          </button>
          <div className="ml-auto">
            <Btn primary onClick={next}>
              {last ? '학습 끝내기' : <><span>다음</span><ChevronRight size={16} strokeWidth={1.5} /></>}
            </Btn>
          </div>
        </div>
      </div>
    </div>
  )
}
