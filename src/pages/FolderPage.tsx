import { useState, useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Pencil, Plus, Star, Trash2, Upload } from 'lucide-react'
import { db, deleteFolder, deleteSet } from '../db'
import { startQuiz } from '../lib/quiz'
import type { ID, Mode } from '../types'
import { Btn, Field, Header, Modal, inputCls } from '../components/ui'
import TestLauncher from '../components/TestLauncher'
import CsvImport from '../components/CsvImport'
import type { Route } from '../App'

export default function FolderPage({ id, go }: { id: ID; go: (r: Route) => void }) {
  // 없으면 null (다른 기기에서 삭제된 경우), 불러오는 중이면 undefined
  const folder = useLiveQuery(async () => (await db.folders.get(id)) ?? null, [id])
  const sets = useLiveQuery(() => db.sets.where('folderId').equals(id).toArray(), [id]) ?? []
  const words = useLiveQuery(() => db.words.where('folderId').equals(id).toArray(), [id]) ?? []
  const [addSet, setAddSet] = useState(false)
  const [csv, setCsv] = useState(false)
  const [setName, setSetName] = useState('')
  const allFolders = useLiveQuery(() => db.folders.toArray(), []) ?? []
  useEffect(() => { if (folder === null) go({ n: 'home' }) }, [folder])

  if (!folder) return <Header title="…" onBack={() => go({ n: 'home' })} />

  const stars = words.filter((w) => w.starred)
  const run = async (list: typeof words, label: string, mode: Mode) => {
    if (!list.length) return alert('해당하는 단어가 없습니다.')
    await startQuiz({ wordIds: list.map((w) => w.id!), title: `${folder.name} · ${label}`, mode, back: { n: 'folder', id } })
    go({ n: 'quiz' })
  }
  const study = (ws: typeof words, label: string) => go({ n: 'study', ids: ws.map((w) => w.id!), title: `${folder.name} · ${label}`, back: { n: 'folder', id } })
  const rename = async () => {
    const n = prompt('폴더 이름', folder.name)
    if (n?.trim()) db.folders.update(id, { name: n.trim() })
  }
  const remove = async () => {
    if (confirm(`'${folder.name}' 폴더와 안의 모든 세트·단어를 삭제할까요?`)) { await deleteFolder(id); go({ n: 'home' }) }
  }

  return (
    <>
      <Header
        title={folder.name}
        sub={
          <>
            <span>{folder.lang === 'es' ? '스페인어' : '영어'}</span>
            <span className="text-zinc-300">·</span>
            <span className="tabular-nums">세트 {sets.length}</span>
            <span className="text-zinc-300">·</span>
            <span className="tabular-nums">단어 {words.length}</span>
            <span className="text-zinc-300">·</span>
            <span className="inline-flex items-center gap-0.5 tabular-nums">
              <Star size={11} strokeWidth={1.5} className={stars.length > 0 ? 'text-amber-500 fill-amber-500' : 'text-zinc-300'} />
              {stars.length}
            </span>
          </>
        }
        onBack={() => go({ n: 'home' })}
        right={
          <>
            <Btn small ghost onClick={rename}>
              <Pencil size={15} strokeWidth={1.5} />
              <span>이름</span>
            </Btn>
            <Btn small ghost danger onClick={remove}>
              <Trash2 size={15} strokeWidth={1.5} />
              <span>삭제</span>
            </Btn>
          </>
        }
      />

      <div className="max-w-4xl mx-auto px-5 sm:px-6 py-6 sm:py-8 space-y-8">
        <TestLauncher words={words} allLabel="폴더 전체 시험" onRun={run} onStudy={study} />

        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[17px] font-semibold tracking-tight text-ink">
              세트 <span className="text-sub font-normal ml-1 tabular-nums">{sets.length}</span>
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

          {sets.length === 0 ? (
            <div className="text-center text-sm text-sub py-14 bg-white/70 border border-dashed border-black/[0.1] rounded-2xl">
              세트가 없습니다.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {sets.map((s) => {
                const ws = words.filter((w) => w.setId === s.id)
                const starredCount = ws.filter((w) => w.starred).length
                return (
                  <div
                    key={s.id}
                    className="group rounded-2xl border border-black/[0.06] bg-white shadow-sm px-5 py-4 flex items-center gap-4 cursor-pointer transition-all duration-150 hover:bg-zinc-50/80 hover:border-black/[0.1] hover:shadow active:scale-[0.998]"
                    onClick={() => go({ n: 'set', id: s.id! })}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[17px] tracking-tight text-ink truncate">{s.name}</div>
                      <div className="mt-1 flex items-center gap-2.5 text-xs text-sub tabular-nums">
                        <span>단어 <b className="font-medium text-ink">{ws.length}</b></span>
                        <span className="text-zinc-300">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Star size={12} strokeWidth={1.5} className={starredCount > 0 ? 'text-amber-500 fill-amber-500' : 'text-zinc-300'} />
                          <b className="font-medium text-ink">{starredCount}</b>
                        </span>
                      </div>
                    </div>
                    <button
                      className="ml-auto w-9 h-9 rounded-lg inline-flex items-center justify-center text-zinc-400 hover:text-bad hover:bg-red-50 transition-all shrink-0"
                      title="세트 삭제"
                      aria-label="세트 삭제"
                      onClick={async (e) => { e.stopPropagation(); if (confirm(`'${s.name}' 세트를 삭제할까요?`)) deleteSet(s.id!) }}
                    >
                      <Trash2 size={16} strokeWidth={1.5} />
                    </button>
                  </div>
                )
              })}
            </div>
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
