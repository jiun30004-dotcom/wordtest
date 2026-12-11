import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import type { Lang } from '../types'
import { Btn, Field, Header, Modal, Seg, inputCls } from '../components/ui'
import CsvImport from '../components/CsvImport'
import { clearSession, loadSession } from '../lib/quiz'
import type { Route } from '../App'

type Tab = 'all' | Lang

export default function Home({ go }: { go: (r: Route) => void }) {
  const [tab, setTab] = useState<Tab>('all')
  const [creating, setCreating] = useState(false)
  const [csv, setCsv] = useState(false)
  const folders = useLiveQuery(() => db.folders.toArray(), []) ?? []
  const sets = useLiveQuery(() => db.sets.toArray(), []) ?? []
  const words = useLiveQuery(() => db.words.toArray(), []) ?? []
  const active = useLiveQuery(() => loadSession(), [])

  const shown = folders.filter((f) => tab === 'all' || f.lang === tab)
  const stat = (id: number) => {
    const ws = words.filter((w) => w.folderId === id)
    return { sets: sets.filter((s) => s.folderId === id).length, words: ws.length, stars: ws.filter((w) => w.starred).length }
  }

  return (
    <>
      <Header title="단어 암기 테스트" right={<button className="w-9 h-9 text-xl" onClick={() => go({ n: 'settings' })} title="설정">⚙︎</button>} />
      <div className="max-w-4xl mx-auto px-4 py-4">
        {active && !active.finished && (
          <div className="flex items-center gap-3 rounded-xl border border-ink p-3 mb-4">
            <div className="min-w-0">
              <div className="text-sm font-medium truncate">풀던 시험이 있어요 · {active.title}</div>
              <div className="text-xs text-sub">{Object.keys(active.rev).length}/{active.items.length} 확인함</div>
            </div>
            <div className="ml-auto flex gap-2">
              <Btn small onClick={() => clearSession()}>삭제</Btn>
              <Btn small primary onClick={() => { localStorage.setItem('inQuiz', '1'); go({ n: 'quiz' }) }}>이어서</Btn>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 mb-4">
          <Seg value={tab} onChange={setTab} options={[{ v: 'all', label: '전체' }, { v: 'es', label: '스페인어(ES)' }, { v: 'en', label: '영어(EN)' }]} />
          <div className="ml-auto flex gap-2">
            <Btn onClick={() => setCreating(true)}>+ 폴더 만들기</Btn>
            <Btn onClick={() => setCsv(true)}>+ CSV 업로드</Btn>
          </div>
        </div>

        {shown.length === 0 && <div className="text-center text-sub py-16 border border-dashed border-line rounded-xl">폴더가 없습니다. 폴더를 만들거나 CSV를 업로드하세요.</div>}
        <div className="grid gap-3 sm:grid-cols-2">
          {shown.map((f) => {
            const st = stat(f.id!)
            return (
              <button key={f.id} onClick={() => go({ n: 'folder', id: f.id! })} className="text-left rounded-xl border border-line bg-surface p-4 active:bg-neutral-200">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] px-1.5 py-0.5 rounded border border-ink font-medium">{f.lang.toUpperCase()}</span>
                  <span className="font-semibold truncate">{f.name}</span>
                </div>
                <div className="mt-3 flex gap-4 text-sm text-sub">
                  <span>세트 <b className="text-ink">{st.sets}</b></span>
                  <span>단어 <b className="text-ink">{st.words}</b></span>
                  <span>★ <b className="text-ink">{st.stars}</b></span>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {creating && <NewFolder defaultLang={tab === 'all' ? 'es' : tab} onClose={() => setCreating(false)} onDone={(id) => { setCreating(false); go({ n: 'folder', id }) }} />}
      {csv && <CsvImport folders={folders} defaultLang={tab === 'all' ? 'es' : tab} onClose={() => setCsv(false)} onDone={(id) => { setCsv(false); go({ n: 'folder', id }) }} />}
    </>
  )
}

function NewFolder({ defaultLang, onClose, onDone }: { defaultLang: Lang; onClose: () => void; onDone: (id: number) => void }) {
  const [name, setName] = useState('')
  const [lang, setLang] = useState<Lang>(defaultLang)
  const save = async () => {
    if (!name.trim()) return
    onDone(await db.folders.add({ name: name.trim(), lang, createdAt: Date.now() }))
  }
  return (
    <Modal title="폴더 만들기" onClose={onClose}>
      <Field label="폴더 이름 (교재·주제)"><input autoFocus className={inputCls} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} /></Field>
      <div className="mb-4"><Seg value={lang} onChange={setLang} options={[{ v: 'es', label: '스페인어(ES)' }, { v: 'en', label: '영어(EN)' }]} /></div>
      <Btn primary className="w-full" onClick={save}>만들기</Btn>
    </Modal>
  )
}
