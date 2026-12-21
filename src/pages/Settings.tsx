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
import { TAB_H } from '../components/TabBar'
import { setNavGuard } from '../lib/navGuard'

const Row = ({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) => (
  <div className="py-5">
    <div className="font-medium text-[17px] text-ink">{title}</div>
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
  const saved = useSettings()
  const folders = useLiveQuery(() => db.folders.toArray(), []) ?? []
  const kb = useKeyboardInset()
  const [draft, setDraft] = useState<Partial<SettingsT>>({})
  const st = { ...saved, ...draft }
  const set = (p: Partial<SettingsT>) => setDraft((d) => ({ ...d, ...p }))
  const dirty = (Object.keys(draft) as (keyof SettingsT)[]).some((k) => draft[k] !== saved[k])
  const doSave = async () => {
    const p = { ...draft }
    if (typeof p.nickname === 'string') p.nickname = p.nickname.trim()
    await saveSettings(p)
    setDraft({})
    setMsg('저장했습니다.')
  }
  // 저장 안 한 변경이 있으면 탭 이동 전에 확인
  useEffect(() => {
    setNavGuard(dirty ? () => confirm('저장하지 않은 변경이 있어요. 그냥 나갈까요?') : null)
    return () => setNavGuard(null)
  }, [dirty])
  const file = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState('')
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
    setMsg('백업 파일을 저장했습니다.')
  }
  const doImport = async (f?: File) => {
    if (!f) return
    try {
      const data = JSON.parse(await f.text())
      const history = data?.version >= 3 ? '복습 일정과 누계도 교체됩니다. ' +
        `이 기기의 상세 기록과 답안 ${await detailCount()}건을 백업의 ${data.version === 4 ? data.entries?.length : 0}건으로 교체합니다. 다른 기기의 상세 기록은 최신 앱에서 유지됩니다. 모든 기기를 업데이트하고 먼저 백업하세요.` : '이전 형식의 백업이므로 복습 일정과 학습 기록은 유지됩니다.'
      if (!confirm('단어장과 설정을 백업 파일 내용으로 교체합니다. ' + history + ' 동기화 시 단어장과 교체된 누계·일정은 다른 기기에도 반영됩니다.' + ' 계속할까요?')) return
      await importAll(data)
      setMsg('복원 완료')
    } catch (e: any) { setMsg('복원 실패: ' + e.message) }
  }

  return (
    <>
      <Header title="설정" />
      <div className="max-w-4xl mx-auto px-5 sm:px-6 py-6 sm:py-8 space-y-6">
        <UpdateCard dirty={dirty} />
        <SyncCard />

        <div className="rounded-2xl border border-black/[0.06] bg-white shadow-sm px-5 sm:px-6 divide-y divide-black/[0.05]">
          <Row title="닉네임" desc="홈 화면 인사말에 쓰입니다. (이 기기에만 저장)">
            <input
              className={inputCls + ' max-w-xs'}
              maxLength={12}
              placeholder="예: 지언"
              value={st.nickname}
              onChange={(e) => set({ nickname: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') doSave() }}
            />
          </Row>
          <Row title="하루 새 카드" desc="복습 카드는 제한 없이 표시해요. 0장을 선택하면 복습만 합니다.">
            <Seg small value={String(st.newCards)} onChange={v => set({ newCards: Number(v) })}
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
                  <span className="truncate">{f.name}</span>
                </label>
              ))}
            </div>
          </Row>
          <Row title="하루 목표" desc="하루에 공부할 단어 수. 시험·필기·카드·객관식 학습량을 합산합니다. 목표는 기기별로 설정합니다.">
            <Seg value={String(st.dailyGoal)} onChange={(v) => set({ dailyGoal: Number(v) })} options={['10', '20', '30', '50'].map((v) => ({ v, label: `${v}단어` }))} />
          </Row>
          <Row title="채점 모드" desc="엄격: 복수 뜻 중 일부만 써도 오답 재시험에 포함 (기본). 관대: 부분 정답도 정답 처리. 다음 시험부터 적용됩니다.">
            <Seg value={st.gradeMode} onChange={(v) => set({ gradeMode: v })} options={[{ v: 'strict', label: '엄격 (기본)' }, { v: 'lenient', label: '관대' }]} />
          </Row>
          <Row title="영어 발음" desc="TTS 받아쓰기·발음 듣기에 사용 (스페인어는 es-ES 고정)">
            <Seg value={st.enVoice} onChange={(v) => set({ enVoice: v })} options={[{ v: 'en-GB', label: 'en-GB 영국' }, { v: 'en-US', label: 'en-US 미국' }]} />
          </Row>
          <Row title="손가락 필기" desc="자동: 아이패드는 애플펜슬만 필기(손가락은 UI 조작·팜 리젝션), 아이폰은 손가락 필기.">
            <Seg value={st.fingerWrite} onChange={(v) => set({ fingerWrite: v })} options={[{ v: 'auto', label: '자동' }, { v: 'on', label: '항상 허용' }, { v: 'off', label: '펜만' }]} />
          </Row>
        </div>

        <div className="rounded-2xl border border-black/[0.06] bg-white shadow-sm px-5 sm:px-6 divide-y divide-black/[0.05]">
          <Row title="데이터 백업 / 복원" desc="폴더·세트·단어·별표·오답 기록·복습 일정·학습 기록·시험 답안·설정을 JSON으로 저장합니다. 상세 기록은 기기별로 보관됩니다.">
            <div className="flex flex-wrap gap-2">
              <Btn small onClick={doExport}>
                <Download size={15} strokeWidth={1.5} />
                <span>JSON 백업 내보내기</span>
              </Btn>
              <Btn small onClick={() => file.current?.click()}>
                <Upload size={15} strokeWidth={1.5} />
                <span>백업에서 복원</span>
              </Btn>
              <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { doImport(e.target.files?.[0]); e.target.value = '' }} />
            </div>
          </Row>
          <Row title="샘플 데이터">
            <Btn small onClick={async () => { setMsg(await seedSamples() ? '샘플 폴더를 추가했습니다.' : '추가할 샘플이 없습니다.') }}>
              <FolderPlus size={15} strokeWidth={1.5} />
              <span>샘플 폴더 추가</span>
            </Btn>
          </Row>
          <Row title="초기화" desc="모든 데이터를 삭제합니다. 되돌릴 수 없습니다.">
            <Btn
              small
              danger
              onClick={async () => {
                if (!confirm(`상세 기록 ${await detailCount()}건과 답안을 포함해 모든 데이터를 삭제할까요? 동기화하면 다른 기기의 상세 기록도 삭제됩니다.`)) return
                await deleteAllData()
                setMsg('삭제했습니다.')
              }}
            >
              <Trash2 size={15} strokeWidth={1.5} />
              <span>전체 삭제</span>
            </Btn>
          </Row>
        </div>

        {/* 바꾼 내용이 있으면 화면 아래 저장 바가 대신 나온다 → 저장하기 버튼은 항상 하나만 */}
        {dirty ? <div className="h-20" /> : <Btn primary onClick={doSave} className="w-full justify-center">저장하기</Btn>}
        {msg && (
          <div className="text-sm font-medium text-ink rounded-xl bg-white border border-black/[0.06] shadow-sm px-4 py-3">
            {msg}
          </div>
        )}
      </div>
      {dirty && (
        <div className="fixed inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-black/[0.08]" style={{ bottom: kb || `calc(${TAB_H}px + env(safe-area-inset-bottom))` }}>
          <div className="max-w-4xl mx-auto px-5 sm:px-6 py-3 flex items-center gap-2">
            <span className="text-sm text-sub mr-auto">바꾼 내용이 있어요</span>
            <Btn onClick={() => setDraft({})}>되돌리기</Btn>
            <Btn primary onClick={doSave}>저장하기</Btn>
          </div>
        </div>
      )}
    </>
  )
}
