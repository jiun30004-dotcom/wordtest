import { ErrorNotice, LoadingState, EmptyState } from '../components/Feedback'
import { useActionDialog } from '../components/ActionDialog'
import { moveWords } from '../lib/wordTransfer'
import { useRef, useState, useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronLeft, MoreVertical, FolderInput, Pencil, Plus, Star, Trash2, Volume2 } from 'lucide-react'
import { useStudyLog, weakWord } from '../lib/progress'
import { db, useSettings } from '../db'
import { speak } from '../lib/tts'
import { startQuiz } from '../lib/quiz'
import type { ID, Lang, Mode, Word } from '../types'
import { Btn, Modal, Seg, Toggle, inputCls } from '../components/ui'
import { FolderIcon, LangBadge, SearchField } from '../components/Voku'
import TestLauncher from '../components/TestLauncher'
import type { Route } from '../App'

type Filter = 'all' | 'star' | 'weak'

export default function SetPage({ id, go, focus }: { id: ID; focus?: ID; go: (r: Route) => void }) {
  const { open, dialog } = useActionDialog()
  // 없으면 null (다른 기기에서 삭제된 경우), 불러오는 중이면 undefined
  const set = useLiveQuery(async () => (await db.sets.get(id)) ?? null, [id])
  const loadedWords = useLiveQuery(() => db.words.where('setId').equals(id).sortBy('createdAt'), [id])
  const words = loadedWords ?? []
  const folder = useLiveQuery(() => (set ? db.folders.get(set.folderId) : undefined), [set])
  useEffect(() => { if (set === null) go({ n: 'folders' }) }, [set])
  const target = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focus && target.current) target.current.scrollIntoView({ block: 'center' })
  }, [focus, words.length, !!folder])
  const settings = useSettings()
  const log = useStudyLog()
  const isWeak = (w: Word) => weakWord(w, log)
  const [query, setQuery] = useState('')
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

  if (!set || !folder || !loadedWords) return <LoadingState />

  const term = query.trim().normalize().toLowerCase()
  const list = words.filter(w => {
    if (filter === 'star' && !w.starred) return false
    if (filter === 'weak' && !isWeak(w)) return false
    return !term || [w.foreign, w.korean].some(text => text.normalize().toLowerCase().includes(term))
  })
  const pickedIds = list.filter((w) => picked.has(w.id!)).map((w) => w.id!)
  const run = async (ws: Word[], label: string, mode: Mode) => {
    if (!ws.length) return alert('해당하는 단어가 없습니다.')
    if (await startQuiz({ wordIds: ws.map((w) => w.id!), title: `${set.name} · ${label}`, mode, back: { n: 'set', id } })) go({ n: 'quiz' })
  }
  const study = (ws: Word[], label: string) => go({ n: 'study', ids: ws.map((w) => w.id!), title: `${set.name} · ${label}`, back: { n: 'set', id } })

  const drill = (ws: Word[], kind: 'flash' | 'choice', label: string, cram?: boolean) => go({ n: 'drill', kind, cram, ids: ws.map((w) => w.id!), title: `${set.name} · ${label}`, back: { n: 'set', id } })

  return (
    <>
      {dialog}
      <main className="max-w-5xl mx-auto px-4 md:px-5 py-5 md:py-7">
        <header className="flex items-center gap-2 mb-5 md:mb-8">
          <button className="h-11 text-sub" aria-label="폴더로 돌아가기" onClick={() => go({ n: 'folder', id: folder.id! })}>
            <ChevronLeft />
          </button>
          <FolderIcon id={folder.id!} size={48} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-xl md:text-2xl break-words min-w-0">{set.name}</h1>
              <LangBadge lang={folder.lang} />
            </div>
            <p className="text-xs text-sub break-words">{folder.name} · 단어 {words.length}</p>
          </div>
          <Btn
            small
            ghost
            title="세트 이름 바꾸기"
            onClick={() => open({ kind: 'name', title: '세트 이름 변경', initial: set.name,
              run: name => db.sets.update(id, { name }) })}
          >
            <Pencil size={16} strokeWidth={1.5} />
            <span className="hidden sm:inline">이름</span>
          </Btn>
        </header>
        <div className="grid gap-5 md:gap-7">
          <section className="min-w-0">
            <h2 className="sr-only">세트 학습</h2>
            <TestLauncher folderLayout wide words={words} allLabel="세트 전체 시험" onRun={run} onStudy={study} onDrill={drill} />
          </section>
          <section className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">단어 <span className="text-sm text-sub">{list.length}</span></h2>
              <div className="flex items-center gap-3">
                {hasEx && <Toggle small on={showEx} onChange={setShowEx} label="예문 보기" />}
                {words.length > 0 && (
                  <Btn small onClick={() => (selecting ? exitSelect() : setSelecting(true))}>{selecting ? '선택 완료' : '선택'}</Btn>
                )}
              </div>
            </div>

            <div className={`grid gap-3 md:items-center ${words.length ? 'md:grid-cols-2' : ''}`}>
              {words.length > 0 && <SearchField label="세트에서 단어 또는 뜻 검색" value={query} onChange={setQuery} />}
              <Seg className="segments" small
                value={filter}
                onChange={setFilter}
                options={[
                  { v: 'all', label: `전체 ${words.length}` },
                  { v: 'star', label: `별표 ${words.filter(w => w.starred).length}` },
                  { v: 'weak', label: `취약 단어 ${words.filter(isWeak).length}` },
                ]}
              />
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
                  onClick={() => open({
                    kind: 'delete', title: '선택 삭제', description: `선택한 단어 ${pickedIds.length}개를 삭제해요.`,
                    run: async () => { await db.words.bulkDelete(pickedIds); exitSelect() },
                  })}
                >
                  <Trash2 size={14} strokeWidth={1.5} />
                  <span>선택 삭제</span>
                </Btn>
              </div>
            )}

            <div className="flex flex-col gap-3">
              {list.length > 0 ? (
                <div className="border-y divide-y">
                  {list.map((w) =>
                    editing === w.id ? (
                      <EditRow key={w.id} w={w} onDone={() => setEditing(null)} />
                    ) : (
                      <div
                        key={w.id}
                        ref={focus === w.id ? target : undefined}
                        role={selecting ? 'checkbox' : undefined}
                        aria-checked={selecting ? picked.has(w.id!) : undefined}
                        tabIndex={selecting ? 0 : undefined}
                        onKeyDown={selecting ? e => {
                          if (e.key === ' ' || e.key === 'Enter') {
                            e.preventDefault()
                            toggle(w.id!)
                          }
                        } : undefined}
                        onClick={selecting ? () => toggle(w.id!) : undefined}
                        className={`${focus === w.id ? "bg-accent-soft" : ""} px-1 py-3 ${selecting ? 'cursor-pointer' : ''} ${selecting && picked.has(w.id!) ? 'bg-accent-soft' : ''}`}
                      >
                        <div className={`flex ${showEx && w.example ? 'items-start' : 'items-center'} gap-2 min-h-[32px]`}>
                          {selecting && (
                            <span className={`shrink-0 w-5 h-5 rounded-md border inline-flex items-center justify-center ${picked.has(w.id!) ? 'bg-accent border-accent text-white' : 'border-zinc-300 bg-white'} ${showEx && w.example ? 'mt-1' : ''}`}>
                              {picked.has(w.id!) && <Check size={13} strokeWidth={2.5} />}
                            </span>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 min-w-0 flex-wrap">
                              <span className="font-semibold text-[20px] leading-snug text-ink break-words min-w-0">{w.foreign}</span>
                              {w.wrongCount > 0 && (
                                <span className={`shrink-0 text-[12px] font-medium px-1.5 py-0.5 rounded-md tabular-nums ${isWeak(w) ? 'bg-red-50 text-bad' : 'bg-[#F1F3F5] text-sub'}`}>
                                  오답 {w.wrongCount}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 min-w-0">
                              <div className="text-base text-sub break-words">{w.korean}</div>
                            </div>
                          </div>
                          <div className={`flex items-center shrink-0 self-start -my-1 ${selecting ? 'hidden' : ''}`}>
                            <button
                              className="w-11 h-11 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.04] transition-colors"
                              title="별표"
                              aria-label="별표" aria-pressed={!!w.starred}
                              onClick={() => db.words.update(w.id!, { starred: w.starred ? 0 : 1 })}
                            >
                              <Star size={16} strokeWidth={1.5} className={w.starred ? 'favorite-star' : 'text-zinc-300'} />
                            </button>
                            <button
                              className="w-11 h-11 rounded-lg inline-flex items-center justify-center text-sub hover:text-ink hover:bg-black/[0.04] transition-colors"
                              title="발음"
                              aria-label="발음"
                              onClick={() => speak(w.foreign, w.lang, settings.enVoice)}
                            >
                              <Volume2 size={16} strokeWidth={1.5} />
                            </button>
                            {!selecting && (
                              <WordActions word={w} onMove={() => setMoving([w.id!])} onEdit={() => setEditing(w.id!)} />
                            )}
                          </div>
                        </div>
                        {showEx && w.example && <Example w={w} className="mt-2 pl-3 border-l-2 border-purple-200" />}
                      </div>
                    ),
                  )}
                </div>
              ) : (
                <EmptyState image={term || words.length ? 'thinking' : 'studying'}>
                  {term ? '검색 결과가 없어요' : words.length ? '조건에 맞는 단어가 없어요' : '첫 단어를 추가해 보세요'}
                </EmptyState>
              )}
              <QuickAdd set={set} lang={folder.lang} />
            </div>
          </section>
        </div>
      </main>
    </>
  )
}

function WordActions({ word, onMove, onEdit }: { word: Word; onMove: () => void; onEdit: () => void }) {
  const menuId = `word-actions-${word.id}`
  const item = "flex items-center gap-3 w-full px-3 h-11 rounded-lg text-sm hover:bg-zinc-100"
  return (
    <>
      <button
        className="w-11 h-11 rounded-lg inline-flex items-center justify-center text-sub hover:bg-black/[0.04]"
        aria-label={`${word.foreign} 더보기`}
        popoverTarget={menuId}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const menu = document.getElementById(menuId)!
          menu.style.right = `${window.innerWidth - rect.right}px`
          const above = window.innerHeight - rect.bottom < 110
          menu.style.top = above ? 'auto' : `${rect.bottom}px`
          menu.style.bottom = above ? `${window.innerHeight - rect.top}px` : 'auto'
        }}
      >
        <MoreVertical size={18} />
      </button>
      <div id={menuId} popover="auto" className="fixed inset-auto m-0 w-32 rounded-xl border border-black/10 bg-white p-1 text-ink shadow-sm">
        <button className={item} popoverTarget={menuId} popoverTargetAction="hide" onClick={onMove}>
          <FolderInput size={16} /> 이동
        </button>
        <button className={item} popoverTarget={menuId} popoverTargetAction="hide" onClick={onEdit}>
          <Pencil size={16} /> 수정
        </button>
      </div>
    </>
  )
}

function EditRow({ w, onDone }: { w: Word; onDone: () => void }) {
  const { open, dialog } = useActionDialog()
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
        <input className={inputCls} value={k} onChange={(e) => setK(e.target.value)} placeholder="뜻" onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && save()} />
      </div>
      <div className="flex items-center gap-2">
        {dialog}
        <Btn small ghost danger onClick={() => open({
          kind: 'delete', title: '단어 삭제', description: `‘${w.foreign}’ 단어를 삭제해요.`,
          run: async () => { await db.words.delete(w.id!); onDone() },
        })}>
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
    <div className="flex items-center gap-2">
      <input
        ref={fr}
        className="voku-input flex-1 h-11 px-2 rounded-xl placeholder:text-xs"
        placeholder="단어 빠른 추가"
        value={f}
        onChange={(e) => setF(e.target.value)}
        autoCapitalize="off"
        autoCorrect="off"
        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && (e.currentTarget.parentElement?.querySelector<HTMLInputElement>('[data-k]')?.focus())}
      />
      <input
        data-k
        className="voku-input flex-1 h-11 px-2 rounded-xl placeholder:text-xs"
        placeholder="뜻"
        value={k}
        onChange={(e) => setK(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && add()}
      />
      <button disabled={!f.trim() || !k.trim()} className="action primary disabled:opacity-40" onClick={add}>
        <Plus size={15} strokeWidth={1.5} />
        <span>추가</span>
      </button>
    </div>
  )
}

function Example({ w, className = '' }: { w: Word; className?: string }) {
  return (
    <div className={`text-xs leading-relaxed break-words ${className}`}>
      <div className="text-zinc-600">{w.example}</div>
      {w.exampleKo && <div className="text-sub mt-0.5">{w.exampleKo}</div>}
    </div>
  )
}

function MoveDialog({ source, ids, lang, close, done }: {
  source: ID; ids: ID[]; lang: Lang; close: () => void; done: () => void
}) {
  const [error, setError] = useState('')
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
      setError(error instanceof Error ? error.message : '이동에 실패했습니다.')
      setBusy(false)
    }
  }
  return (
    <Modal title={`단어 ${ids.length}개 이동`} onClose={() => { if (!busy) close() }}>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {!options ? <LoadingState /> : options.length === 0 ? <EmptyState>같은 언어의 다른 세트를 먼저 만들어 주세요.</EmptyState> : <>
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
