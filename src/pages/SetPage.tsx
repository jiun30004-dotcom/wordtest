import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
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
      <Header title={set.name} sub={`${folder.name} · 단어 ${words.length}`} onBack={() => go({ n: 'folder', id: folder.id! })}
        right={<Btn small onClick={() => { const n = prompt('세트 이름', set.name); if (n?.trim()) db.sets.update(id, { name: n.trim() }) }}>이름</Btn>} />
      <div className="max-w-3xl mx-auto px-4 py-4">
        <div className="grid grid-cols-3 gap-2 mb-4">
          <Btn primary onClick={() => start('sheet')}>시험지</Btn>
          <Btn primary onClick={() => start('focus')}>집중 쓰기</Btn>
          <Btn primary onClick={() => start('tts')}>TTS 받아쓰기</Btn>
        </div>
        <div className="mb-4">
          <Seg value={filter} onChange={setFilter} options={[
            { v: 'all', label: `전체 ${words.length}` },
            { v: 'star', label: `별표만(★) ${words.filter((w) => w.starred).length}` },
            { v: 'weak', label: `취약 단어 ${words.filter(isWeak).length}` },
          ]} />
        </div>

        <div className="flex flex-col gap-2">
          {list.map((w) =>
            editing === w.id ? (
              <EditCard key={w.id} w={w} onDone={() => setEditing(null)} />
            ) : (
              <div key={w.id} className="relative rounded-xl border border-line bg-white flex items-stretch min-h-[64px]">
                <div className="flex-1 flex items-center px-4 py-3 pr-2 font-medium break-words min-w-0">{w.foreign}</div>
                <div className="w-px bg-line my-3" />
                <div className="flex-1 flex items-center px-4 py-3 pr-28 text-neutral-700 break-words min-w-0">{w.korean}</div>
                <div className="absolute top-1 right-1 flex items-center">
                  {w.wrongCount > 0 && <span className={`text-[11px] mr-1 ${isWeak(w) ? 'text-bad' : 'text-sub'}`}>오답 {w.wrongCount}</span>}
                  <button className={`w-9 h-9 text-lg ${w.starred ? 'text-ink' : 'text-neutral-300'}`} title="별표" onClick={() => db.words.update(w.id!, { starred: w.starred ? 0 : 1 })}>{w.starred ? '★' : '☆'}</button>
                  <button className="w-9 h-9" title="발음" onClick={() => speak(w.foreign, w.lang, settings.enVoice)}>🔊</button>
                  <button className="w-9 h-9" title="수정" onClick={() => setEditing(w.id!)}>✏️</button>
                </div>
              </div>
            ),
          )}
          {list.length === 0 && <div className="text-center text-sub py-10 border border-dashed border-line rounded-xl">표시할 단어가 없습니다.</div>}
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
    <div className="rounded-xl border border-ink p-3 flex flex-col gap-2">
      <input className={inputCls} value={f} onChange={(e) => setF(e.target.value)} placeholder="단어" autoCapitalize="off" />
      <input className={inputCls} value={k} onChange={(e) => setK(e.target.value)} placeholder="뜻" onKeyDown={(e) => e.key === 'Enter' && save()} />
      <div className="flex gap-2">
        <Btn small onClick={async () => { if (confirm('이 단어를 삭제할까요?')) { await db.words.delete(w.id!); onDone() } }}>삭제</Btn>
        <Btn small className="ml-auto" onClick={onDone}>취소</Btn>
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
    <div className="rounded-xl border border-dashed border-neutral-400 p-2 flex items-center gap-2">
      <input ref={fr} className="flex-1 min-w-0 h-11 px-3 rounded-lg bg-surface outline-none" placeholder="+ 단어 빠른 추가" value={f} onChange={(e) => setF(e.target.value)} autoCapitalize="off" autoCorrect="off"
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.parentElement?.querySelector<HTMLInputElement>('[data-k]')?.focus())} />
      <input data-k className="flex-1 min-w-0 h-11 px-3 rounded-lg bg-surface outline-none" placeholder="뜻" value={k} onChange={(e) => setK(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      <Btn small primary onClick={add}>추가</Btn>
    </div>
  )
}
