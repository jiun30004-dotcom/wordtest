import { moveWords } from '../lib/wordTransfer'
import { useRef, useState, useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Pencil, Plus, Star, Trash2, Volume2 } from 'lucide-react'
import { useStudyLog, weakWord } from '../lib/progress'
import { db, useSettings } from '../db'
import { speak } from '../lib/tts'
import { startQuiz } from '../lib/quiz'
import type { ID, Lang, Mode, Word } from '../types'
import { Btn, Header, Modal, Seg, Toggle, inputCls } from '../components/ui'
import { EmptyState } from '../components/Mascot'
import TestLauncher from '../components/TestLauncher'
import type { Route } from '../App'

type Filter = 'all' | 'star' | 'weak'

export default function SetPage({ id, go, focus }: { id: ID; focus?: ID; go: (r: Route) => void }) {
  // 없으면 null (다른 기기에서 삭제된 경우), 불러오는 중이면 undefined
  const set = useLiveQuery(async () => (await db.sets.get(id)) ?? null, [id])
  const words = useLiveQuery(() => db.words.where('setId').equals(id).sortBy('createdAt'), [id]) ?? []
  const folder = useLiveQuery(() => (set ? db.folders.get(set.folderId) : undefined), [set])
  useEffect(() => { if (set === null) go({ n: 'folders' }) }, [set])
  const target = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focus && target.current) target.current.scrollIntoView({ block: 'center' })
  }, [focus, words.length, !!folder])
  const settings = useSettings()
  const log = useStudyLog()
  const isWeak = (w: Word) => weakWord(w, log)
  const [filter, setFilter] = useState<Filter>('all')
  const [editing, setEditing] = useState<ID | null>(null)
  const [showEx, setShowExState] = useState(() => localStorage.getItem('showExamples') !== '0')
  const setShowEx = (v: boolean) => { localStorage.setItem('showExamples', v ? '1' : '0'); setShowExState(v) }
  const hasEx = words.some((w) => w.example)
  const [moving, setMoving] = useState<ID[] | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<Set<ID>>(new Set())
  const exitSelect = () => { setSelecting(false); setPicked(new Set()) }
  const toggle = (wid: ID) => setPicked((p) => { const n = new Set(p); n.has(wid) ? n.delete(wid) : n.add(wid); return n })

  if (!set || !folder) return <Header title="…" onBack={() => go({ n: 'folders' })} />

  const list = words.filter((w) => (filter === 'star' ? w.starred : filter === 'weak' ? isWeak(w) : true))
  const pickedIds = list.filter((w) => picked.has(w.id!)).map((w) => w.id!)
  const run = async (ws: Word[], label: string, mode: Mode) => {
    if (!ws.length) return alert('해당하는 단어가 없습니다.')
    await startQuiz({ wordIds: ws.map((w) => w.id!), title: `${set.name} · ${label}`, mode, back: { n: 'set', id } })
    go({ n: 'quiz' })
  }
  const study = (ws: Word[], label: string) => go({ n: 'study', ids: ws.map((w) => w.id!), title: `${set.name} · ${label}`, back: { n: 'set', id } })

  const drill = (ws: Word[], kind: 'flash' | 'choice', label: string, cram?: boolean) => go({ n: 'drill', kind, cram, ids: ws.map((w) => w.id!), title: `${set.name} · ${label}`, back: { n: 'set', id } })

  return (
    <>
      <Header
        title={set.name}
        sub={`${folder.name} · 단어 ${words.length}`}
        onBack={() => go({ n: 'folder', id: folder.id! })}
        right={
          <Btn
            small
            ghost
            title="세트 이름 바꾸기"
            onClick={() => {
              const n = prompt('세트 이름', set.name)
              if (n?.trim()) db.sets.update(id, { name: n.trim() })
            }}
          >
            <Pencil size={16} strokeWidth={1.5} />
            <span className="hidden sm:inline">이름</span>
          </Btn>
        }
      />

      <div className="max-w-4xl mx-auto px-5 sm:px-6 py-6 sm:py-8 space-y-6">
        <TestLauncher words={words} allLabel="세트 전체 시험" onRun={run} onStudy={study} onDrill={drill} />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Seg
            value={filter}
            onChange={setFilter}
            options={[
              { v: 'all', label: <span className="tabular-nums">전체 {words.length}</span> },
              {
                v: 'star',
                label: (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Star size={13} strokeWidth={1.5} className="text-amber-500" />
                    별표만 {words.filter((w) => w.starred).length}
                  </span>
                ),
              },
              { v: 'weak', label: <span className="tabular-nums">취약 단어 {words.filter(isWeak).length}</span> },
            ]}
          />
          <div className="flex items-center gap-3">
            {hasEx && <Toggle small on={showEx} onChange={setShowEx} label="예문 보기" />}
            {words.length > 0 && (
              <Btn small onClick={() => (selecting ? exitSelect() : setSelecting(true))}>{selecting ? '선택 완료' : '선택'}</Btn>
            )}
          </div>
        </div>

        {moving && <MoveDialog source={id} lang={folder.lang} ids={moving}
          close={() => setMoving(null)} done={() => { setMoving(null); exitSelect() }} />}
        {selecting && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-zinc-50 border border-black/[0.06] px-3 py-2">
            <span className="text-sm text-sub tabular-nums mr-auto">{pickedIds.length}개 선택</span>
            <Btn small ghost onClick={() => setPicked(pickedIds.length === list.length ? new Set() : new Set(list.map((w) => w.id!)))}>
              {pickedIds.length === list.length && list.length > 0 ? '선택 해제' : '전체 선택'}
            </Btn>
            <Btn small primary disabled={!pickedIds.length} onClick={() => setMoving(pickedIds)}>선택 이동</Btn>
            <Btn
              small
              danger
              disabled={pickedIds.length === 0}
              onClick={async () => {
                if (!confirm(`선택한 단어 ${pickedIds.length}개를 삭제할까요? 되돌릴 수 없습니다.`)) return
                await db.words.bulkDelete(pickedIds)
                exitSelect()
              }}
            >
              <Trash2 size={14} strokeWidth={1.5} />
              <span>선택 삭제</span>
            </Btn>
          </div>
        )}

        <div className="flex flex-col gap-3">
          {list.length > 0 ? (
            <div className="rounded-2xl border border-black/[0.06] bg-white shadow-sm divide-y divide-black/[0.05] overflow-hidden">
              {list.map((w) =>
                editing === w.id ? (
                  <EditRow key={w.id} w={w} onDone={() => setEditing(null)} />
                ) : (
                  <div
                    key={w.id}
                    ref={focus === w.id ? target : undefined}
                    onClick={selecting ? () => toggle(w.id!) : undefined}
                    className={`${focus === w.id ? "bg-accent-soft" : ""} pl-4 sm:pl-5 pr-2 py-3 ${selecting ? 'cursor-pointer' : ''} ${selecting && picked.has(w.id!) ? 'bg-accent/[0.06]' : ''}`}
                  >
                  <div className={`flex ${showEx && w.example ? 'items-start' : 'items-center'} gap-2 min-h-[32px]`}>
                    {selecting && (
                      <span className={`shrink-0 w-5 h-5 rounded-md border inline-flex items-center justify-center ${picked.has(w.id!) ? 'bg-accent border-accent text-white' : 'border-zinc-300 bg-white'} ${showEx && w.example ? 'mt-1' : ''}`}>
                        {picked.has(w.id!) && <Check size={13} strokeWidth={2.5} />}
                      </span>
                    )}
                    <div className={`flex-1 min-w-0 sm:grid sm:grid-cols-2 ${showEx && w.example ? 'sm:items-start' : 'sm:items-center'}`}>
                      <div className="flex items-center gap-2 min-w-0 sm:pr-5">
                        <span className="font-medium text-[21px] leading-snug text-ink break-words min-w-0">{w.foreign}</span>
                        {w.wrongCount > 0 && (
                          <span className={`shrink-0 text-[12px] font-medium px-1.5 py-0.5 rounded-md tabular-nums ${isWeak(w) ? 'bg-red-50 text-bad' : 'bg-[#F1F3F5] text-sub'}`}>
                            오답 {w.wrongCount}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 sm:mt-0 min-w-0 sm:self-stretch sm:border-l sm:border-black/[0.06] sm:pl-5">
                        <div className="text-[20px] leading-snug text-zinc-500 sm:text-zinc-600 break-words">{w.korean}</div>
                        {!selecting && <button className="text-xs text-accent-brand py-1" onClick={() => go({ n: 'records', view: 'word', id: w.id })}>학습 이력 ›</button>}
                        {!selecting && <button className="text-xs text-accent-brand py-1 ml-4" onClick={() => setMoving([w.id!])}>이동</button>}
                        {showEx && w.example && <Example w={w} className="hidden sm:block mt-1.5" />}
                      </div>
                    </div>
                    <div className={`flex items-center shrink-0 ${showEx && w.example ? '-my-1' : ''} ${selecting ? 'hidden' : ''}`}>
                      <button
                        className="w-9 h-9 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.04] transition-colors"
                        title="별표"
                        aria-label="별표"
                        onClick={() => db.words.update(w.id!, { starred: w.starred ? 0 : 1 })}
                      >
                        <Star size={16} strokeWidth={1.5} className={w.starred ? 'text-amber-500 fill-amber-500' : 'text-zinc-300'} />
                      </button>
                      <button
                        className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-sub hover:text-ink hover:bg-black/[0.04] transition-colors"
                        title="발음"
                        aria-label="발음"
                        onClick={() => speak(w.foreign, w.lang, settings.enVoice)}
                      >
                        <Volume2 size={16} strokeWidth={1.5} />
                      </button>
                      <button
                        className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-sub hover:text-ink hover:bg-black/[0.04] transition-colors"
                        title="수정"
                        aria-label="수정"
                        onClick={() => setEditing(w.id!)}
                      >
                        <Pencil size={15} strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                  {showEx && w.example && <Example w={w} className="sm:hidden mt-1.5 pr-2" />}
                  </div>
                ),
              )}
            </div>
          ) : (
            <EmptyState>
              표시할 단어가 없습니다.
            </EmptyState>
          )}
          <QuickAdd set={set} lang={folder.lang} />
        </div>
      </div>
    </>
  )
}

function EditRow({ w, onDone }: { w: Word; onDone: () => void }) {
  const [f, setF] = useState(w.foreign)
  const [k, setK] = useState(w.korean)
  const save = async () => {
    if (f.trim() && k.trim()) await db.words.update(w.id!, { foreign: f.trim(), korean: k.trim() })
    onDone()
  }
  return (
    <div className="bg-zinc-50/70 p-3 sm:p-4 flex flex-col gap-3">
      <div className="grid sm:grid-cols-2 gap-2.5">
        <input className={inputCls} value={f} onChange={(e) => setF(e.target.value)} placeholder="단어" autoCapitalize="off" />
        <input className={inputCls} value={k} onChange={(e) => setK(e.target.value)} placeholder="뜻" onKeyDown={(e) => e.key === 'Enter' && save()} />
      </div>
      <div className="flex items-center gap-2">
        <Btn small ghost danger onClick={async () => { if (confirm('이 단어를 삭제할까요?')) { await db.words.delete(w.id!); onDone() } }}>
          <Trash2 size={14} strokeWidth={1.5} />
          <span>삭제</span>
        </Btn>
        <Btn small ghost className="ml-auto" onClick={onDone}>취소</Btn>
        <Btn small primary onClick={save}>저장</Btn>
      </div>
    </div>
  )
}

function QuickAdd({ set, lang }: { set: { id?: ID; folderId: ID }; lang: 'es' | 'en' }) {
  const [f, setF] = useState('')
  const [k, setK] = useState('')
  const fr = useRef<HTMLInputElement>(null)
  const add = async () => {
    if (!f.trim() || !k.trim()) return
    await db.words.add({ setId: set.id!, folderId: set.folderId, lang, foreign: f.trim(), korean: k.trim(), starred: 0, wrongCount: 0, correctCount: 0, createdAt: Date.now() })
    setF(''); setK(''); fr.current?.focus()
  }
  return (
    <div className="rounded-2xl border border-dashed border-black/[0.12] bg-white/70 p-2.5 flex items-center gap-2 transition-colors focus-within:border-accent-brand focus-within:bg-white">
      <input
        ref={fr}
        className="flex-1 min-w-0 h-10 px-3.5 rounded-xl bg-[#F1F3F5]/80 text-sm text-ink placeholder:text-zinc-400 focus:bg-[#F1F3F5] transition-colors"
        placeholder="단어 빠른 추가"
        value={f}
        onChange={(e) => setF(e.target.value)}
        autoCapitalize="off"
        autoCorrect="off"
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.parentElement?.querySelector<HTMLInputElement>('[data-k]')?.focus())}
      />
      <input
        data-k
        className="flex-1 min-w-0 h-10 px-3.5 rounded-xl bg-[#F1F3F5]/80 text-sm text-ink placeholder:text-zinc-400 focus:bg-[#F1F3F5] transition-colors"
        placeholder="뜻"
        value={k}
        onChange={(e) => setK(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && add()}
      />
      <Btn small primary onClick={add}>
        <Plus size={15} strokeWidth={1.5} />
        <span>추가</span>
      </Btn>
    </div>
  )
}

function Example({ w, className = '' }: { w: Word; className?: string }) {
  return (
    <div className={`text-[16px] leading-snug break-words ${className}`}>
      <div className="text-zinc-600">{w.example}</div>
      {w.exampleKo && <div className="text-zinc-400 mt-0.5 break-keep">{w.exampleKo}</div>}
    </div>
  )
}

function MoveDialog({ source, ids, lang, close, done }: {
  source: ID; ids: ID[]; lang: Lang; close: () => void; done: () => void
}) {
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const options = useLiveQuery(async () => {
    const folders = await db.folders.where('lang').equals(lang).toArray()
    const names = new Map(folders.map(f => [f.id!, f.name]))
    return (await db.sets.toArray()).filter(s => names.has(s.folderId) && s.id !== source)
      .map(s => ({ id: s.id!, label: names.get(s.folderId) + ' › ' + s.name }))
      .sort((a, b) => a.label.localeCompare(b.label, 'ko'))
  }, [source, lang])
  const move = async () => {
    setBusy(true)
    try {
      const count = await moveWords(source, target, ids)
      if (count < ids.length) alert(`${count}개 이동했습니다. 중복 ${ids.length - count}개는 원래 세트에 남겼습니다.`)
      done()
    } catch (error) {
      alert(error instanceof Error ? error.message : '이동에 실패했습니다.')
      setBusy(false)
    }
  }
  return (
    <Modal title={`단어 ${ids.length}개 이동`} onClose={() => { if (!busy) close() }}>
      {options?.length === 0 ? <p>같은 언어의 다른 세트를 먼저 만들어 주세요.</p> : <>
        <select aria-label="이동할 세트" className={inputCls} value={target} onChange={e => setTarget(e.target.value)}>
          <option value="">이동할 세트 선택</option>
          {options?.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <p className="text-sm text-sub mt-3">별표와 학습 기록이 유지됩니다. 단어와 뜻이 겹치면 중복 단어는 원래 세트에 남습니다.</p>
      </>}
      <div className="flex justify-end gap-2 mt-5">
        <Btn ghost disabled={busy} onClick={close}>취소</Btn>
        <Btn primary disabled={busy || !options?.some(o => o.id === target)} onClick={move}>이동하기</Btn>
      </div>
    </Modal>
  )
}
