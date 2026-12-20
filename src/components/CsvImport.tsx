import { useLiveQuery } from 'dexie-react-hooks'
import { importWords, planImport } from '../lib/wordTransfer'
import { useState } from 'react'
import { db } from '../db'
import { parseCsv, readCsvFile, type CsvRow } from '../lib/csv'

interface FileResult { name: string; base: string; rows: CsvRow[]; error?: string }

/** 파일 하나면 그 이름, 여러 개면 공통 앞부분(예: 01-01.몸, 01-02.얼굴 → 01), 없으면 기본값 */
function defaultFolderName(bases: string[]): string {
  if (bases.length === 1) return bases[0]
  let p = bases[0] ?? ''
  for (const b of bases) while (!b.startsWith(p)) p = p.slice(0, -1)
  // 단어 중간에서 잘리지 않게 마지막 구분자(공백 . _ - ·)까지만 사용
  if (!bases.every((b) => b === p || /[\s._\-·]/.test(b[p.length] ?? ''))) p = p.replace(/[^\s._\-·]*$/, '')
  p = p.replace(/[\s._\-·]+$/, '')
  return p.length >= 2 ? p : '가져온 단어'
}
import type { Folder, ID, Lang } from '../types'
import { Btn, Field, Modal, Seg, inputCls } from './ui'

export default function CsvImport({ folders, presetFolderId, defaultLang, onClose, onDone }: {
  folders: Folder[]; presetFolderId?: ID; defaultLang: Lang; onClose: () => void; onDone: (folderId: ID) => void
}) {
  const [files, setFiles] = useState<FileResult[]>([])
  const [target, setTarget] = useState<string>(presetFolderId ? String(presetFolderId) : 'new')
  const [newName, setNewName] = useState('')
  const [lang, setLang] = useState<Lang>(defaultLang)
  const [busy, setBusy] = useState(false)

  // 파일마다 세트 하나 (unit 열이 있으면 그 값으로 나눔). 같은 이름 세트는 합침
  const ok = files.filter((f) => f.rows.length)
  const [keep, setKeep] = useState(false)
  const language = folders.find(f => f.id === target)?.lang ?? lang
  const saved = useLiveQuery(async () => ({
    target, words: target === 'new' ? [] : await db.words.where('folderId').equals(target).toArray(),
  }), [target])
  const input = ok.flatMap((f, file) => f.rows.map((r) => ({ ...r, file, setName: r.unit || f.base })))
  const { accepted: rows, counts } = planImport(input, saved?.words ?? [], language, keep)
  const units = new Map<string, number>()
  rows.forEach((r) => units.set(r.setName, (units.get(r.setName) ?? 0) + 1))
  const exCount = rows.filter((r) => r.example).length

  const pick = async (list: FileList | null) => {
    if (!list?.length) return
    const res = await Promise.all([...list].map(async (f): Promise<FileResult> => {
      const { rows, error } = parseCsv(await readCsvFile(f))
      return { name: f.name, base: f.name.replace(/\.[^.]+$/, '') || '가져온 단어', rows, error }
    }))
    res.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }))
    setFiles(res)
    if (!newName) setNewName(defaultFolderName(res.map((f) => f.base)))
  }

  const run = async () => {
    setBusy(true)
    try {
      const folderId = await importWords(input, target, newName, language, keep)
      if (folderId) onDone(folderId)
      else alert('모두 중복되어 추가할 단어가 없습니다.')
    } catch (e: any) {
      alert('가져오기에 실패했습니다: ' + (e?.message ?? e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="CSV 업로드" onClose={onClose}>
      <p className="text-xs text-sub mb-4 leading-relaxed">
        여러 파일을 한 번에 고르면 파일마다 세트가 하나씩 만들어집니다. 필수 컬럼 <b className="text-ink font-medium">foreign</b>(외국어), <b className="text-ink font-medium">korean</b>(뜻). 선택 컬럼 <b className="text-ink font-medium">unit</b>(세트명)이 있으면 여러 세트로 자동 분할되고, <b className="text-ink font-medium">example</b>(예문)·<b className="text-ink font-medium">example_ko</b>(예문 해석)는 단어와 함께 저장됩니다. 헤더 없이 <i>단어, 뜻, 예문, 예문 해석</i> 순서여도 됩니다.
      </p>
      <input
        type="file"
        accept=".csv,.tsv,.txt,text/csv"
        multiple
        onChange={(e) => pick(e.target.files)}
        className="block w-full text-sm text-sub mb-4 file:mr-3 file:h-10 file:px-4 file:rounded-xl file:border file:border-black/[0.08] file:bg-white file:text-ink file:font-medium file:shadow-sm hover:file:bg-zinc-50 file:transition-colors file:cursor-pointer"
      />
      {files.some((f) => f.error) && (
        <ul className="text-bad text-sm mb-3 space-y-0.5">
          {files.filter((f) => f.error).map((f) => <li key={f.name}>{f.name}: {f.error}</li>)}
        </ul>
      )}
      {input.length > 0 && (
        <>
          <div className="rounded-xl bg-[#F1F3F5] p-3.5 text-sm text-ink mb-4">
            <div className="font-medium tabular-nums">
              {ok.length > 1 && `파일 ${ok.length}개 · `}단어 {rows.length}개 · 세트 {units.size}개{exCount > 0 && ` · 예문 ${exCount}개`}
            </div>
            <ul className="mt-2 space-y-0.5 text-xs">
              {rows.slice(0, 3).map((r, k) => (
                <li key={k} className="truncate"><b className="font-medium">{r.foreign}</b> <span className="text-sub">— {r.korean}</span></li>
              ))}
            </ul>
            <div className="mt-2.5 text-xs font-medium text-sub">세트</div>
            <ul className="mt-1 text-sub text-xs max-h-32 overflow-auto space-y-0.5 tabular-nums">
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
          <div className="mb-4 text-sm space-y-2">
            <p>중복 · 기존 폴더 {counts.folder}개 · 파일 내부 {counts.within}개 · 파일 간 {counts.across}개</p>
            <p className="text-xs text-sub">같은 언어에서 단어와 뜻이 같으면 예문이 달라도 중복입니다. 대소문자와 연속 공백은 구분하지 않습니다.</p>
            <Seg value={keep ? 'all' : 'skip'} onChange={v => setKeep(v === 'all')}
              options={[{ v: 'skip', label: '중복 건너뛰기' }, { v: 'all', label: '모두 가져오기' }]} />
          </div>
          <Btn primary className="w-full" disabled={busy || !rows.length || saved?.target !== target} onClick={run}>{rows.length}개 가져오기</Btn>
        </>
      )}
    </Modal>
  )
}
