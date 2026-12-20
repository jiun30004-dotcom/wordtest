import { useState, useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, LayoutGrid, List, Pencil, Plus, Search, Star, Trash2, Upload, X } from 'lucide-react'
import { db, deleteFolder, deleteSet, saveSettings, useSettings } from '../db'
import { startQuiz } from '../lib/quiz'
import type { ID, Mode } from '../types'
import { Btn, Field, Header, Modal, Seg, inputCls } from '../components/ui'
import { EmptyState } from '../components/Mascot'
import TestLauncher from '../components/TestLauncher'
import CsvImport from '../components/CsvImport'
import type { Route } from '../App'

export default function FolderPage({ id, go }: { id: ID; go: (r: Route) => void }) {
  // 없으면 null (다른 기기에서 삭제된 경우), 불러오는 중이면 undefined
  const folder = useLiveQuery(async () => (await db.folders.get(id)) ?? null, [id])
  const rawSets = useLiveQuery(() => db.sets.where('folderId').equals(id).toArray(), [id]) ?? []
  const { setSort, setView } = useSettings()
  const [query, setQuery] = useState('')
  const compact = setView === 'list'
  const q = query.trim().toLowerCase()
  const sets = [...rawSets].filter((s) => !q || s.name.toLowerCase().includes(q)).sort((a, b) =>
    setSort === 'name' ? a.name.localeCompare(b.name, 'ko', { numeric: true })
      : setSort === 'new' ? b.createdAt - a.createdAt : a.createdAt - b.createdAt)
  const words = useLiveQuery(() => db.words.where('folderId').equals(id).toArray(), [id]) ?? []
  const [addSet, setAddSet] = useState(false)
  // 접어 둔 대분류(접두 번호) 목록 — 폴더별로 기억
  const foldKey = `setFold:${id}`
  const [folded, setFolded] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(foldKey) ?? '[]') } catch { return [] } })
  // 대분류 이름 ("01" → "사람") — 이 기기에 저장
  const nameKey = `groupNames:${id}`
  const [gNames, setGNames] = useState<Record<string, string>>(() => { try { return JSON.parse(localStorage.getItem(nameKey) ?? '{}') } catch { return {} } })
  const renameGroup = (k: string) => {
    const n = prompt(`'${k}' 대분류 이름 (비우면 삭제)`, gNames[k] ?? '')
    if (n === null) return
    const next = { ...gNames }
    if (n.trim()) next[k] = n.trim(); else delete next[k]
    setGNames(next); localStorage.setItem(nameKey, JSON.stringify(next))
  }
  const saveFolded = (v: string[]) => { setFolded(v); localStorage.setItem(foldKey, JSON.stringify(v)) }
  const [csv, setCsv] = useState(false)
  const [setName, setSetName] = useState('')
  const allFolders = useLiveQuery(() => db.folders.toArray(), []) ?? []
  useEffect(() => { if (folder === null) go({ n: 'folders' }) }, [folder])

  if (!folder) return <Header title="…" onBack={() => go({ n: 'folders' })} />

  // "01-03.이름" 형태면 앞 번호("01")로 대분류. 번호 규칙이 없으면 묶지 않음
  const prefix = (n: string) => n.match(/^\s*(\d+)\s*[-–.]\s*\d+/)?.[1] ?? ''
  const groups = (() => {
    const map = new Map<string, typeof sets>()
    for (const s of sets) { const k = prefix(s.name); map.set(k, [...(map.get(k) ?? []), s]) }
    if (map.size === 1 && map.has('')) return [{ key: '', items: sets }]
    return [...map.entries()]
      .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'ko', { numeric: true })))
      .map(([key, items]) => ({ key, items }))
  })()
  const foldable = groups.filter((g) => g.key).map((g) => g.key)
  const allFolded = foldable.length > 0 && foldable.every((k) => folded.includes(k))
  const stars = words.filter((w) => w.starred)
  const renderSet = (s: (typeof sets)[number]) => {
                const ws = words.filter((w) => w.setId === s.id)
                const starredCount = ws.filter((w) => w.starred).length
                return (
                  <div
                    key={s.id}
                    className={`group rounded-2xl border border-black/[0.06] bg-white shadow-sm ${compact ? 'pl-3 sm:pl-4 pr-1 sm:pr-2 py-2.5 gap-2 sm:gap-3' : 'px-5 py-4 gap-4'} flex items-center cursor-pointer transition-all duration-150 hover:bg-zinc-50/80 hover:border-black/[0.1] hover:shadow active:scale-[0.998]`}
                    onClick={() => go({ n: 'set', id: s.id! })}
                  >
                    <div className="min-w-0 flex-1">
                      <div className={`font-semibold tracking-tight text-ink truncate ${compact ? 'text-[15px]' : 'text-[17px]'}`}>{s.name}</div>
                      <div className={`flex items-center text-xs text-sub tabular-nums mt-1 ${compact ? 'gap-1.5 sm:hidden' : 'gap-2.5'}`}>
                        <span>{!compact && '단어 '}<b className="font-medium text-ink">{ws.length}</b></span>
                        <span className="text-zinc-300">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Star size={12} strokeWidth={1.5} className={starredCount > 0 ? 'text-amber-500 fill-amber-500' : 'text-zinc-300'} />
                          <b className="font-medium text-ink">{starredCount}</b>
                        </span>
                      </div>
                    </div>
                    {compact && (
                      <div className="ml-auto hidden sm:flex items-center gap-2.5 text-xs text-sub tabular-nums shrink-0">
                        <span>단어 <b className="font-medium text-ink">{ws.length}</b></span>
                        <span className="inline-flex items-center gap-1">
                          <Star size={12} strokeWidth={1.5} className={starredCount > 0 ? 'text-amber-500 fill-amber-500' : 'text-zinc-300'} />
                          <b className="font-medium text-ink">{starredCount}</b>
                        </span>
                      </div>
                    )}
                    <button
                      className={`${compact ? '' : 'ml-auto '}w-9 h-9 rounded-lg inline-flex items-center justify-center text-zinc-400 hover:text-bad hover:bg-red-50 transition-all shrink-0`}
                      title="세트 삭제"
                      aria-label="세트 삭제"
                      onClick={async (e) => { e.stopPropagation(); if (confirm(`'${s.name}' 세트를 삭제할까요?`)) deleteSet(s.id!) }}
                    >
                      <Trash2 size={16} strokeWidth={1.5} />
                    </button>
                  </div>
                )
                }
  const run = async (list: typeof words, label: string, mode: Mode) => {
    if (!list.length) return alert('해당하는 단어가 없습니다.')
    await startQuiz({ wordIds: list.map((w) => w.id!), title: `${folder.name} · ${label}`, mode, back: { n: 'folder', id } })
    go({ n: 'quiz' })
  }
  const study = (ws: typeof words, label: string) => go({ n: 'study', ids: ws.map((w) => w.id!), title: `${folder.name} · ${label}`, back: { n: 'folder', id } })
  const drill = (ws: typeof words, kind: 'flash' | 'choice', label: string, cram?: boolean) => go({ n: 'drill', kind, cram, ids: ws.map((w) => w.id!), title: `${folder.name} · ${label}`, back: { n: 'folder', id } })
  const rename = async () => {
    const n = prompt('폴더 이름', folder.name)
    if (n?.trim()) db.folders.update(id, { name: n.trim() })
  }
  const remove = async () => {
    if (confirm(`'${folder.name}' 폴더와 안의 모든 세트·단어를 삭제할까요?`)) { await deleteFolder(id); go({ n: 'folders' }) }
  }

  return (
    <>
      <Header
        title={folder.name}
        sub={
          <>
            <span>{folder.lang === 'es' ? '스페인어' : '영어'}</span>
            <span className="text-zinc-300">·</span>
            <span className="tabular-nums">세트 {rawSets.length}</span>
            <span className="text-zinc-300">·</span>
            <span className="tabular-nums">단어 {words.length}</span>
            <span className="text-zinc-300">·</span>
            <span className="inline-flex items-center gap-0.5 tabular-nums">
              <Star size={11} strokeWidth={1.5} className={stars.length > 0 ? 'text-amber-500 fill-amber-500' : 'text-zinc-300'} />
              {stars.length}
            </span>
          </>
        }
        onBack={() => go({ n: 'folders' })}
        right={
          <>
            <Btn small ghost onClick={rename} title="폴더 이름 바꾸기">
              <Pencil size={16} strokeWidth={1.5} />
              <span className="hidden sm:inline">이름</span>
            </Btn>
            <Btn small ghost danger onClick={remove} title="폴더 삭제">
              <Trash2 size={16} strokeWidth={1.5} />
              <span className="hidden sm:inline">삭제</span>
            </Btn>
          </>
        }
      />

      <div className="max-w-4xl mx-auto px-5 sm:px-6 py-6 sm:py-8 space-y-8">
        <TestLauncher words={words} allLabel="폴더 전체 시험" defaultLimit={30} onRun={run} onStudy={study} onDrill={drill} />

        <section>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-[17px] font-semibold tracking-tight text-ink">
              세트 <span className="text-sub font-normal ml-1 tabular-nums">{q ? `${sets.length} / ${rawSets.length}` : rawSets.length}</span>
            </h2>
            <div className="flex items-center gap-2">
              <Btn small onClick={() => setAddSet(true)}>
                <Plus size={15} strokeWidth={1.5} />
                <span>세트 추가</span>
              </Btn>
              <Btn small onClick={() => setCsv(true)}>
                <Upload size={15} strokeWidth={1.5} />
                <span>CSV 업로드</span>
              </Btn>
            </div>
          </div>

          {rawSets.length > 1 && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Seg small value={setSort === 'new' || setSort === 'old' ? setSort : 'name'} onChange={(v) => saveSettings({ setSort: v })} options={[{ v: 'name', label: '이름순' }, { v: 'old', label: '등록순' }, { v: 'new', label: '최신순' }]} />
              <Seg
                small
                value={setView}
                onChange={(v) => saveSettings({ setView: v })}
                options={[
                  { v: 'card', label: <span className="inline-flex items-center gap-1"><LayoutGrid size={13} strokeWidth={1.5} />카드</span> },
                  { v: 'list', label: <span className="inline-flex items-center gap-1"><List size={14} strokeWidth={1.5} />목록</span> },
                ]}
              />
              {rawSets.length > 5 && (
                <div className="relative ml-auto w-full sm:w-56">
                  <Search size={14} strokeWidth={1.5} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    className="w-full h-9 rounded-xl border border-black/[0.08] pl-8 pr-8 text-sm bg-white placeholder:text-zinc-400 focus:border-accent-brand focus:ring-2 focus:ring-accent-brand/20"
                    placeholder="세트 검색"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {query && (
                    <button className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md inline-flex items-center justify-center text-zinc-400 hover:text-ink" onClick={() => setQuery('')} aria-label="검색 지우기">
                      <X size={14} strokeWidth={1.5} />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {sets.length === 0 ? (
            <EmptyState pose={q ? 'confused' : 'sleep'}>
              {q ? '검색 결과가 없습니다.' : '세트가 없습니다.'}
            </EmptyState>
          ) : (
            <>
              {groups.length > 1 && (
                <div className="mb-2 flex justify-end">
                  <button
                    className="inline-flex items-center gap-1 text-xs text-sub hover:text-ink px-2 py-1 rounded-md hover:bg-black/[0.04]"
                    onClick={() => saveFolded(allFolded ? [] : foldable)}
                  >
                    {allFolded ? <ChevronsUpDown size={13} strokeWidth={1.5} /> : <ChevronsDownUp size={13} strokeWidth={1.5} />}
                    {allFolded ? '모두 펼치기' : '모두 접기'}
                  </button>
                </div>
              )}
              <div className="space-y-4">
                {groups.map((g) => {
                  const open = !g.key || q !== '' || !folded.includes(g.key)
                  const gWords = g.items.reduce((n, s) => n + words.filter((w) => w.setId === s.id).length, 0)
                  return (
                    <div key={g.key || 'all'}>
                      {groups.length > 1 && (
                        <div className="flex items-center gap-1">
                          <button
                            className="flex-1 min-w-0 flex items-center gap-2.5 px-1 py-2 text-left"
                            onClick={() => saveFolded(folded.includes(g.key) ? folded.filter((k) => k !== g.key) : [...folded, g.key])}
                            aria-expanded={open}
                          >
                            <ChevronDown size={16} strokeWidth={1.75} className={`text-zinc-400 shrink-0 transition-transform ${open ? '' : '-rotate-90'}`} />
                            <span className="text-[13px] font-semibold tracking-wider px-2 py-0.5 rounded-md bg-accent-soft text-accent-ink tabular-nums shrink-0">{g.key || '기타'}</span>
                            {gNames[g.key] && <span className="text-[15px] font-semibold text-ink truncate">{gNames[g.key]}</span>}
                            <span className="text-xs text-sub tabular-nums shrink-0">세트 {g.items.length} · 단어 {gWords}</span>
                            <span className="flex-1 h-px bg-black/[0.06]" />
                          </button>
                          {g.key && (
                            <button className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-zinc-400 hover:text-ink hover:bg-black/[0.05] shrink-0" title="대분류 이름 지정" aria-label="대분류 이름 지정" onClick={() => renameGroup(g.key)}>
                              <Pencil size={14} strokeWidth={1.5} />
                            </button>
                          )}
                        </div>
                      )}
                      {open && (
                        <div className={compact ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-3'}>
                          {g.items.map(renderSet)}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </section>
      </div>

      {addSet && (
        <Modal title="세트 추가" onClose={() => setAddSet(false)}>
          <Field label="세트 이름">
            <input autoFocus className={inputCls} value={setName} onChange={(e) => setSetName(e.target.value)} />
          </Field>
          <Btn
            primary
            className="w-full"
            onClick={async () => {
              if (!setName.trim()) return
              const sid = await db.sets.add({ folderId: id, name: setName.trim(), createdAt: Date.now() })
              setSetName(''); setAddSet(false); go({ n: 'set', id: sid })
            }}
          >
            추가
          </Btn>
        </Modal>
      )}
      {csv && <CsvImport folders={allFolders} presetFolderId={id} defaultLang={folder.lang} onClose={() => setCsv(false)} onDone={() => setCsv(false)} />}
    </>
  )
}
