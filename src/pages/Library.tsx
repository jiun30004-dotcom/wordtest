import { ErrorNotice, LoadingState, EmptyState } from '../components/Feedback'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, Plus, Star, Upload } from 'lucide-react'
import { db } from '../db'
import type { ID, Lang } from '../types'
import { Btn, Field, Modal, Seg, inputCls } from '../components/ui'
import { FolderIcon, LangBadge, SearchField } from '../components/Voku'
import CsvImport from '../components/CsvImport'
import type { Route } from '../App'

type Tab = 'all' | Lang

export default function Library({ go }: { go: (r: Route) => void }) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(30)
  const [tab, setTab] = useState<Tab>('all')
  const [creating, setCreating] = useState(false)
  const [csv, setCsv] = useState(false)
  const folders = useLiveQuery(() => db.folders.toArray(), [])
  const sets = useLiveQuery(() => db.sets.toArray(), []) ?? []
  // 단어 전체를 읽어 오지 않고, 색인으로 폴더별 개수만 센다
  const counts = useLiveQuery(async () => {
    const fs = await db.folders.toArray()
    const stars = await db.words.where('starred').equals(1).toArray()
    const out: Record<string, { words: number; stars: number }> = {}
    await Promise.all(fs.map(async (f) => {
      out[f.id!] = { words: await db.words.where('folderId').equals(f.id!).count(), stars: stars.filter((w) => w.folderId === f.id).length }
    }))
    return out
  }, []) ?? {}

  const term = query.trim().normalize().toLowerCase()
  const results = useLiveQuery(async () => {
    if (!term) return []
    const pool = tab === 'all' ? db.words.toCollection() : db.words.where('lang').equals(tab)
    return pool.filter(w => [w.foreign, w.korean].some(s => s.normalize().toLowerCase().includes(term))).toArray()
  }, [term, tab])
  if (!folders) return <LoadingState />
  const shown = folders.filter((f) => tab === 'all' || f.lang === tab)
  const stat = (id: ID) => {
    const c = counts[id] ?? { words: 0, stars: 0 }
    return { sets: sets.filter((s) => s.folderId === id).length, words: c.words, stars: c.stars }
  }

  return (
    <>
      <div className="max-w-4xl mx-auto px-5 sm:px-6 py-5 md:py-8 space-y-4">
        <div className="grid gap-3 md:grid-cols-2 md:gap-5">
          <div>
            <h1 className="font-bold text-2xl">단어장</h1>
            <p className="text-xs text-sub mt-1">폴더 {shown.length}개</p>
          </div>
          <div className="md:col-span-2">
            <SearchField label="전체 단어 검색 · 외국어 또는 뜻" value={query} onChange={v => { setQuery(v); setLimit(30) }} />
          </div>
          <Seg className="segments" value={tab} onChange={setTab} options={[
            { v: 'all', label: '전체' },
            { v: 'es', label: '스페인어(ES)' },
            { v: 'en', label: '영어(EN)' },
          ]} />
          <div className="grid grid-cols-2 gap-2 md:col-start-2 md:row-start-1 self-start">
            <button className="action primary" onClick={() => setCreating(true)}><Plus size={16} />폴더 만들기</button>
            <button className="action" onClick={() => setCsv(true)}><Upload size={16} />CSV 업로드</button>
          </div>
        </div>
        {term ? (
          <section>
            <h2 className="text-sm text-sub mb-3">{results ? `검색 결과 ${results.length}개` : '검색 중…'}</h2>
            <div className="bg-white rounded-2xl divide-y divide-black/5 shadow-sm">
              {results?.slice(0, limit).map(w => (
                <div key={w.id} className="flex items-center gap-2 px-4 py-3">
                  <button className="min-w-0 flex-1 text-left" onClick={() => go({ n: 'set', id: w.setId, focus: w.id })}>
                    <span className="block text-xl font-semibold break-words">{w.foreign}</span>
                    <span className="block text-base break-words">{w.korean}</span>
                    <span className="block truncate text-xs text-sub mt-1">{folders.find(f => f.id === w.folderId)?.name} › {sets.find(s => s.id === w.setId)?.name}</span>
                  </button>
                  <button className="w-11 h-11 grid place-items-center" aria-label="별표" aria-pressed={!!w.starred}
                    onClick={() => db.words.update(w.id!, { starred: w.starred ? 0 : 1 })}>
                    <Star size={19} className={w.starred ? 'favorite-star' : 'text-zinc-300'} />
                  </button>
                </div>
              ))}
            </div>
            {results?.length === 0 && <EmptyState>
              검색 결과가 없어요. 다른 단어나 뜻을 입력해 보세요.
              <button className="action mx-auto mt-3" onClick={() => setQuery('')}>검색 지우기</button>
            </EmptyState>}
            {results && results.length > limit && <button className="w-full py-4 text-accent-ink" onClick={() => setLimit(limit + 30)}>더 보기</button>}
          </section>
        ) : shown.length === 0 ? (
          <EmptyState image="mode_flashcards">
            <strong className="block text-ink text-base mb-1">{tab === 'all' ? '아직 폴더가 없어요' : '이 언어의 폴더가 없어요'}</strong>
            폴더를 만들거나 CSV 파일을 가져와 보세요.
          </EmptyState>
        ) : (
          <div className="grid border-t md:border-none md:gap-4 md:grid-cols-2 md:pt-2">
            {shown.map((f) => {
              const st = stat(f.id!)
              return (
                <button
                  key={f.id}
                  onClick={() => go({ n: 'folder', id: f.id! })}
                  className="relative grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 min-w-0 items-center text-left py-4 border-b md:grid-cols-1 md:gap-3 md:rounded-2xl md:border md:bg-white md:p-4"
                >
                  <div className="row-span-2 md:row-span-1"><FolderIcon id={f.id!} size={64} /></div>
                  <span className="truncate font-bold pr-5">{f.name}</span>
                  <ChevronRight size={14} className="absolute right-1 md:right-4 text-sub" />
                  <span className="flex items-center flex-wrap gap-2 text-xs text-sub md:pt-3 md:border-t">
                    <span className="md:absolute md:right-4 md:top-4"><LangBadge lang={f.lang} /></span>
                    세트 {st.sets} · 단어 {st.words.toLocaleString()}
                    <span className="inline-flex items-center gap-1 md:ml-auto">
                      <Star aria-label="별표" size={14} className={st.stars ? 'favorite-star' : 'text-zinc-400'} />{st.stars}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {creating && <NewFolder defaultLang={tab === 'all' ? 'es' : tab} onClose={() => setCreating(false)} onDone={(id) => { setCreating(false); go({ n: 'folder', id }) }} />}
      {csv && <CsvImport folders={folders} defaultLang={tab === 'all' ? 'es' : tab} onClose={() => setCsv(false)} onDone={(id) => { setCsv(false); go({ n: 'folder', id }) }} />}
    </>
  )
}

function NewFolder({ defaultLang, onClose, onDone }: { defaultLang: Lang; onClose: () => void; onDone: (id: ID) => void }) {
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [lang, setLang] = useState<Lang>(defaultLang)
  const save = async () => {
    if (!name.trim()) return
    try { onDone(await db.folders.add({ name: name.trim(), lang, createdAt: Date.now() })) }
    catch { setError('폴더를 만들지 못했어요. 다시 시도해 주세요.') }
  }
  return (
    <Modal title="폴더 만들기" onClose={onClose}>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <Field label="폴더 이름 (교재·주제)">
        <input data-initial-focus className={inputCls} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && save()} />
      </Field>
      <div className="mb-5">
        <Seg className="segments" value={lang} onChange={setLang} options={[{ v: 'es', label: '스페인어(ES)' }, { v: 'en', label: '영어(EN)' }]} />
      </div>
      <Btn primary disabled={!name.trim()} className="w-full" onClick={save}>만들기</Btn>
    </Modal>
  )
}
