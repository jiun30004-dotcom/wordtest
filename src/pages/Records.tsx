import { LoadingState, EmptyState } from '../components/Feedback'
import { useEffect, useState } from 'react'
import { useSync } from '../lib/sync'
import { withCloudExams } from '../lib/examSync'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Route } from '../App'
import { Header } from '../components/ui'
import { FolderIcon } from '../components/Voku'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'

import { db, useSettings } from '../db'
import { dayKey, useActivity, useSrs, useStudyLog } from '../lib/progress'
import { forecast, isExam, offset, viewRecords, retryIds, score, type Entry } from '../lib/records'
import { loadSession, startQuiz } from '../lib/quiz'
import type { Word } from '../types'

const illustrations = { exams:"completed", errors:"mistake", word:"studying", stats:"success" }
const labels = { sheet:'시험지', focus:'집중 쓰기', tts:'받아쓰기', writing:'필기', choice:'객관식', flash:'카드' }
const titles = { exams:'시험 기록', errors:'오답노트', stats:'학습 통계', word:'단어별 학습 이력' }
const card = 'record-card space-y-3'
const pill = (active: boolean) => 'rounded-xl px-2 min-h-10 text-sm font-semibold ' + (active ? 'bg-accent-brand text-white' : 'bg-accent-soft text-accent-brand')
const when = (at: number) => new Date(at).toLocaleString('ko-KR', { dateStyle:'short', timeStyle:'short' })
const rowsOf = (entries: Entry[]) => entries.flatMap(e => e.items.map((item,index) => ({ e, item, index })))
type Rows = ReturnType<typeof rowsOf>

function Answers({ rows, live, selected, toggle, link, numbered }: {
  numbered?: boolean; link?: (entry:Entry,id:string)=>void; rows: Rows; live: Map<string,Word>; selected?: string[]; toggle?: (id:string) => void
}) {
  const [limit, setLimit] = useState(30)
  if (!rows.length) return <EmptyState>{toggle ? '이 조건에 맞는 오답이 없어요.' : '표시할 상세 기록이 없어요.'}</EmptyState>
  return <div className="divide-y divide-[#E9E6F0]">
    {rows.slice(0,limit).map(({e,item:i,index}) => {
      const Row = toggle ? 'label' : 'div'
      return <Row key={e.id+':'+index} className={'flex gap-3 py-4 '+(toggle?'cursor-pointer':'')}>
      {toggle && <input aria-label={i.prompt} className="mt-1 shrink-0 w-5 h-5 accent-[#7451CB]" type="checkbox" disabled={!live.has(i.id)} checked={selected?.includes(i.id)} onChange={() => toggle(i.id)} />}
      <span className="min-w-0 flex-1">
        <span className="block mb-2 text-xs text-sub">{numbered ? (index+1)+"번" : [when(e.at),labels[e.mode],e.title].filter(Boolean).join(" · ")} {!live.has(i.id) && '· 삭제됨'}</span>
        {link && live.has(i.id) && isExam(e) ? <button title={numbered ? "단어별 학습 이력" : "시험 기록"} className="text-accent-brand font-bold underline underline-offset-4" onClick={()=>link(e,i.id)}>{i.prompt}</button> : <strong>{i.prompt}</strong>}
        {i.ok !== undefined && <span className={i.ok ? 'text-accent-brand text-xs font-bold' : 'text-bad text-xs font-bold'}> · {i.partial && '부분 정답 → '}{i.ok ? '정답' : '오답'}</span>}
        <span className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 bg-surface p-3 rounded-xl mt-2 text-sm">
          {i.given && <><span className="text-sub">내 답</span><span className={i.ok===false?'text-bad':''}>{i.given}</span></>}
          <span className="text-sub">정답</span><strong>{i.answer || '기록 없음'}</strong>
        </span>
      </span>
    </Row>})}
    {rows.length > limit && <button className={pill(false)} onClick={() => setLimit(limit+30)}>더 보기</button>}
  </div>
}

function Exam({ e, live, go, expanded }: { expanded:boolean; e: Entry; live: Map<string,Word>; go: (r:Route)=>void }) {
  const {pct,correct,wrong} = score(e.items)
  const ids = retryIds(e.items,live)
  const seconds = Math.floor(e.elapsed/1000)
  async function retry() {
    const active = await loadSession()
    if (active && !active.finished && !confirm('진행 중인 시험을 종료하고 오답 재시험을 시작할까요?')) return
    await startQuiz({ wordIds:ids, title:e.title.split(' · ')[0]+' · 오답', mode:e.mode as 'sheet'|'focus'|'tts', back:{n:'tests'} })
    go({n:'quiz'})
  }
  const [open,setOpen] = useState(expanded)
  return <section className={card}>
    <button className="w-full text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span className="flex items-center gap-2 text-xs text-sub">
        <span className="bg-accent-soft text-accent-brand font-bold px-2 py-1 rounded-lg">{labels[e.mode]}</span>
        {when(e.at)}
        <ChevronDown size={18} className={'ml-auto shrink-0 '+(open?'rotate-180':'')}/>
      </span>
      <span className="flex items-center gap-3 mt-3">
        <strong className="min-w-0 flex-1 text-lg">{e.title}</strong>
        <strong className="text-accent-brand text-2xl">{pct}</strong>
      </span>
      <span className="flex flex-wrap gap-x-3 gap-y-1 text-sm mt-1">
        정답 {correct} · 오답 {wrong}
        <span className="text-xs text-sub self-center">경과 {Math.floor(seconds/60)}분 {seconds%60}초 (중단 포함)</span>
      </span>
    </button>
    {open && <>
      {!!ids.length && <button className="action primary w-full" onClick={retry}>오답 {ids.length}개 재시험</button>}
      <h3 className="font-bold pt-2">문항별 답안</h3>
      <Answers numbered rows={rowsOf([e])} live={live} link={(_,id)=>live.has(id) && go({n:'records',view:'word',id})}/>
    </>}
  </section>
}

function Notebook({rows,live,go,filter,setFilter}:{filter:string;setFilter?:(value:string)=>void;rows:Rows;live:Map<string,Word>;go:(r:Route)=>void}) {
  const [selected,setSelected] = useState<string[]>([])
  const errors = rows.filter(r => r.item.ok === false)
  const counts = new Map<string,number>()
  for (const {item} of errors) counts.set(item.id,(counts.get(item.id) ?? 0)+1)
  const today = dayKey()
  const start = offset(today,-6)
  const visible = !setFilter ? errors : errors.filter(({e,item}) => filter === '전체' || (filter === '오늘' && e.day === today) ||
    (filter === '최근 7일' && e.day >= start && e.day <= today) || (filter === '반복 오답' && counts.get(item.id)! >= 2))
  const ids = retryIds(visible.map(r => r.item),live)
  const picked = ids.filter(id => selected.includes(id))
  return <section className={card}>
    {setFilter && <div className="grid grid-cols-[1fr_1.4fr_1fr_1.5fr] gap-1">{['오늘','최근 7일','전체','반복 오답'].map(f =>
      <button key={f} aria-pressed={filter===f} className={pill(filter===f)+" !px-0 !text-[13px]"} onClick={() => {setFilter(f);setSelected([])}}>{f}</button>)}</div>}
    <p className="text-xs text-sub">오답 {visible.length}회 · 복습 가능 {ids.length}단어 {filter==='반복 오답' && '· 2회 이상'}</p>
    {!!ids.length && <div className="flex gap-2 sticky record-selection bg-white py-2 z-10">
      <button className={pill(false)} onClick={() => setSelected(picked.length===ids.length ? [] : ids)}>{picked.length===ids.length ? '전체 해제' : '전체 선택'}</button>
      <button disabled={!picked.length} className="action primary flex-1 disabled:opacity-40" onClick={() => go({n:'drill',kind:'choice',ids:picked,title:'오답노트',back:{n:'tests'}})}>선택 복습 {picked.length}개</button>
    </div>}
    <Answers key={filter} rows={visible} live={live} selected={selected} toggle={id => setSelected(selected.includes(id) ? selected.filter(x => x!==id) : [...selected,id])}/>
  </section>
}

function Stats({entries,rows,live,go,date,setDate,today}:{go:(r:Route)=>void;date:string;setDate:(d:string)=>void;today:string;entries:Entry[];rows:Rows;live:Map<string,Word>}) {
  const {days,streak} = useActivity()
  const log = useStudyLog()
  const srs = useSrs()
  const settings = useSettings()
  const folders = useLiveQuery(() => db.folders.toArray(),[]) ?? []
  const [length,setLength] = useState(7)
  const range = Array.from({length},(_,i) => offset(today,1-length+i))
  const period = rows.filter(r => r.e.day >= range[0] && r.e.day <= today)
  const previous = rows.filter(r=>r.e.day >= offset(today,1-2*length) && r.e.day < range[0])
  const daily = rows.filter(r=>r.e.day===date)
  const exams = entries.filter(isExam)
  const trend = range.map(d => ({d,...score(exams.filter(e => e.day===d).flatMap(e=>e.items))})).filter(x=>x.pct!=='—')
  const words = [...live.values()]
  const {counts,overdue} = forecast(words,srs,settings.cardFolders,today)
  const first = new Date(date.slice(0,7)+'-01T12:00:00')
  const month = (delta:number) => dayKey(new Date(first.getFullYear(),first.getMonth()+delta,1))
  const size = new Date(first.getFullYear(),first.getMonth()+1,0).getDate()
  return <div className="record-stats">
    <div>
      <section className={card}>
        <div className="flex items-center justify-between gap-1">
          <h2 className="font-bold">학습 요약</h2>
          <div className="flex gap-1">{[7,30].map(n => <button key={n} aria-pressed={n===length} className={pill(n===length)} onClick={()=>setLength(n)}>최근 {n}일</button>)}</div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[
            ['전체 학습',range.reduce((n,d)=>n+(days[d]??0),0)+'회'],
            ['고유 단어',new Set(period.map(x=>x.item.id)).size+'개'],
            ['상세 기록',period.length+'회'],
            ['정답률',score(period.map(x=>x.item)).pct],
          ].map(([name,value])=><div key={name} className="rounded-xl bg-surface p-3 text-xs">{name}
            <strong className="block text-accent-brand text-xl">{value}</strong>
          </div>)}
        </div>
        <p className="text-xs font-semibold bg-accent-soft p-3 rounded-xl">직전 {length}일 · 상세 {previous.length}회 · 정답률 {score(previous.map(x=>x.item)).pct}</p>
        <p className="text-xs leading-5 text-sub">고유 단어와 정답률은 상세 기록 기준이에요. 채점하지 않은 필기는 정답률에서 제외해요.</p>
        <h3 className="font-semibold pt-2">시험 정답률 추이</h3>
        {!trend.length && <p className="text-sm text-sub">이 기간에 채점된 시험이 없어요.</p>}
        {trend.map(t=><div key={t.d} className="flex gap-3 text-xs items-center">{t.d.slice(5)}
          <div className="flex-1 bg-accent-soft rounded-full"><div className="h-2 bg-accent-brand rounded-full" style={{width:t.pct}}/></div>{t.pct} ({t.correct}/{t.correct+t.wrong})</div>)}
      </section>
      <section className={card}>
        <h3 className="font-bold">복습 예정 · 홈에서 선택한 폴더</h3>
        <p className="text-sm">밀린 카드 {overdue}장 · 오늘 기한 {counts.get(today)}장</p>
        <div className="grid grid-cols-7 gap-1">{[...counts].map(([d,n])=><div key={d} className="bg-accent-soft text-center rounded-lg py-2">
          <div className="text-[10px]">{d===today?'오늘':Number(d.slice(-2))+'일'}</div><strong className="text-accent-brand">{n}</strong></div>)}</div>
      </section>
      <section className={card}>
        <h3 className="font-semibold">폴더별 진도 · 누적 학습 단어</h3>
        {!folders.length && <p>등록된 폴더가 없어요.</p>}
        {folders.map(f=>{
          const group = words.filter(w=>w.folderId===f.id)
          const done = group.filter(w=>log[w.id!]?.n || w.correctCount || w.wrongCount).length
          return <div key={f.id} className="flex items-center gap-3 text-sm">
            <FolderIcon id={f.id!} size={40}/>
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-2 mb-2"><strong>{f.name}</strong><span className="shrink-0 text-sub">{done}/{group.length}개</span></div>
              <div className="bg-accent-soft rounded-full"><div className="h-2 bg-accent-brand rounded-full" style={{width:(100*done/(group.length||1))+'%'}}/></div>
            </div>
          </div>
        })}
      </section>
    </div>
    <section className={card+" calendar"}>
      <h3 className="font-bold">학습 달력</h3>
      <div className="flex justify-between items-center"><button aria-label="이전 달" className={pill(false)} onClick={()=>setDate(month(-1))}><ChevronLeft size={20}/></button>
        <strong>{date.slice(0,7)} · {streak}일 연속</strong>
        <button aria-label="다음 달" className={pill(false)} onClick={()=>setDate(month(1))}><ChevronRight size={20}/></button></div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {[...'일월화수목금토'].map(d=><span key={d}>{d}</span>)}
        {Array.from({length:size},(_,i)=>{
          const d = offset(month(0),i)
          return <button key={d} aria-label={d+" 학습 "+(days[d]??0)+"회"} aria-pressed={date===d} style={{gridColumnStart:i===0?first.getDay()+1:undefined}} onClick={()=>setDate(d)}
            className={'rounded-lg py-1 min-h-11 '+(date===d?'bg-accent-brand text-white':days[d]?'bg-accent-soft text-accent-brand':'text-sub')}>
            {i+1}<strong className="block">{days[d]||'·'}</strong></button>
        })}
      </div>
      <p className="text-sm font-semibold pt-3 border-t">{date} · 학습 {days[date]??0}회</p>
      {daily.some(r=>r.item.ok===false) && <details key={'errors'+date}>
        <summary className="text-accent-brand font-semibold cursor-pointer">이날 오답 선택 복습</summary>
        <Notebook rows={daily} live={live} go={go} filter=""/>
      </details>}
      <Answers key={date} rows={daily} live={live}/>
    </section>
  </div>
}

export default function Records({route,go}:{route:Extract<Route,{n:'records'}>;go:(r:Route)=>void}) {
  const {view,id=''} = route
  const [today,setToday] = useState(dayKey())
  const [date,setDate] = useState(today)
  const [limit,setLimit] = useState(30)
  const [filter,setFilter] = useState('최근 7일')
  useEffect(()=>{
    const refresh = () => {
      const now = dayKey()
      if (now !== today) {
        setDate(d=>d===today ? now : d)
        setToday(now)
      }
    }
    const timer = setInterval(refresh,15000)
    window.addEventListener('focus',refresh)
    return ()=>{clearInterval(timer);window.removeEventListener('focus',refresh)}
  },[today])
  const uid = useSync().session?.user.id ?? ''
  const result = useLiveQuery(async () => {
    const local = await viewRecords(view,id,today,date,limit,filter)
    return { uid, entries: view === 'exams' ? await withCloudExams(uid,local,id,limit) : local }
  },[uid,view,id,today,date,limit,filter])
  const entries = result?.uid === uid ? result.entries : undefined
  const words = useLiveQuery(()=>db.words.toArray(),[])
  const log = useStudyLog()
  const srs = useSrs()
  if (!entries || !words) return <LoadingState />
  const live = new Map(words.map(w=>[w.id!,w]))
  const word = live.get(id)
  const exams = entries.filter(isExam)
  const rows = view==='exams' ? [] : rowsOf(entries)
  const back = () => go(view==='stats'?{n:'home'}:view==='word'?(word?{n:'set',id:word.setId,focus:id}:{n:'folders'}):{n:'tests'})
  return <div className="record-page">
    <Header title={titles[view]} onBack={back}/>
    <main className="px-4 sm:px-6 py-5 space-y-4 text-ink break-words">
      <div className="flex items-center gap-3 bg-accent-soft rounded-2xl p-3">
        <img width="56" height="56" alt="" src={`./voku/${illustrations[view]}.png`}/>
        <p className="text-xs leading-5">{view === 'exams' ? '설정에서 시험 기록 동기화를 켜면 다른 기기의 시험도 볼 수 있어요.' : '상세 통계와 오답노트는 이 기기 기록 기준이에요.'} 전체 학습량과 일정에는 이전 기록과 동기화한 기록도 포함돼요.</p>
      </div>
      {view==='exams' && (exams.length ? exams.slice(0,limit).map(e=><Exam expanded={!!id} key={e.id} e={e} live={live} go={go}/>) : <EmptyState>완료한 시험이 없어요.</EmptyState>)}
      {view==='exams' && exams.length>limit && <button className={pill(false)} onClick={()=>setLimit(limit+30)}>시험 더 보기</button>}
      {view==='errors' && <Notebook filter={filter} setFilter={setFilter} rows={rows} live={live} go={go}/>}
      {view==='stats' && <Stats go={go} date={date} setDate={setDate} today={today} entries={entries} rows={rows} live={live}/>}
      {view==='word' && word && <section className={card}>
        <h2 className="text-2xl font-bold">{word.foreign}<span className="block text-base font-medium text-sub">{word.korean}</span></h2>
        <div className="grid grid-cols-3 bg-accent-soft rounded-2xl py-4 text-center text-xs">
          <div>누적 정답률<strong className="block text-xl text-accent-brand">{word.correctCount+word.wrongCount ? Math.round(100*word.correctCount/(word.correctCount+word.wrongCount))+'%' : '—'}</strong></div>
          <div>정답<strong className="block text-xl">{word.correctCount}</strong></div>
          <div>오답<strong className="block text-xl">{word.wrongCount}</strong></div>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-2 text-sm">
          <dt className="text-sub">마지막 공부</dt><dd className="text-right">{log[id] ? when(log[id].at) : '기록 없음'}</dd>
          <dt className="text-sub">다음 복습</dt><dd className="text-right">{srs[id]?.due ?? '미정'}</dd>
        </dl>
      </section>}
      {view==='word' && !word && <EmptyState>단어장에서 이 단어를 찾을 수 없어요.</EmptyState>}
      {view==='word' && word && <section className={card}>
        <h3 className="font-bold">최근 풀이</h3>
        <Answers rows={rows.filter(r=>r.item.id===id)} live={live} link={e=>isExam(e) && go({n:'records',view:'exams',id:e.id})}/>
      </section>}
    </main>
  </div>
}
