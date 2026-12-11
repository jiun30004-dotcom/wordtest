import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertCircle, Pencil, Play, Plus, Star, Trash2, Upload } from 'lucide-react'
import { db, deleteFolder, deleteSet, isWeak } from '../db'
import { startQuiz } from '../lib/quiz'
import type { Mode } from '../types'
import { Btn, Field, Header, Modal, Seg, inputCls } from '../components/ui'
import CsvImport from '../components/CsvImport'
import type { Route } from '../App'

export default function FolderPage({ id, go }: { id: number; go: (r: Route) => void }) {
  const folder = useLiveQuery(() => db.folders.get(id), [id])
  const sets = useLiveQuery(() => db.sets.where('folderId').equals(id).toArray(), [id]) ?? []
  const words = useLiveQuery(() => db.words.where('folderId').equals(id).toArray(), [id]) ?? []
  const [mode, setMode] = useState<Mode>('sheet')
  const [addSet, setAddSet] = useState(false)
  const [csv, setCsv] = useState(false)
  const [setName, setSetName] = useState('')
  const allFolders = useLiveQuery(() => db.folders.toArray(), []) ?? []

  if (!folder) return <Header title="…" onBack={() => go({ n: 'home' })} />

  const stars = words.filter((w) => w.starred)
  const weak = words.filter(isWeak)
  const run = async (list: typeof words, label: string) => {
    if (!list.length) return alert('해당하는 단어가 없습니다.')
    await startQuiz({ wordIds: list.map((w) => w.id!), title: `${folder.name} · ${label}`, mode })
    go({ n: 'quiz' })
  }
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
        <section className="rounded-2xl border border-black/[0.06] bg-white shadow-sm p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <span className="text-sm font-medium text-sub">시험 모드</span>
            <Seg
              value={mode}
              onChange={setMode}
              options={[
                { v: 'sheet', label: '시험지' },
                { v: 'focus', label: '집중 쓰기' },
                { v: 'tts', label: 'TTS 받아쓰기' },
              ]}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Btn primary className="h-auto py-3.5 px-5 rounded-xl justify-between" onClick={() => run(words, '전체 시험')}>
              <span className="inline-flex items-center gap-2">
                <Play size={16} strokeWidth={1.5} />
                <span>폴더 전체 시험</span>
              </span>
              <span className="text-xs px-2 py-0.5 rounded-md bg-white/15 text-white/90 tabular-nums">{words.length}</span>
            </Btn>
            <Btn className="h-auto py-3.5 px-5 rounded-xl justify-between" onClick={() => run(stars, '별표 시험')}>
              <span className="inline-flex items-center gap-2">
                <Star size={16} strokeWidth={1.5} className="text-amber-500" />
                <span>별표 단어 시험</span>
              </span>
              <span className="text-xs px-2 py-0.5 rounded-md bg-[#F1F3F5] text-sub tabular-nums">{stars.length}</span>
            </Btn>
            <Btn className="h-auto py-3.5 px-5 rounded-xl justify-between" onClick={() => run(weak, '취약 단어 시험')}>
              <span className="inline-flex items-center gap-2">
                <AlertCircle size={16} strokeWidth={1.5} className="text-sub" />
                <span>취약 단어 시험</span>
              </span>
              <span className="text-xs px-2 py-0.5 rounded-md bg-[#F1F3F5] text-sub tabular-nums">{weak.length}</span>
            </Btn>
          </div>
          <div className="text-xs text-sub mt-3.5">취약 단어 = 오답 2회 이상</div>
        </section>

        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[15px] font-semibold tracking-tight text-ink">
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
                      <div className="font-semibold text-[15px] tracking-tight text-ink truncate">{s.name}</div>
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
                      className="ml-auto w-9 h-9 rounded-lg inline-flex items-center justify-center text-zinc-300 sm:opacity-60 group-hover:opacity-100 hover:text-bad hover:bg-red-50 transition-all shrink-0"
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
