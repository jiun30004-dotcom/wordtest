import { choices } from '../lib/choices'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, RotateCcw, Volume2, X } from 'lucide-react'
import { db, useSettings } from '../db'
import { shuffleArr } from '../lib/quiz'
import { rate, undoRating } from '../lib/rating'
import { speak } from '../lib/tts'
import type { Back, ID, Word } from '../types'
import { Btn, Seg } from '../components/ui'
import { EmptyState, Mascot } from '../components/Mascot'
import type { Route } from '../App'

export type DrillKind = 'flash' | 'choice'
type Dir = 'f2k' | 'k2f'
const DIR_KEY = 'drillDir'

/**
 * 폰용 암기 모드 (쓰지 않고 누르기만 한다)
 * - flash: 카드를 눌러 뒤집고 "알아요 / 헷갈려요". 헷갈린 카드는 뒤에서 다시 나온다
 * - choice: 4지선다. 틀린 단어는 끝난 뒤 다시 풀 수 있다
 */
export default function Drill({ go, kind, ids, title, back, cram }: { go: (r: Route) => void; kind: DrillKind; ids: ID[]; title: string; back?: Back; cram?: boolean }) {
  const settings = useSettings()
  const [words, setWords] = useState<Map<ID, Word>>(new Map())
  const [pool, setPool] = useState<Word[]>([]) // 객관식 오답 보기 후보 (같은 언어 단어 전체)
  const [loaded, setLoaded] = useState(false)
  const [dir, setDirState] = useState<Dir>(() => (localStorage.getItem(DIR_KEY) === 'k2f' ? 'k2f' : 'f2k'))
  const [queue, setQueue] = useState<ID[]>(() => shuffleArr(ids))
  const [pos, setPos] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [known, setKnown] = useState<ID[]>([]) // 처음 시도에 맞힌 단어
  const [missed, setMissed] = useState<ID[]>([]) // 한 번이라도 틀리거나 헷갈린 단어
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    (async () => {
      const ws = (await db.words.bulkGet(ids)).filter(Boolean) as Word[]
      setWords(new Map(ws.map((w) => [w.id!, w])))
      if (kind === 'choice' && ws[0]) setPool(await db.words.where('lang').anyOf([...new Set(ws.map((x) => x.lang))]).toArray())
      setLoaded(true)
    })()
    return () => window.clearTimeout(timer.current)
  }, [ids, kind])

  const setDir = (d: Dir) => { localStorage.setItem(DIR_KEY, d); setDirState(d); setFlipped(false); setPicked(null) }
  const list = useMemo(() => (loaded ? queue.filter((x) => words.has(x)) : queue), [loaded, queue, words])
  const id = list[pos]
  const w = id ? words.get(id) : undefined
  const done = loaded && pos >= list.length
  const exit = () => go(back ?? { n: 'home' })
  const say = (x: Word | undefined) => x && speak(x.foreign, x.lang, settings.enVoice)

  const front = w ? (dir === 'f2k' ? w.foreign : w.korean) : ''
  const answer = w ? (dir === 'f2k' ? w.korean : w.foreign) : ''

  const options = useMemo(() => kind === 'choice' && w ? choices(w, pool, dir, shuffleArr) : [], [kind, w, pool, dir])
  const fallback = kind === 'choice' && options.length < 2
  const flash = kind === 'flash' || fallback

  // 카드가 바뀔 때 외국어가 앞면이면 발음 자동 재생
  useEffect(() => {
    if (w && dir === 'f2k' && settings.ttsAuto) say(w)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, dir])

  const advance = () => { setFlipped(false); setPicked(null); setPos((p) => p + 1) }

  const [undo, setUndo] = useState<(() => Promise<void>) | null>(null)
  const busy = useRef(false)
  const judge = async (ok: boolean, selected?: string) => {
    if (!w || !id || busy.current || picked !== null) return
    busy.current = true
    try {
      const rating = await rate(id, ok, kind === 'flash' && !cram && !missed.includes(id) && !known.includes(id), { prompt: front, answer, picked: selected })
      setUndo(flash ? () => async () => {
        if (busy.current) return
        busy.current = true
        try {
          await undoRating(rating)
          setQueue(queue); setPos(pos); setKnown(known); setMissed(missed)
          setDir(dir); setFlipped(true)
        } catch (e) { alert((e as Error).message) }
        finally { setUndo(null); busy.current = false }
      } : null)
      if (ok) {
        if (!missed.includes(id)) setKnown((k) => k.includes(id) ? k : [...k, id])
      } else {
        setMissed((m) => m.includes(id) ? m : [...m, id])
        if (flash) setQueue((q) => [...q, id])
      }
      if (flash) advance()
      else if (ok) timer.current = window.setTimeout(advance, 700)
    } catch {
      setPicked(null)
      alert('학습 결과를 저장하지 못했어요. 다시 시도해 주세요.')
    } finally { busy.current = false }
  }
  const choose = (opt: string) => {
    if (picked !== null || busy.current || !w) return
    setPicked(opt)
    void judge(opt === answer, opt)
  }

  const restart = (only?: ID[]) => {
    setUndo(null)
    const base = only ?? ids
    setQueue(shuffleArr(base)); setPos(0); setFlipped(false); setPicked(null); setKnown([]); setMissed([])
  }

  const total = loaded ? new Set(list).size : ids.length
  const pct = list.length ? Math.min(100, (pos / list.length) * 100) : 0

  if (!loaded) return <div className="p-6 text-sub">불러오는 중…</div>
  if (!list.length) return <div className="p-6 max-w-md mx-auto"><EmptyState>학습할 단어가 없습니다. <button className="underline" onClick={exit}>돌아가기</button></EmptyState></div>

  const header = (
    <div className="shrink-0 bg-white">
      <div className="flex items-center gap-2 px-4 py-2">
        <button
          className="h-10 pl-1.5 pr-3 -ml-2 shrink-0 whitespace-nowrap rounded-lg inline-flex items-center gap-0.5 text-sm text-sub hover:text-ink hover:bg-black/[0.05] transition-colors"
          onClick={exit}
          aria-label="나가기"
        >
          <ChevronLeft size={20} strokeWidth={1.5} />
          <span>나가기</span>
        </button>
        <div className="min-w-0 flex-1 font-semibold text-[17px] tracking-tight text-ink truncate">{title}</div>
        {undo && <button className="shrink-0 text-sm text-accent-ink h-11 px-1" onClick={undo}>평가 취소</button>}
        <div className="shrink-0 text-xs font-medium text-sub tabular-nums px-2 py-1 rounded-md bg-[#F1F3F5]">
          {Math.min(pos + 1, list.length)} / {list.length}
        </div>
      </div>
      <div className="h-[3px] bg-accent-soft"><div className="h-[3px] bg-accent-brand transition-all duration-300" style={{ width: `${done ? 100 : pct}%` }} /></div>
    </div>
  )

  if (done) {
    const missedWords = missed.map((m) => words.get(m)).filter(Boolean) as Word[]
    return (
      <div className="fixed inset-0 flex flex-col bg-[#F7F8FA] safe-t safe-b">
        {header}
        <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-5 max-w-xl w-full mx-auto">
          <div className="rounded-2xl border border-black/[0.06] bg-white shadow-sm p-6 pt-4 text-center">
            <Mascot pose={missed.length === 0 ? 'perfect' : missed.length > known.length ? 'confused' : 'streak'} size={140} className="mx-auto" />
            <div className="mt-1 text-2xl font-semibold tracking-tight text-ink">{missed.length === 0 ? '모두 알고 있어요!' : '한 바퀴 끝!'}</div>
            <div className="mt-2 text-sub tabular-nums">
              처음부터 안 단어 <b className="text-ink">{known.length}</b> / {total}
              {missed.length > 0 && <> · 헷갈린 단어 <b className="text-bad">{missed.length}</b></>}
            </div>
          </div>
          {missedWords.length > 0 && (
            <div className="mt-4 rounded-2xl border border-black/[0.06] bg-white shadow-sm divide-y divide-black/[0.05] overflow-hidden">
              {missedWords.map((m) => (
                <div key={m.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[19px] font-medium text-ink break-words">{m.foreign}</div>
                    <div className="text-[17px] text-zinc-500 break-words">{m.korean}</div>
                  </div>
                  <button className="w-10 h-10 shrink-0 rounded-lg inline-flex items-center justify-center text-sub hover:bg-black/[0.04]" aria-label="발음" onClick={() => say(m)}>
                    <Volume2 size={18} strokeWidth={1.5} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="shrink-0 bg-white border-t border-black/[0.06] px-4 py-3 flex gap-2 max-w-xl w-full mx-auto">
          <Btn className="flex-1" onClick={exit}>나가기</Btn>
          {missed.length > 0 && <Btn primary className="flex-1" onClick={() => restart(missed)}><RotateCcw size={16} strokeWidth={1.5} /><span>헷갈린 것만</span></Btn>}
          <Btn className={missed.length ? '' : 'flex-1'} onClick={() => restart()}>처음부터</Btn>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 flex flex-col bg-[#F7F8FA] safe-t safe-b noselect">
      {header}
      <div className="shrink-0 bg-white px-4 py-2.5 border-b border-black/[0.06]">
        <Seg small value={dir} onChange={(next) => { if (picked === null) setDir(next) }} options={[{ v: 'f2k', label: '외→한' }, { v: 'k2f', label: '한→외' }]} />
      </div>

      <div className="flex-1 min-h-0 flex flex-col gap-4 p-4 sm:p-5 max-w-xl w-full mx-auto">
        {fallback && <p className="text-center text-sm text-sub">같은 언어의 보기가 부족해 이 문제는 카드로 연습해요.</p>}
        {flash ? (
          <>
            <div
              role="button"
              tabIndex={0}
              onClick={() => setFlipped((f) => !f)}
              onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && setFlipped((f) => !f)}
              className="flex-1 min-h-[200px] relative rounded-3xl border border-black/[0.06] bg-white shadow-sm px-6 py-8 flex flex-col items-center justify-center text-center cursor-pointer active:scale-[0.995] transition-transform"
            >
              {dir !== 'f2k' && <div className="text-xs font-medium text-sub mb-3">뜻</div>}
              <div className={`${dir === 'f2k' ? 'text-[37px]' : 'text-4xl'} font-semibold tracking-tight text-ink leading-tight break-words max-w-full`}>{front}</div>
              {flipped ? (
                <>
                  <div className="w-12 h-px bg-black/[0.1] my-5" />
                  <div className={`${dir === 'f2k' ? 'text-3xl' : 'text-[31px]'} font-medium text-accent-ink leading-snug break-words max-w-full`}>{answer}</div>
                  {w?.example && (
                    <div className="mt-4 leading-snug">
                      <div className="text-lg text-zinc-700">{w.example}</div>
                      {w.exampleKo && <div className="text-base text-zinc-400 mt-0.5">{w.exampleKo}</div>}
                    </div>
                  )}
                </>
              ) : (
                <div className="mt-6 text-sm text-zinc-400">탭해서 {dir === 'f2k' ? '뜻' : '단어'} 보기</div>
              )}
              <button
                className="absolute top-3 right-3 w-11 h-11 rounded-xl border border-black/[0.06] bg-white shadow-sm inline-flex items-center justify-center text-sub hover:text-ink active:bg-zinc-100"
                onClick={(e) => { e.stopPropagation(); say(w) }}
                aria-label="발음 듣기"
              >
                <Volume2 size={20} strokeWidth={1.5} />
              </button>
            </div>
            <div className="shrink-0 grid grid-cols-2 gap-3">
              <Btn className="h-14 text-[18px]" disabled={!flipped} onClick={() => judge(false)}><X size={20} strokeWidth={1.75} className="text-bad" /><span>헷갈려요</span></Btn>
              <Btn primary className="h-14 text-[18px]" disabled={!flipped} onClick={() => judge(true)}><Check size={20} strokeWidth={1.75} /><span>알아요</span></Btn>
            </div>
          </>
        ) : (
          <>
            <div className="shrink-0 relative rounded-3xl border border-black/[0.06] bg-white shadow-sm px-6 py-8 text-center">
              <div className="text-xs font-medium text-sub mb-2">{dir === 'f2k' ? '이 단어의 뜻은?' : '이 뜻의 단어는?'}</div>
              <div className="text-4xl font-semibold tracking-tight text-ink leading-tight break-words">{front}</div>
              {dir === 'f2k' && (
                <button
                  className="absolute top-3 right-3 w-11 h-11 rounded-xl border border-black/[0.06] bg-white shadow-sm inline-flex items-center justify-center text-sub hover:text-ink active:bg-zinc-100"
                  onClick={() => say(w)}
                  aria-label="발음 듣기"
                >
                  <Volume2 size={20} strokeWidth={1.5} />
                </button>
              )}
            </div>
            <div className="flex-1 min-h-0 overflow-auto flex flex-col gap-2.5">
              {options.map((o) => {
                const isAns = o === answer
                const state = picked === null ? 'idle' : isAns ? 'right' : o === picked ? 'wrong' : 'dim'
                return (
                  <button
                    key={o}
                    disabled={picked !== null}
                    onClick={() => choose(o)}
                    className={`w-full min-h-[60px] px-5 py-3 rounded-2xl border text-left text-[19px] font-medium leading-snug break-words transition-colors ${
                      state === 'right' ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : state === 'wrong' ? 'bg-red-50 border-red-300 text-bad'
                      : state === 'dim' ? 'bg-white border-black/[0.06] text-zinc-400'
                      : 'bg-white border-black/[0.06] text-ink shadow-sm active:bg-zinc-100'
                    }`}
                  >
                    {o}
                  </button>
                )
              })}
            </div>
            {picked !== null && picked !== answer && (
              <Btn primary className="shrink-0 h-14 text-[18px] w-full" onClick={advance}>다음</Btn>
            )}
          </>
        )}
      </div>
    </div>
  )
}

