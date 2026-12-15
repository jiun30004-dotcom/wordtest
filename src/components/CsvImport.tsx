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
  const exCount = rows.filter((r) => r.example).length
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
      ...(r.example ? { example: r.example } : {}), ...(r.exampleKo ? { exampleKo: r.exampleKo } : {}),
      starred: 0 as const, wrongCount: 0, correctCount: 0, createdAt: now + k,
    })))
    setBusy(false)
    onDone(folderId)
  }

  return (
    <Modal title="CSV 업로드" onClose={onClose}>
      <p className="text-xs text-sub mb-4 leading-relaxed">
        필수 컬럼 <b className="text-ink font-medium">foreign</b>(외국어), <b className="text-ink font-medium">korean</b>(뜻). 선택 컬럼 <b className="text-ink font-medium">unit</b>(세트명)이 있으면 여러 세트로 자동 분할되고, <b className="text-ink font-medium">example</b>(예문)·<b className="text-ink font-medium">example_ko</b>(예문 해석)는 단어와 함께 저장됩니다. 헤더 없이 <i>단어, 뜻, 예문, 예문 해석</i> 순서여도 됩니다.
      </p>
      <input
        type="file"
        accept=".csv,.tsv,.txt,text/csv"
        onChange={(e) => pick(e.target.files?.[0])}
        className="block w-full text-sm text-sub mb-4 file:mr-3 file:h-10 file:px-4 file:rounded-xl file:border file:border-black/[0.08] file:bg-white file:text-ink file:font-medium file:shadow-sm hover:file:bg-zinc-50 file:transition-colors file:cursor-pointer"
      />
      {err && <div className="text-bad text-sm mb-3">{err}</div>}
      {rows.length > 0 && (
        <>
          <div className="rounded-xl bg-[#F1F3F5] p-3.5 text-sm text-ink mb-4">
            <div className="font-medium tabular-nums">단어 {rows.length}개 · 세트 {units.size}개{exCount > 0 && ` · 예문 ${exCount}개`}</div>
            <ul className="mt-2 space-y-0.5 text-xs">
              {rows.slice(0, 3).map((r, k) => (
                <li key={k} className="truncate"><b className="font-medium">{r.foreign}</b> <span className="text-sub">— {r.korean}</span></li>
              ))}
            </ul>
            <div className="mt-2.5 text-xs font-medium text-sub">세트</div>
            <ul className="mt-1 text-sub text-xs max-h-24 overflow-auto space-y-0.5 tabular-nums">
              {[...units].map(([n, c]) => <li key={n}>{n} ({c})</li>)}
            </ul>
          </div>
          <Field label="저장할 폴더">
            <select className={inputCls} value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="new">새 폴더 만들기</option>
              {folders.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.lang.toUpperCase()})</option>)}
            </select>
          </Field>
          {target === 'new' && (
            <>
              <Field label="새 폴더 이름"><input className={inputCls} value={newName} onChange={(e) => setNewName(e.target.value)} /></Field>
              <div className="mb-4"><Seg value={lang} onChange={setLang} options={[{ v: 'es', label: '스페인어(ES)' }, { v: 'en', label: '영어(EN)' }]} /></div>
            </>
          )}
          <Btn primary className="w-full" disabled={busy} onClick={run}>가져오기</Btn>
        </>
      )}
    </Modal>
  )
}
