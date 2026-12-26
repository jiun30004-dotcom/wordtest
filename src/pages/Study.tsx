import VokuMotion from '../components/VokuMotion'
import { LoadingState } from '../components/Feedback'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Eraser, Eye, Shuffle, Pen, Star, Trash2, Undo2, Volume2 } from 'lucide-react'
import { db, saveSettings, useSettings } from '../db'
import { shuffleArr } from '../lib/quiz'
import { writing } from '../lib/records'
import { speak } from '../lib/tts'
import type { Back, ID, Stroke, Word } from '../types'
import HandCanvas, { PEN_SIZES } from '../components/HandCanvas'
import { Seg, isIPad } from '../components/ui'
import type { Route } from '../App'

type How = 'see' | 'recall'
const HOW_KEY = 'studyHow'

/**
 * 학습 모드: 플래시카드를 보면서 직접 손으로 써 본다. 채점 없이 단어별 첫 필기만 집계.
 * - 보고 쓰기: 단어와 뜻을 보면서 따라 쓴다
 * - 외워서 쓰기: 뜻만 보고 먼저 쓴 뒤 "정답 보기"로 확인한다
 */
export default function Study({ go, ids, title, back }: { go: (r: Route) => void; ids: ID[]; title: string; back?: Back }) {
  const settings = useSettings()
  const [words, setWords] = useState<Map<ID, Word>>(new Map())
  const [loaded, setLoaded] = useState(false)
  const [order, setOrder] = useState<ID[]>(ids)
  const [shuffle, setShuffle] = useState(false)
  const [pos, setPos] = useState(0)
  const [how, setHowState] = useState<How>(() => (localStorage.getItem(HOW_KEY) === 'recall' ? 'recall' : 'see'))
  const [shown, setShown] = useState<Record<ID, boolean>>({})
  const [ink, setInk] = useState<Record<ID, Stroke[]>>({})
  const erased = useRef(new Map<ID, { before: Stroke[]; remaining: number }[]>())
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen')
  const [done, setDone] = useState(false)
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


  // 방향키 / 하드웨어 키보드
  useEffect(() => {
    if (done) return
    const f = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goTo(i - 1)
      else if (e.key === 'ArrowRight') goTo(i + 1)
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [goTo, i, done])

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
  // 펜 획은 마지막 획만 빼고, 지우기 직전의 획 목록은 카드별로 보관한다.
  const updateInk = (next: Stroke[]) => {
    if (next.length < strokes.length) {
      const history = erased.current.get(id) ?? []
      history.push({ before: strokes, remaining: next.length })
      erased.current.set(id, history.slice(-20))
    }
    setInk(m => ({ ...m, [id]: next }))
  }
  const undo = () => {
    const history = erased.current.get(id)
    const previous = history?.at(-1)?.remaining === strokes.length
      ? history.pop()!.before : strokes.slice(0, -1)
    setInk(m => ({ ...m, [id]: previous }))
  }

  const pct = N ? ((i + 1) / N) * 100 : 0

  if (!loaded) return <LoadingState />
  if (!w || done) return (
    <main className="voku study-screen safe-b grid place-items-center">
      <section className="text-center w-full max-w-sm p-6">
        {done ? <VokuMotion motion="jump" className="w-36 mx-auto" />
          : <img src="./voku/thinking.png" alt="" className="w-36 mx-auto" />}
        <h1 className="text-2xl font-bold mt-4">{done ? '학습 완료' : '학습할 단어가 없어요'}</h1>
        {done && <>
          <p className="text-sub mt-2 break-words">{title}</p>
          <p className="my-5">전체 {N}개 중 <strong className="text-accent">{counted.current.size}개</strong>를 직접 썼어요.</p>
        </>}
        <button className="action primary w-full mt-4" onClick={exit}>돌아가기</button>
        {done && <button className="action w-full mt-2" onClick={() => setDone(false)}>마지막 카드 보기</button>}
      </section>
    </main>
  )

  return (
    <main className="voku study-screen safe-b noselect">
      <div className="study-layout">
        <header>
          <div className="flex items-center gap-2">
            <button className="flex items-center text-sub text-sm shrink-0 h-11" onClick={exit}><ChevronLeft size={18} />나가기</button>
            <img src="./voku/mode_writing.png" alt="" className="w-7" />
            <h1 className="truncate font-bold">{title}</h1>
            <span className="ml-auto shrink-0 text-accent font-bold text-sm tabular-nums">{i + 1} / {N}</span>
          </div>
          <div className="h-1 rounded-full bg-accent-soft overflow-hidden">
            <div className="h-full bg-accent-brand transition-all" style={{width: `${pct}%`}} />
          </div>
        </header>
        <div className="flex items-center gap-2">
          <Seg className="segments" value={how} onChange={setHow} options={[{v:'see', label:'보고 쓰기'}, {v:'recall', label:'외워서 쓰기'}]} />
          <button className="study-icon shrink-0 gap-1 px-2 text-sm whitespace-nowrap" aria-pressed={shuffle} onClick={() => reorder(!shuffle)}>
            <Shuffle size={16} />순서 섞기
          </button>
        </div>
        <section className="study-card" key={id}>
          <div className="study-text my-auto">
            <h2 lang={revealed ? w.lang : 'ko'}>{revealed ? w.foreign : w.korean}</h2>
            {revealed && <>
              <p className="text-xl sm:text-2xl text-sub mt-1">{w.korean}</p>
              {w.example && <div className="mt-3 text-[15px]">
                <p lang={w.lang}>{w.example}</p>
                {w.exampleKo && <p className="text-sub text-sm">{w.exampleKo}</p>}
              </div>}
            </>}
          </div>
          <div className="flex shrink-0 justify-center gap-2 mt-2">
            {revealed ? <button className="study-icon gap-1 text-accent text-sm px-3" onClick={() => say()}><Volume2 size={18} />발음 듣기</button>
              : <button className="action primary" onClick={() => setShown(m => ({ ...m, [id]: true }))}><Eye size={17} />정답 보기</button>}
            <button className="study-icon" aria-label="별표" aria-pressed={!!w.starred} onClick={toggleStar}>
              <Star size={21} className={w.starred ? 'favorite-star' : 'text-sub'} />
            </button>
          </div>
        </section>
        <section className="study-paper">
          <div role="group" aria-label="필기 도구" className="study-tools">
            {(['pen','eraser'] as const).map(t => (
              <button key={t} aria-label={t === 'pen' ? '펜' : '지우개'} aria-pressed={tool === t} onClick={() => setTool(t)}>
                {t === 'pen' ? <Pen size={18} /> : <Eraser size={18} />}
              </button>
            ))}
            {(['s','m','l'] as const).map(v => (
              <button key={v} aria-label={{s:'가늘게', m:'보통', l:'굵게'}[v]} aria-pressed={settings.penSize === v}
                onClick={() => saveSettings({penSize:v})}>
                <span className="rounded-full bg-current" style={{width:PEN_SIZES[v]*2+2, height:PEN_SIZES[v]*2+2}} />
              </button>
            ))}
            <button aria-label="되돌리기" disabled={!strokes.length && !erased.current.get(id)?.length} onClick={undo}><Undo2 size={18} /></button>
            <button aria-label="이 카드 지우기" disabled={!strokes.length} onClick={() => updateInk([])}><Trash2 size={18} /></button>
          </div>
          <div className="flex-1 min-h-0">
            <HandCanvas key={id} strokes={strokes} tool={tool} size={PEN_SIZES[settings.penSize] * 1.5} accept={accept}
              onChange={st => {
                updateInk(st)
                if (st.some(x => x.t === 'p') && !counted.current.has(id)) {
                  counted.current.add(id)
                  void writing(w).catch(() => { counted.current.delete(id); alert('필기 학습 기록을 저장하지 못했어요.') })
                }
              }} />
          </div>
        </section>
        <footer className="grid grid-cols-2 gap-2">
          <button className="action" disabled={!i} onClick={() => goTo(i - 1)}><ChevronLeft size={18} />이전</button>
          <button className="action primary" onClick={() => last ? setDone(true) : goTo(i + 1)}>
            {last ? '학습 끝내기' : <>다음<ChevronRight size={18} /></>}
          </button>
        </footer>
      </div>
    </main>
  )
}
