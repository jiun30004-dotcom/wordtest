import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { FileText, Pencil, PenLine, Plus, Star, Trash2, Volume2 } from 'lucide-react'
import { db, isWeak, useSettings } from '../db'
import { speak } from '../lib/tts'
import { startQuiz } from '../lib/quiz'
import type { Mode, Word } from '../types'
import { Btn, Header, Seg, inputCls } from '../components/ui'
import type { Route } from '../App'

type Filter = 'all' | 'star' | 'weak'

export default function SetPage({ id, go }: { id: number; go: (r: Route) => void }) {
  const set = useLiveQuery(() => db.sets.get(id), [id])
  const words = useLiveQuery(() => db.words.where('setId').equals(id).sortBy('createdAt'), [id]) ?? []
  const folder = useLiveQuery(() => (set ? db.folders.get(set.folderId) : undefined), [set])
  const settings = useSettings()
  const [filter, setFilter] = useState<Filter>('all')
  const [editing, setEditing] = useState<number | null>(null)

  if (!set || !folder) return <Header title="…" onBack={() => go({ n: 'home' })} />

  const list = words.filter((w) => (filter === 'star' ? w.starred : filter === 'weak' ? isWeak(w) : true))
  const start = async (mode: Mode) => {
    if (!list.length) return alert('해당하는 단어가 없습니다.')
    const label = filter === 'star' ? ' (별표)' : filter === 'weak' ? ' (취약)' : ''
    await startQuiz({ wordIds: list.map((w) => w.id!), title: `${set.name}${label}`, mode })
    go({ n: 'quiz' })
  }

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
            onClick={() => {
              const n = prompt('세트 이름', set.name)
              if (n?.trim()) db.sets.update(id, { name: n.trim() })
            }}
          >
            <Pencil size={15} strokeWidth={1.5} />
            <span>이름</span>
          </Btn>
        }
      />

      <div className="max-w-4xl mx-auto px-5 sm:px-6 py-6 sm:py-8 space-y-6">
        <div className="grid grid-cols-3 gap-3">
          <Btn primary className="h-auto py-3.5 px-4 rounded-xl" onClick={() => start('sheet')}>
            <FileText size={16} strokeWidth={1.5} />
            <span>시험지</span>
          </Btn>
          <Btn primary className="h-auto py-3.5 px-4 rounded-xl" onClick={() => start('focus')}>
            <PenLine size={16} strokeWidth={1.5} />
            <span>집중 쓰기</span>
          </Btn>
          <Btn primary className="h-auto py-3.5 px-4 rounded-xl" onClick={() => start('tts')}>
            <Volume2 size={16} strokeWidth={1.5} />
            <span>TTS 받아쓰기</span>
          </Btn>
        </div>

        <div>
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
        </div>

        <div className="flex flex-col gap-2.5">
          {list.map((w) =>
            editing === w.id ? (
              <EditCard key={w.id} w={w} onDone={() => setEditing(null)} />
            ) : (
              <div
                key={w.id}
                className="rounded-2xl border border-black/[0.06] bg-white shadow-sm flex items-stretch min-h-[68px] transition-colors hover:border-black/[0.1]"
              >
                <div className="flex-1 flex items-center px-5 py-4 pr-3 font-medium text-[15px] text-ink break-words min-w-0">
                  {w.foreign}
                </div>
                <div className="w-px bg-black/[0.06] my-3.5 shrink-0" />
                <div className="flex-1 flex items-center px-5 py-4 pr-3 text-[15px] text-zinc-600 break-words min-w-0">
                  {w.korean}
                </div>
                <div className="flex items-center gap-0.5 pr-2.5 shrink-0">
                  {w.wrongCount > 0 && (
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md mr-1 tabular-nums ${isWeak(w) ? 'bg-red-50 text-bad' : 'bg-[#F1F3F5] text-sub'}`}>
                      오답 {w.wrongCount}
                    </span>
                  )}
                  <button
                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-sub hover:bg-black/[0.04] transition-colors"
                    title="별표"
                    aria-label="별표"
                    onClick={() => db.words.update(w.id!, { starred: w.starred ? 0 : 1 })}
                  >
                    <Star size={16} strokeWidth={1.5} className={w.starred ? 'text-amber-500 fill-amber-500' : 'text-zinc-300'} />
                  </button>
                  <button
                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-sub hover:text-ink hover:bg-black/[0.04] transition-colors"
                    title="발음"
                    aria-label="발음"
                    onClick={() => speak(w.foreign, w.lang, settings.enVoice)}
                  >
                    <Volume2 size={16} strokeWidth={1.5} />
                  </button>
                  <button
                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-sub hover:text-ink hover:bg-black/[0.04] transition-colors"
                    title="수정"
                    aria-label="수정"
                    onClick={() => setEditing(w.id!)}
                  >
                    <Pencil size={15} strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            ),
          )}
          {list.length === 0 && (
            <div className="text-center text-sm text-sub py-14 bg-white/70 border border-dashed border-black/[0.1] rounded-2xl">
              표시할 단어가 없습니다.
            </div>
          )}
          <QuickAdd set={set} lang={folder.lang} />
        </div>
      </div>
    </>
  )
}

function EditCard({ w, onDone }: { w: Word; onDone: () => void }) {
  const [f, setF] = useState(w.foreign)
  const [k, setK] = useState(w.korean)
  const save = async () => {
    if (f.trim() && k.trim()) await db.words.update(w.id!, { foreign: f.trim(), korean: k.trim() })
    onDone()
  }
  return (
    <div className="rounded-2xl border border-ink/20 bg-white shadow-sm p-4 flex flex-col gap-3">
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

function QuickAdd({ set, lang }: { set: { id?: number; folderId: number }; lang: 'es' | 'en' }) {
  const [f, setF] = useState('')
  const [k, setK] = useState('')
  const fr = useRef<HTMLInputElement>(null)
  const add = async () => {
    if (!f.trim() || !k.trim()) return
    await db.words.add({ setId: set.id!, folderId: set.folderId, lang, foreign: f.trim(), korean: k.trim(), starred: 0, wrongCount: 0, correctCount: 0, createdAt: Date.now() })
    setF(''); setK(''); fr.current?.focus()
  }
  return (
    <div className="rounded-2xl border border-dashed border-black/[0.12] bg-white/70 p-2.5 flex items-center gap-2 transition-colors focus-within:border-ink/30 focus-within:bg-white mt-1">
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
