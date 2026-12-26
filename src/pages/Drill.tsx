import { LoadingState } from '../components/Feedback'
import DrillSession from '../components/DrillSession'
import { choices } from '../lib/choices'
import { useEffect, useMemo, useRef, useState } from 'react'
import { db, useSettings } from '../db'
import { shuffleArr } from '../lib/quiz'
import { rate, undoRating } from '../lib/rating'
import { speak } from '../lib/tts'
import type { Back, ID, Word } from '../types'
import type { Route } from '../App'

export type DrillKind = 'flash' | 'choice'
type Dir = 'f2k' | 'k2f'
const DIR_KEY = 'drillDir'

/**
 * 폰용 암기 모드 (쓰지 않고 누르기만 한다)
 * - flash: 카드를 눌러 뒤집고 "알아요 / 헷갈려요". 헷갈린 카드는 뒤에서 다시 나온다
 * - choice: 4지선다. 틀린 단어는 내일 복습에 들어가고, 끝난 뒤 다시 풀 수 있다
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

  const encourage = !flash && pos > 0 && missed.includes(list[pos - 1])
  const celebrate = !flash && picked === answer && pos >= 4 &&
    list.slice(pos - 4, pos).every(id => known.includes(id)) &&
    (pos === 4 || !known.includes(list[pos - 5]))

  if (!loaded) return <LoadingState />
  return (
    <DrillSession
      title={title} word={w} front={front} answer={answer}
      dir={dir} setDir={setDir} flipped={flipped} flip={() => setFlipped(f => !f)}
      judge={judge} undo={undo} say={say} exit={exit} fallback={fallback}
      pos={pos} length={list.length} known={known.length} total={total}
      missed={done ? missed.map(m => words.get(m)).filter((m): m is Word => !!m) : []}
      restart={restart}
      choice={kind === 'choice' ? { options, picked, choose, advance, celebrate, encourage } : undefined}
    />
  )
}
