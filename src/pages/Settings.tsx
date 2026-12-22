import { useActionDialog } from '../components/ActionDialog'
import { checkBackup } from '../lib/backup'
import { FolderIcon } from '../components/Voku'
import { UpdateCard } from '../components/UpdateCard'
import { useEffect, useRef, useState } from 'react'
import type { Settings as SettingsT } from '../types'
import { Download, FolderPlus, Trash2, Upload } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, deleteAllData, exportAll, importAll, saveSettings, useSettings } from '../db'
import SyncCard from '../components/SyncCard'
import { seedSamples } from '../seed'
import { Btn, Header, Seg, inputCls } from '../components/ui'
import type { Route } from '../App'
import { setNavGuard } from '../lib/navGuard'

const Row = ({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) => (
  <div className="py-4">
    <div className="font-semibold text-base text-ink">{title}</div>
    {desc && <div className="text-xs text-sub mt-1 mb-3 leading-relaxed">{desc}</div>}
    <div className="mt-2.5">{children}</div>
  </div>
)

/** 아이패드 키보드가 올라오면 그만큼 위로 띄울 높이 */
function useKeyboardInset() {
  const [inset, setInset] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const on = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)))
    on()
    vv.addEventListener('resize', on)
    vv.addEventListener('scroll', on)
    return () => { vv.removeEventListener('resize', on); vv.removeEventListener('scroll', on) }
  }, [])
  return inset
}

export default function Settings({ go }: { go: (r: Route) => void }) {
  const { open, dialog } = useActionDialog()
  const saved = useSettings()
  const folders = useLiveQuery(() => db.folders.toArray(), []) ?? []
  const kb = useKeyboardInset()
  const [draft, setDraft] = useState<Partial<SettingsT>>({})
  const [msg, setMsg] = useState('')
  const st = { ...saved, ...draft }
  const set = (p: Partial<SettingsT>) => { setMsg(''); setDraft((d) => ({ ...d, ...p })) }
  const dirty = (Object.keys(draft) as (keyof SettingsT)[]).some(k => {
    if (k === 'cardFolders' && draft.cardFolders && saved.cardFolders) {
      const selected = new Set(draft.cardFolders)
      return selected.size !== saved.cardFolders.length || saved.cardFolders.some(id => !selected.has(id))
    }
    return draft[k] !== saved[k]
  })
  const doSave = async () => {
    const p = { ...draft }
    if (typeof p.nickname === 'string') p.nickname = p.nickname.trim()
    try { await saveSettings(p) }
    catch { setMsg('설정을 저장하지 못했어요. 다시 시도해 주세요.'); return }
    setDraft({})
    setMsg('저장했습니다.')
  }
  // 저장 안 한 변경이 있으면 탭 이동 전에 확인
  useEffect(() => {
    setNavGuard(dirty ? () => confirm('저장하지 않은 변경이 있어요. 그냥 나갈까요?') : null)
    return () => setNavGuard(null)
  }, [dirty])
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!msg) return
    const timer = setTimeout(() => setMsg(''), 4000)
    return () => clearTimeout(timer)
  }, [msg])
  const detailCount = () => db.kv.where('key').startsWith('entry:').count()

  const doExport = async () => {
    const data = await exportAll()
    const name = `wordtest-backup-${new Date().toISOString().slice(0, 10)}.json`
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' })
    const f = new File([blob], name, { type: 'application/json' })
    if (navigator.canShare?.({ files: [f] })) {
      try { await navigator.share({ files: [f], title: name }); setMsg('공유 시트로 내보냈습니다.'); return } catch { /* 취소 시 아래 다운로드로 */ }
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60000)
    setMsg('백업 파일 다운로드를 시작했습니다.')
  }
  const doImport = async (f?: File) => {
    if (!f) return
    try {
      const data = JSON.parse(await f.text())
      checkBackup(data)
      const history = data?.version >= 3 ? '복습 일정과 누계도 교체됩니다. ' +
        `이 기기의 상세 기록과 답안 ${await detailCount()}건을 백업의 ${data.version === 4 ? data.entries?.length : 0}건으로 교체합니다. 이 기기의 시험 기록 동기화가 꺼지며 대기 목록과 내려받은 사본이 지워집니다. 서버 사본은 유지됩니다. 모든 기기를 업데이트하고 먼저 백업하세요.` : '이전 형식의 백업이므로 복습 일정과 학습 기록은 유지됩니다.'
      const warning = dirty ? '저장하지 않은 설정 변경도 사라집니다. ' : ''
      if (!confirm(`단어장과 설정을 교체하고 진행 중인 시험을 종료합니다. ${warning}\n\n${history}\n\n동기화하면 교체한 데이터가 다른 기기에도 반영됩니다. 복원할까요?`)) return
      await importAll(data)
      setDraft({})
      setMsg('복원 완료')
    } catch (e: any) { setMsg('복원 실패: ' + e.message) }
  }

  return (
    <div className="settings-page">
      {dialog}
      <Header title="설정" />
      <main className="px-4 sm:px-6 py-5">
        <UpdateCard dirty={dirty} />
        <div className="settings-grid">
          <div className="space-y-4">
            <section className="settings-card divide-y">
              <h2>나의 학습</h2>
              <Row title="닉네임" desc="홈 화면 인사말에 쓰입니다. (이 기기에만 저장)">
                <input
                  aria-label="닉네임" className={inputCls}
                  maxLength={12}
                  placeholder="예: 지언"
                  value={st.nickname}
                  onChange={(e) => set({ nickname: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) doSave() }}
                />
              </Row>
              <Row title="하루 새 카드" desc="복습 카드는 제한 없이 표시해요. 0장을 선택하면 복습만 합니다.">
                <Seg className="segments" small value={String(st.newCards)} onChange={v => set({ newCards: Number(v) })}
                  options={[0, 5, 10, 20, 30].map(n => ({ v: String(n), label: n + '장' }))} />
              </Row>
              <Row title="오늘의 카드 폴더" desc="홈에서 학습할 폴더를 선택하세요. 전체를 선택하면 새 폴더도 포함됩니다.">
                <label className="flex gap-3 items-center min-h-11">
                  <input type="checkbox" checked={st.cardFolders === null} onChange={e => set({ cardFolders: e.target.checked ? null : [] })} />
                  전체 폴더
                </label>
                <div className="max-h-52 overflow-auto">
                  {folders.map(f => (
                    <label key={f.id} className="flex gap-3 items-center min-h-11">
                      <input type="checkbox" checked={st.cardFolders === null || st.cardFolders.includes(f.id!)}
                        onChange={e => {
                          const ids = st.cardFolders ?? folders.map(x => x.id!)
                          set({ cardFolders: e.target.checked ? [...ids, f.id!] : ids.filter(x => x !== f.id) })
                        }} />
                      <FolderIcon id={f.id!} size={30}/>
                      <span className="truncate">{f.name}</span>
                    </label>
                  ))}
                </div>
              </Row>
              <Row title="하루 목표" desc="하루에 공부할 단어 수. 시험·필기·카드·객관식 학습량을 합산합니다. 목표는 기기별로 설정합니다.">
                <Seg className="segments" value={String(st.dailyGoal)} onChange={(v) => set({ dailyGoal: Number(v) })} options={['10', '20', '30', '50'].map((v) => ({ v, label: `${v}단어` }))} />
              </Row>
            </section>
            <section className="settings-card divide-y">
              <h2>시험과 필기</h2>
              <Row title="채점 모드" desc="뜻을 일부만 맞히면 엄격 모드에서는 오답 재시험에 포함하고, 관대 모드에서는 정답으로 처리해요. 다음 시험부터 적용돼요.">
                <Seg className="segments" value={st.gradeMode} onChange={(v) => set({ gradeMode: v })} options={[{ v: 'strict', label: '엄격 (기본)' }, { v: 'lenient', label: '관대' }]} />
              </Row>
              <Row title="영어 발음" desc="받아쓰기와 발음 듣기에 사용할 영어 발음을 골라 주세요. 스페인어는 스페인 발음으로 재생해요.">
                <Seg className="segments" value={st.enVoice} onChange={(v) => set({ enVoice: v })} options={[{ v: 'en-GB', label: 'en-GB 영국' }, { v: 'en-US', label: 'en-US 미국' }]} />
              </Row>
              <Row title="손가락 필기" desc="자동으로 설정하면 iPad에서는 Apple Pencil로만 쓰고 iPhone에서는 손가락으로도 쓸 수 있어요.">
                <Seg className="segments" value={st.fingerWrite} onChange={(v) => set({ fingerWrite: v })} options={[{ v: 'auto', label: '자동' }, { v: 'on', label: '항상 허용' }, { v: 'off', label: '펜만' }]} />
              </Row>
            </section>
          </div>
          <div className="space-y-4">
            <SyncCard />
            <section className="settings-card divide-y">
              <h2>데이터 관리</h2>
              <Row title="백업과 복원" desc="단어장, 별표, 학습 기록, 복습 일정, 시험 답안과 저장한 설정을 JSON으로 내보내요. 상세 기록은 기기마다 달라요. 복원 전에 각 기기에서 따로 백업하세요.">
                <div className="flex flex-wrap gap-2">
                  <Btn className="action w-full" small onClick={() => doExport().catch(() => setMsg('백업을 내보내지 못했어요. 다시 시도해 주세요.'))}>
                    <Download size={15} strokeWidth={1.5} />
                    <span>JSON 백업 내보내기</span>
                  </Btn>
                  <Btn className="action w-full" small onClick={() => file.current?.click()}>
                    <Upload size={15} strokeWidth={1.5} />
                    <span>백업에서 복원</span>
                  </Btn>
                  <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { doImport(e.target.files?.[0]); e.target.value = '' }} />
                </div>
              </Row>
              <Row title="샘플 데이터">
                <Btn className="action w-full" small onClick={async () => { setMsg(await seedSamples() ? '샘플 폴더를 추가했습니다.' : '추가할 샘플이 없습니다.') }}>
                  <FolderPlus size={15} strokeWidth={1.5} />
                  <span>샘플 폴더 추가</span>
                </Btn>
              </Row>
              <Row title="초기화" desc="단어장과 진행 중인 시험, 학습 기록을 삭제해요. 동기화하면 다른 기기의 상세 답안도 삭제되며 되돌릴 수 없어요. 설정은 유지돼요.">
                <Btn
                  className="action w-full" small
                  danger
                  onClick={async () => {
                    open({
                      kind: 'delete', title: '전체 삭제',
                      description: `단어장과 진행 중인 시험, 학습 기록(상세 기록 ${await detailCount()}건과 답안 포함)을 삭제해요. 동기화하면 다른 기기의 상세 기록도 삭제돼요.`,
                      run: async () => { await deleteAllData(); setMsg('삭제했습니다.') },
                    })
                  }}
                >
                  <Trash2 size={15} strokeWidth={1.5} />
                  <span>전체 삭제</span>
                </Btn>
              </Row>
            </section>
          </div>
        </div>
      </main>
      {msg && <div role="status" className="settings-notice">{msg}</div>}
      {dirty && (
        <div className="settings-save" style={kb ? {bottom:kb} : undefined}>
          <div className="flex items-center gap-2 px-4 py-3 max-w-4xl mx-auto">
            <span className="text-sm text-sub mr-auto">변경 사항</span>
            <button className="action" onClick={() => setDraft({})}>되돌리기</button>
            <button className="action primary" onClick={doSave}>저장하기</button>
          </div>
        </div>
      )}
    </div>
  )
}
