import { db } from '../db'
import { useLiveQuery } from 'dexie-react-hooks'
import { configureExams, examPref, type ExamMode } from '../lib/examSync'
import { ErrorNotice } from './Feedback'
import { useState } from 'react'
import { Cloud, CloudOff, KeyRound, LogOut, RefreshCw } from 'lucide-react'
import { sendCode, setPassword, signInWithPassword, signOut, syncConfigured, syncNow, useSync, verifyCode } from '../lib/sync'
import { koError } from '../lib/errors'
import { Btn, inputCls } from './ui'

const MIN_PW = 8

const ago = (t: number) => {
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 10) return '방금'
  if (s < 60) return `${s}초 전`
  if (s < 3600) return `${Math.floor(s / 60)}분 전`
  return new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/** 설정 화면의 기기 간 동기화 (비밀번호 또는 메일 로그인) */
export default function SyncCard() {
  const s = useSync()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [byMail, setByMail] = useState(false)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [pwOpen, setPwOpen] = useState(false)
  const [pwSaved, setPwSaved] = useState(false)

  if (!syncConfigured) return null

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr('')
    try { await fn() } catch (e: any) { setErr(koError(e)) } finally { setBusy(false) }
  }

  const closePw = () => { setPwOpen(false); setPw(''); setPw2(''); setErr('') }
  const savePw = () => {
    if (pw.length < MIN_PW) { setErr(`비밀번호는 ${MIN_PW}자 이상으로 정해 주세요.`); return }
    if (pw !== pw2) { setErr('두 비밀번호가 서로 다릅니다.'); return }
    run(async () => { await setPassword(pw); closePw(); setPwSaved(true) })
  }

  return (
    <div className="settings-card settings-sync pb-5">
      <h2 className="flex items-center gap-2 border-b">
        {s.session ? <Cloud size={18} strokeWidth={1.75} className="text-accent" /> : <CloudOff size={18} strokeWidth={1.75} className="text-zinc-400" />}
        기기 간 동기화
        <span className="ml-auto text-xs rounded-lg px-2 py-1 bg-accent-soft text-accent-brand">{s.session ? '로그인됨' : '로그인 전'}</span>
      </h2>

      {s.session ? (
        <>
          <div className="text-sm text-sub mt-2 leading-relaxed">
            <b className="font-medium text-ink">{s.session.user.email}</b> 계정으로 로그인했습니다. 같은 계정의 기기끼리 단어장과 별표, 학습 누계와 복습 일정을 동기화해요.
          </div>
          <ExamOptions key={s.session.user.id} uid={s.session.user.id} />
          <div role="status" className="text-sm mt-3 tabular-nums bg-surface rounded-xl p-3">
            {s.status === 'syncing' && <span className="text-sub">동기화 중…</span>}
            {s.status === 'idle' && (
              <span className="text-sub">
                {s.lastSyncedAt ? `마지막 동기화 ${ago(s.lastSyncedAt)}` : '동기화 대기 중'}
                {s.pending > 0 && ` · 올릴 변경 ${s.pending}개`}
              </span>
            )}
            {s.status === 'offline' && <span className="text-amber-600">오프라인 — 연결되면 자동으로 동기화합니다{s.pending > 0 && ` (올릴 변경 ${s.pending}개)`}</span>}
            {s.status === 'error' && <span className="text-bad">동기화하지 못했습니다. {s.error}</span>}
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            <Btn small onClick={() => syncNow()} disabled={s.status === 'syncing'}>
              <RefreshCw size={15} strokeWidth={1.5} className={s.status === 'syncing' ? 'animate-spin' : ''} />
              <span>지금 동기화</span>
            </Btn>
            {!pwOpen && (
              <Btn small onClick={() => { setPwOpen(true); setPwSaved(false); setErr('') }} disabled={busy}>
                <KeyRound size={15} strokeWidth={1.5} />
                <span>비밀번호 설정</span>
              </Btn>
            )}
            <Btn small ghost onClick={() => run(async () => { await signOut(); closePw(); setPwSaved(false); setSent(false); setCode(''); setByMail(false) })} disabled={busy}>
              <LogOut size={15} strokeWidth={1.5} />
              <span>로그아웃</span>
            </Btn>
          </div>
          {pwOpen && (
            <form className="mt-4" onSubmit={(e) => { e.preventDefault(); savePw() }}>
              <div className="text-sm text-sub mb-2.5 leading-relaxed">
                비밀번호를 정하면 홈 화면 앱이나 다른 기기에서 메일 없이 로그인할 수 있습니다. 이미 정했다면 새 비밀번호로 바뀝니다.
              </div>
              {/* 비밀번호 관리자가 어느 계정인지 알 수 있게 */}
              <input type="email" autoComplete="username" value={s.session.user.email ?? ''} readOnly hidden />
              <input
                autoFocus type="password" required autoComplete="new-password" aria-label="새 비밀번호" placeholder={`새 비밀번호 (${MIN_PW}자 이상)`}
                value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls}
              />
              <input
                type="password" required autoComplete="new-password" aria-label="새 비밀번호 확인" placeholder="한 번 더 입력"
                value={pw2} onChange={(e) => setPw2(e.target.value)} className={`${inputCls} mt-2`}
              />
              <div className="flex gap-2 mt-2.5">
                <Btn primary disabled={busy || !pw || !pw2}>저장</Btn>
                <Btn ghost onClick={closePw}>취소</Btn>
              </div>
            </form>
          )}
          {pwSaved && <div role="status" className="text-sm text-accent-ink mt-2.5">비밀번호를 저장했습니다. 홈 화면 앱에서 이 이메일과 비밀번호로 로그인하세요.</div>}
          <div className="text-xs text-sub mt-2.5">이 기기에서만 로그아웃되며, 이 기기에 있는 단어는 지워지지 않습니다.</div>
        </>
      ) : (
        <>
          <div className="text-sm text-sub mt-2 leading-relaxed">
            로그인하면 이 기기의 단어를 계정에 합치고 다른 기기와 자동으로 동기화해요.
          </div>
          {!byMail ? (
            <form
              className="mt-3"
              onSubmit={(e) => { e.preventDefault(); run(async () => { await signInWithPassword(email.trim(), pw); setPw('') }) }}
            >
              <input
                type="email" required autoComplete="username" inputMode="email" aria-label="이메일 주소" placeholder="이메일 주소"
                value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls}
              />
              <input
                type="password" required autoComplete="current-password" aria-label="비밀번호" placeholder="비밀번호"
                value={pw} onChange={(e) => setPw(e.target.value)} className={`${inputCls} mt-2`}
              />
              <Btn primary className="w-full mt-2.5" disabled={busy || !email.trim() || !pw}>로그인</Btn>
              <Btn ghost small className="w-full mt-1.5" onClick={() => { setByMail(true); setPw(''); setErr('') }}>처음이거나 비밀번호를 잊었어요</Btn>
            </form>
          ) : !sent ? (
            <form
              className="flex flex-wrap gap-2 mt-3"
              onSubmit={(e) => { e.preventDefault(); if (email.trim()) run(async () => { await sendCode(email.trim()); setSent(true) }) }}
            >
              <input
                type="email" required autoComplete="email" inputMode="email" aria-label="이메일 주소" placeholder="이메일 주소"
                value={email} onChange={(e) => setEmail(e.target.value)}
                className={`${inputCls} flex-1 min-w-0 sm:min-w-[220px]`}
              />
              <Btn primary className="w-full sm:w-auto" disabled={busy || !email.trim()}>로그인 메일 받기</Btn>
              <div className="w-full text-sm text-sub leading-relaxed">
                메일의 링크는 사파리·크롬에서 열립니다. 거기서 로그인한 뒤 <b className="font-medium text-ink">비밀번호 설정</b>을 해 두면 홈 화면 앱에서도 로그인할 수 있습니다.
              </div>
              <Btn ghost small onClick={() => { setByMail(false); setErr('') }}>비밀번호로 로그인</Btn>
            </form>
          ) : (
            <form
              className="mt-3"
              onSubmit={(e) => { e.preventDefault(); run(() => verifyCode(email.trim(), code.trim())) }}
            >
              <div className="text-sm text-ink leading-relaxed"><b className="font-medium">{email}</b> 으로 로그인 메일을 보냈습니다.</div>
              <div className="text-sm text-sub mt-1 mb-2.5 leading-relaxed">
                메일의 <b className="font-medium text-ink">로그인 링크</b>를 이 기기의 같은 브라우저에서 누르면 로그인됩니다. 메일에 6자리 코드가 있으면 아래에 입력해도 됩니다.
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  autoFocus inputMode="numeric" autoComplete="one-time-code" placeholder="6자리 코드" maxLength={10}
                  value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  className={`${inputCls} w-40 tracking-[0.3em] tabular-nums`}
                />
                <Btn primary disabled={busy || code.length < 6}>로그인</Btn>
                <Btn ghost onClick={() => { setSent(false); setCode(''); setErr('') }}>이메일 바꾸기</Btn>
                <Btn ghost onClick={() => { setByMail(false); setSent(false); setCode(''); setErr('') }}>비밀번호로 로그인</Btn>
              </div>
            </form>
          )}
        </>
      )}
      {!s.session && !err && s.linkError && <ErrorNotice>{s.linkError}</ErrorNotice>}
      {err && <ErrorNotice>{err}</ErrorNotice>}
    </div>
  )
}

function ExamOptions({ uid }: { uid: string }) {
  const saved = useLiveQuery(async () => ({
    mode: (await examPref(uid))?.mode ?? 'off',
    pending: await db.kv.where('key').startsWith('examQueue:' + uid + ':').count(),
  }), [uid])
  const [past, setPast] = useState(false)
  const [answers, setAnswers] = useState(false)
  const [error, setError] = useState('')
  if (!saved) return null
  const change = async (mode: ExamMode) => {
    const start = mode === 'questions' || mode === 'answers'
    if (start && past && !confirm('이 기기의 이전 시험과 복원한 시험도 현재 계정으로 보냅니다. 다른 사람의 기록이 없는지 확인하셨나요?')) return
    if (mode === 'purge' && !confirm('현재 계정의 서버 시험 사본을 모두 삭제할까요? 다른 기기에서 내려받은 사본도 다음 동기화 때 사라져요. 삭제한 시험은 다시 올릴 수 없어요.')) return
    if (mode === 'off' && !confirm('이 기기에서 전송 대기 목록과 내려받은 시험을 지워요. 서버 사본과 직접 푼 시험은 유지됩니다. 끌까요?')) return
    try {
      await configureExams(uid, mode, past)
      setError(''); setPast(false); setAnswers(false)
      await syncNow()
    } catch { setError('변경하지 못했어요. 계정을 확인해 주세요.') }
  }
  return <div className="mt-4 border-t pt-4 space-y-2 text-sm">
    <h3 className="font-semibold">시험 기록 동기화</h3>
    <p className="text-xs text-sub leading-5">시험명·일시·소요 시간·문항·정답·채점을 같은 계정의 시험 기록에 표시해요. 필기 원본은 보내지 않아요. 답안 선택은 새로 보내거나 내려받는 기록에 적용돼요.</p>
    {saved.mode === 'off' ? <>
      <label className="flex gap-2 py-1"><input type="checkbox" checked={answers} onChange={e=>setAnswers(e.target.checked)} />입력 답안도 포함</label>
      <label className="flex gap-2 py-1"><input type="checkbox" checked={past} onChange={e=>setPast(e.target.checked)} />이 기기의 이전 시험도 보내기</label>
      <Btn small onClick={()=>change(answers ? 'answers' : 'questions')}>동의하고 켜기</Btn>
      <Btn small ghost danger onClick={()=>change('purge')}>서버 사본 삭제</Btn>
    </> : saved.mode === 'purge' ? <p>서버 사본 삭제 대기 중</p> : <>
      <p>{saved.mode === 'answers' ? '입력 답안 포함' : '입력 답안 제외'} · 전송 대기 {saved.pending}건</p>
      <Btn small onClick={()=>change('off')}>시험 기록 동기화 끄기</Btn>
    </>}
    {error && <p role="alert">{error}</p>}
  </div>
}
