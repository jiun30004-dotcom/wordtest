import { ErrorNotice, LoadingState, EmptyState } from '../components/Feedback'
import { useActionDialog } from '../components/ActionDialog'
import { useState, useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, ChevronLeft, Ellipsis, Pencil, Plus, Star, Trash2, Upload } from 'lucide-react'
import { db, deleteFolder, deleteSet, saveSettings, useSettings } from '../db'
import { startQuiz } from '../lib/quiz'
import type { ID, Mode } from '../types'
import { Btn, Field, Modal, Seg, inputCls } from '../components/ui'
import { FolderIcon, SearchField } from '../components/Voku'
import TestLauncher from '../components/TestLauncher'
import CsvImport from '../components/CsvImport'
import type { Route } from '../App'

export default function FolderPage({ id, go }: { id: ID; go: (r: Route) => void }) {
  const { open, dialog } = useActionDialog()
  // 없으면 null (다른 기기에서 삭제된 경우), 불러오는 중이면 undefined
  const folder = useLiveQuery(async () => (await db.folders.get(id)) ?? null, [id])
  const loadedSets = useLiveQuery(() => db.sets.where('folderId').equals(id).toArray(), [id])
  const rawSets = loadedSets ?? []
  const { setSort, setView } = useSettings()
  const [query, setQuery] = useState('')
  const compact = setView === 'list'
  const q = query.trim().toLowerCase()
  const sets = [...rawSets].filter((s) => !q || s.name.toLowerCase().includes(q)).sort((a, b) =>
    setSort === 'name' ? a.name.localeCompare(b.name, 'ko', { numeric: true })
      : setSort === 'new' ? b.createdAt - a.createdAt : a.createdAt - b.createdAt)
  const words = useLiveQuery(() => db.words.where('folderId').equals(id).toArray(), [id]) ?? []
  const [error, setError] = useState('')
  const [addSet, setAddSet] = useState(false)
  // 접어 둔 대분류(접두 번호) 목록 — 폴더별로 기억
  const foldKey = `setFold:${id}`
  const [folded, setFolded] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(foldKey) ?? '[]') } catch { return [] } })
  // 대분류 이름 ("01" → "사람") — 이 기기에 저장
  const nameKey = `groupNames:${id}`
  const [gNames, setGNames] = useState<Record<string, string>>(() => { try { return JSON.parse(localStorage.getItem(nameKey) ?? '{}') } catch { return {} } })
  const renameGroup = (k: string) => {
    open({ kind: 'name', title: k + ' 대분류 이름', initial: gNames[k] ?? '', allowEmpty: true, run: n => {
      const next = { ...gNames }
      if (n) next[k] = n
      else delete next[k]
      localStorage.setItem(nameKey, JSON.stringify(next))
      setGNames(next)
    } })
  }
  const saveFolded = (v: string[]) => { setFolded(v); localStorage.setItem(foldKey, JSON.stringify(v)) }
  const [csv, setCsv] = useState(false)
  const [setName, setSetName] = useState('')
  const allFolders = useLiveQuery(() => db.folders.toArray(), []) ?? []
  useEffect(() => { if (folder === null) go({ n: 'folders' }) }, [folder])

  if (!folder || !loadedSets) return <LoadingState />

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
        className={compact ? 'flex items-center border-b min-h-14 gap-3' : 'min-w-0 flex items-center gap-3 bg-white border rounded-xl p-4'}
      >
        <button className={`flex-1 min-w-0 text-left py-2 ${compact ? 'flex items-center gap-2' : ''}`} onClick={() => go({ n: 'set', id: s.id! })}>
          <span className="block truncate font-semibold flex-1">{s.name}</span>
          <span className="flex items-center gap-2 text-xs text-sub">
            단어 {ws.length}
            <Star size={13} aria-label="별표" className={starredCount ? 'favorite-star' : ''} />{starredCount}
          </span>
        </button>
        <button
          className={`${compact ? '' : 'ml-auto '}w-9 h-9 rounded-lg inline-flex items-center justify-center text-zinc-400 hover:text-bad hover:bg-red-50 transition-all shrink-0`}
          title="세트 삭제"
          aria-label="세트 삭제"
          onClick={async (e) => { e.stopPropagation(); open({ kind: 'delete', title: '세트 삭제', description: `‘${s.name}’ 세트와 안의 단어를 모두 삭제해요.`, run: () => deleteSet(s.id!) }) }}
        >
          <Trash2 size={16} strokeWidth={1.5} />
        </button>
      </div>
    )
  }
  const run = async (list: typeof words, label: string, mode: Mode) => {
    if (!list.length) return alert('해당하는 단어가 없습니다.')
    if (await startQuiz({ wordIds: list.map((w) => w.id!), title: `${folder.name} · ${label}`, mode, back: { n: 'folder', id } })) go({ n: 'quiz' })
  }
  const study = (ws: typeof words, label: string) => go({ n: 'study', ids: ws.map((w) => w.id!), title: `${folder.name} · ${label}`, back: { n: 'folder', id } })
  const drill = (ws: typeof words, kind: 'flash' | 'choice', label: string, cram?: boolean) => go({ n: 'drill', kind, cram, ids: ws.map((w) => w.id!), title: `${folder.name} · ${label}`, back: { n: 'folder', id } })
  const rename = () => open({ kind: 'name', title: '폴더 이름 변경', initial: folder.name,
    run: name => db.folders.update(id, { name }) })
  const remove = () => open({
    kind: 'delete', title: '폴더 삭제',
    description: `‘${folder.name}’ 폴더와 세트 ${rawSets.length}개, 단어 ${words.length}개를 삭제해요.`,
    run: async () => { await deleteFolder(id); go({ n: 'folders' }) },
  })

  return (
    <>
      {dialog}
      <div className="max-w-5xl mx-auto px-4 md:px-5 py-5 md:py-7">
        <header className="flex items-center gap-2 mb-5 md:mb-8">
          <button aria-label="단어장으로 돌아가기" className="h-11 text-sub" onClick={() => go({ n: 'folders' })}><ChevronLeft /></button>
          <FolderIcon id={id} size={48} />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl md:text-2xl font-bold break-words">{folder.name}</h1>
            <p className="text-xs text-sub">{folder.lang === 'es' ? '스페인어' : '영어'} · 세트 {rawSets.length} · 단어 {words.length} · 별표 {stars.length}</p>
          </div>
          <div className="hidden md:flex">
            <Btn small ghost onClick={rename}><Pencil size={16} />이름</Btn>
            <Btn small ghost danger onClick={remove}><Trash2 size={16} />삭제</Btn>
          </div>
          <details className="relative md:hidden">
            <summary aria-label="폴더 관리" className="grid place-items-center bg-surface rounded-xl w-10 h-10"><Ellipsis size={18} /></summary>
            <div className="absolute right-0 z-10 rounded-xl bg-white border p-2 grid" onClick={e => e.currentTarget.closest('details')?.removeAttribute('open')}>
              <Btn ghost onClick={rename}>이름 바꾸기</Btn>
              <Btn ghost danger onClick={remove}>폴더 삭제</Btn>
            </div>
          </details>
        </header>
        <div className="grid gap-4 md:gap-7">
          <div className="min-w-0">
            <h2 className="sr-only">폴더 학습</h2>
            <TestLauncher folderLayout wide words={words} allLabel="폴더 전체 시험" defaultLimit={30} onRun={run} onStudy={study} onDrill={drill} />
          </div>
          <section className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="text-[17px] font-semibold tracking-tight text-ink">
                세트 <span className="text-sub font-normal ml-1 tabular-nums">{q ? `${sets.length} / ${rawSets.length}` : rawSets.length}</span>
              </h2>
              <div className="flex items-center gap-2">
                <Btn small className="set-action" onClick={() => { setError(''); setAddSet(true) }}>
                  <Plus size={15} strokeWidth={1.5} />
                  <span>세트 추가</span>
                </Btn>
                <Btn small className="set-action" onClick={() => setCsv(true)}>
                  <Upload size={15} strokeWidth={1.5} />
                  <span>CSV 업로드</span>
                </Btn>
              </div>
            </div>

            {rawSets.length > 1 && (
              <div className="mb-3 grid gap-2 md:grid-cols-2 md:items-center">
                <SearchField label="세트 검색" value={query} onChange={setQuery} />
                <div className="grid grid-cols-[1.3fr_1fr] gap-2">
                  <Seg className="segments" small value={setSort === 'new' || setSort === 'old' ? setSort : 'name'}
                    onChange={v => saveSettings({ setSort: v })}
                    options={[{ v: 'name', label: '이름순' }, { v: 'old', label: '등록순' }, { v: 'new', label: '최신순' }]} />
                  <Seg className="segments" small value={setView} onChange={v => saveSettings({ setView: v })}
                    options={[{ v: 'card', label: '카드' }, { v: 'list', label: '목록' }]} />
                </div>
              </div>
            )}

            {sets.length === 0 ? (
              <EmptyState image={q ? 'thinking' : 'studying'}>
                {q ? '검색 결과가 없어요. 세트 이름을 확인해 보세요.' : '첫 세트를 추가해 보세요.'}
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
                          <div className={compact ? 'border-t' : 'grid gap-3 md:grid-cols-2'}>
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
      </div>

      {addSet && (
        <Modal title="세트 추가" onClose={() => setAddSet(false)}>
          {error && <ErrorNotice>{error}</ErrorNotice>}
          <Field label="세트 이름">
            <input data-initial-focus className={inputCls} value={setName} onChange={(e) => setSetName(e.target.value)} />
          </Field>
          <Btn
            primary disabled={!setName.trim()}
            className="w-full"
            onClick={async () => {
              if (!setName.trim()) return
              try {
                const sid = await db.sets.add({ folderId: id, name: setName.trim(), createdAt: Date.now() })
                setSetName(''); setAddSet(false); go({ n: 'set', id: sid })
              } catch { setError('세트를 만들지 못했어요. 다시 시도해 주세요.') }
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
