import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, FolderPlus, Star, Upload } from 'lucide-react'
import { db } from '../db'
import type { ID, Lang } from '../types'
import { Btn, Field, Header, Modal, Seg, inputCls } from '../components/ui'
import CsvImport from '../components/CsvImport'
import { EmptyState } from '../components/Mascot'
import type { Route } from '../App'

type Tab = 'all' | Lang

export default function Library({ go }: { go: (r: Route) => void }) {
  const [tab, setTab] = useState<Tab>('all')
  const [creating, setCreating] = useState(false)
  const [csv, setCsv] = useState(false)
  const folders = useLiveQuery(() => db.folders.toArray(), []) ?? []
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

  const shown = folders.filter((f) => tab === 'all' || f.lang === tab)
  const stat = (id: ID) => {
    const c = counts[id] ?? { words: 0, stars: 0 }
    return { sets: sets.filter((s) => s.folderId === id).length, words: c.words, stars: c.stars }
  }

  return (
    <>
      <Header title="단어장" />
      <div className="max-w-4xl mx-auto px-5 sm:px-6 py-6 sm:py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Seg
            value={tab}
            onChange={setTab}
            options={[
              { v: 'all', label: '전체' },
              { v: 'es', label: '스페인어(ES)' },
              { v: 'en', label: '영어(EN)' },
            ]}
          />
          <div className="flex items-center gap-2">
            <Btn small onClick={() => setCreating(true)}>
              <FolderPlus size={15} strokeWidth={1.5} />
              <span>폴더 만들기</span>
            </Btn>
            <Btn small onClick={() => setCsv(true)}>
              <Upload size={15} strokeWidth={1.5} />
              <span>CSV 업로드</span>
            </Btn>
          </div>
        </div>

        {shown.length === 0 ? (
          <EmptyState pose="cards" className="py-12">
            폴더가 없습니다. 폴더를 만들거나 CSV를 업로드하세요.
          </EmptyState>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {shown.map((f) => {
              const st = stat(f.id!)
              return (
                <button
                  key={f.id}
                  onClick={() => go({ n: 'folder', id: f.id! })}
                  className="group text-left rounded-2xl border border-black/[0.06] bg-white shadow-sm p-5 transition-all duration-150 hover:bg-zinc-50/70 hover:border-black/[0.1] hover:shadow active:scale-[0.995]"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-[12px] font-semibold tracking-wider px-2 py-0.5 rounded-md bg-accent-soft text-accent-ink shrink-0">
                      {f.lang.toUpperCase()}
                    </span>
                    <span className="font-semibold text-[18px] tracking-tight text-ink truncate">{f.name}</span>
                    <ChevronRight size={16} strokeWidth={1.5} className="ml-auto text-zinc-300 group-hover:text-sub transition-colors shrink-0" />
                  </div>
                  <div className="mt-4 pt-3.5 border-t border-black/[0.04] flex items-center gap-5 text-[14px] text-sub tabular-nums">
                    <span>세트 <b className="font-semibold text-ink ml-0.5">{st.sets}</b></span>
                    <span>단어 <b className="font-semibold text-ink ml-0.5">{st.words}</b></span>
                    <span className="inline-flex items-center gap-1">
                      <Star size={13} strokeWidth={1.5} className={st.stars > 0 ? 'text-amber-500 fill-amber-500' : 'text-zinc-300'} />
                      <b className="font-semibold text-ink">{st.stars}</b>
                    </span>
                  </div>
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
  const [name, setName] = useState('')
  const [lang, setLang] = useState<Lang>(defaultLang)
  const save = async () => {
    if (!name.trim()) return
    onDone(await db.folders.add({ name: name.trim(), lang, createdAt: Date.now() }))
  }
  return (
    <Modal title="폴더 만들기" onClose={onClose}>
      <Field label="폴더 이름 (교재·주제)">
        <input autoFocus className={inputCls} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
      </Field>
      <div className="mb-5">
        <Seg value={lang} onChange={setLang} options={[{ v: 'es', label: '스페인어(ES)' }, { v: 'en', label: '영어(EN)' }]} />
      </div>
      <Btn primary className="w-full" onClick={save}>만들기</Btn>
    </Modal>
  )
}
