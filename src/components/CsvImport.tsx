import { useState } from 'react'
import { db } from '../db'
import { parseCsv, readCsvFile, type CsvRow } from '../lib/csv'
import type { Folder, Lang } from '../types'
import { Btn, Field, Modal, Seg, inputCls } from './ui'

export default function CsvImport({ folders, presetFolderId, defaultLang, onClose, onDone }: {
  folders: Folder[]; presetFolderId?: number; defaultLang: Lang; onClose: () => void; onDone: (folderId: number) => void
}) {
  const [rows, setRows] = useState<CsvRow[]>([])
  const [fileName, setFileName] = useState('')
  const [err, setErr] = useState('')
  const [target, setTarget] = useState<string>(presetFolderId ? String(presetFolderId) : 'new')
  const [newName, setNewName] = useState('')
  const [lang, setLang] = useState<Lang>(defaultLang)
  const [busy, setBusy] = useState(false)

  const base = fileName.replace(/\.[^.]+$/, '') || '가져온 단어'
  const units = new Map<string, number>()
  rows.forEach((r) => units.set(r.unit || base, (units.get(r.unit || base) ?? 0) + 1))

  const pick = async (f?: File) => {
    if (!f) return
    setFileName(f.name)
    const { rows, error } = parseCsv(await readCsvFile(f))
    setRows(rows)
    setErr(error ?? '')
    if (!newName) setNewName(f.name.replace(/\.[^.]+$/, ''))
  }

  const run = async () => {
    setBusy(true)
    const now = Date.now()
    let folderId: number
    let fl: Lang = lang
    if (target === 'new') folderId = await db.folders.add({ name: newName.trim() || base, lang, createdAt: now })
    else { folderId = Number(target); fl = folders.find((f) => f.id === folderId)!.lang }
    const setIds = new Map<string, number>()
    for (const name of units.keys()) setIds.set(name, await db.sets.add({ folderId, name, createdAt: now }))
    await db.words.bulkAdd(rows.map((r, k) => ({
      setId: setIds.get(r.unit || base)!, folderId, lang: fl, foreign: r.foreign, korean: r.korean,
      starred: 0 as const, wrongCount: 0, correctCount: 0, createdAt: now + k,
    })))
    setBusy(false)
    onDone(folderId)
  }

  return (
    <Modal title="CSV 업로드" onClose={onClose}>
      <p className="text-xs text-sub mb-3 leading-relaxed">
        필수 컬럼 <b>foreign</b>(외국어), <b>korean</b>(뜻). 선택 컬럼 <b>unit</b>(세트명)이 있으면 하나의 CSV가 폴더 안의 여러 세트로 자동 분할됩니다.
      </p>
      <input type="file" accept=".csv,.tsv,.txt,text/csv" onChange={(e) => pick(e.target.files?.[0])} className="block w-full text-sm mb-3 file:mr-3 file:h-10 file:px-4 file:rounded-lg file:border file:border-line file:bg-white" />
      {err && <div className="text-bad text-sm mb-3">{err}</div>}
      {rows.length > 0 && (
        <>
          <div className="rounded-lg bg-surface p-3 text-sm mb-3">
            단어 {rows.length}개 · 세트 {units.size}개
            <ul className="mt-1 text-sub text-xs max-h-24 overflow-auto">
              {[...units].map(([n, c]) => <li key={n}>{n} ({c})</li>)}
            </ul>
          </div>
          <Field label="저장할 폴더">
            <select className={inputCls} value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="new">+ 새 폴더 만들기</option>
              {folders.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.lang.toUpperCase()})</option>)}
            </select>
          </Field>
          {target === 'new' && (
            <>
              <Field label="새 폴더 이름"><input className={inputCls} value={newName} onChange={(e) => setNewName(e.target.value)} /></Field>
              <div className="mb-3"><Seg value={lang} onChange={setLang} options={[{ v: 'es', label: '스페인어(ES)' }, { v: 'en', label: '영어(EN)' }]} /></div>
            </>
          )}
          <Btn primary className="w-full" disabled={busy} onClick={run}>가져오기</Btn>
        </>
      )}
    </Modal>
  )
}
