import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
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
      <Header title={folder.name} sub={`${folder.lang === 'es' ? '스페인어' : '영어'} · 세트 ${sets.length} · 단어 ${words.length} · ★ ${stars.length}`} onBack={() => go({ n: 'home' })}
        right={<><Btn small onClick={rename}>이름</Btn><Btn small onClick={remove}>삭제</Btn></>} />
      <div className="max-w-4xl mx-auto px-4 py-4">
        <div className="rounded-xl border border-line bg-surface p-4 mb-5">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="text-sm text-sub">시험 모드</span>
            <Seg value={mode} onChange={setMode} options={[{ v: 'sheet', label: '시험지' }, { v: 'focus', label: '집중 쓰기' }, { v: 'tts', label: 'TTS 받아쓰기' }]} />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <Btn primary onClick={() => run(words, '전체 시험')}>폴더 전체 시험 ({words.length})</Btn>
            <Btn onClick={() => run(stars, '별표 시험')}>★ 별표 단어 시험 ({stars.length})</Btn>
            <Btn onClick={() => run(weak, '취약 단어 시험')}>취약 단어 시험 ({weak.length})</Btn>
          </div>
          <div className="text-xs text-sub mt-2">취약 단어 = 오답 2회 이상</div>
        </div>

        <div className="flex items-center mb-3">
          <h2 className="font-semibold">세트</h2>
          <div className="ml-auto flex gap-2">
            <Btn small onClick={() => setAddSet(true)}>+ 세트 추가</Btn>
            <Btn small onClick={() => setCsv(true)}>+ CSV 업로드</Btn>
          </div>
        </div>
        {sets.length === 0 && <div className="text-center text-sub py-10 border border-dashed border-line rounded-xl">세트가 없습니다.</div>}
        <div className="grid gap-3 sm:grid-cols-2">
          {sets.map((s) => {
            const ws = words.filter((w) => w.setId === s.id)
            return (
              <div key={s.id} className="rounded-xl border border-line p-4 flex items-center gap-3 active:bg-surface" onClick={() => go({ n: 'set', id: s.id! })}>
                <div className="min-w-0">
                  <div className="font-medium truncate">{s.name}</div>
                  <div className="text-sm text-sub">단어 {ws.length} · ★ {ws.filter((w) => w.starred).length}</div>
                </div>
                <button className="ml-auto w-9 h-9 text-sub" title="세트 삭제"
                  onClick={async (e) => { e.stopPropagation(); if (confirm(`'${s.name}' 세트를 삭제할까요?`)) deleteSet(s.id!) }}>🗑</button>
              </div>
            )
          })}
        </div>
      </div>
      {addSet && (
        <Modal title="세트 추가" onClose={() => setAddSet(false)}>
          <Field label="세트 이름"><input autoFocus className={inputCls} value={setName} onChange={(e) => setSetName(e.target.value)} /></Field>
          <Btn primary className="w-full" onClick={async () => {
            if (!setName.trim()) return
            const sid = await db.sets.add({ folderId: id, name: setName.trim(), createdAt: Date.now() })
            setSetName(''); setAddSet(false); go({ n: 'set', id: sid })
          }}>추가</Btn>
        </Modal>
      )}
      {csv && <CsvImport folders={allFolders} presetFolderId={id} defaultLang={folder.lang} onClose={() => setCsv(false)} onDone={() => setCsv(false)} />}
    </>
  )
}
