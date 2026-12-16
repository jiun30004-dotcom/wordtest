import { useState } from 'react'
import { Cloud, CloudOff, LogOut, RefreshCw } from 'lucide-react'
import { sendCode, signOut, syncConfigured, syncNow, useSync, verifyCode } from '../lib/sync'
import { koError } from '../lib/errors'
import { Btn, inputCls } from './ui'

const ago = (t: number) => {
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 10) return '방금'
  if (s < 60) return `${s}초 전`
  if (s < 3600) return `${Math.floor(s / 60)}분 전`
  return new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/** 설정 화면의 기기 간 동기화 (이메일 코드 로그인) */
export default function SyncCard() {
  const s = useSync()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  if (!syncConfigured) return null

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr('')
    try { await fn() } catch (e: any) { setErr(koError(e)) } finally { setBusy(false) }
  }

  return (
    <div className="rounded-2xl border border-black/[0.06] bg-white shadow-sm px-5 sm:px-6 py-5">
      <div className="flex items-center gap-2 font-medium text-[17px] text-ink">
        {s.session ? <Cloud size={18} strokeWidth={1.75} className="text-accent" /> : <CloudOff size={18} strokeWidth={1.75} className="text-zinc-400" />}
        기기 간 동기화
      </div>

      {s.session ? (
        <>
          <div className="text-sm text-sub mt-2 leading-relaxed">
            <b className="font-medium text-ink">{s.session.user.email}</b> 계정으로 로그인했습니다. 같은 계정으로 로그인한 기기끼리 폴더·세트·단어·별표·오답 기록이 자동으로 맞춰집니다.
          </div>
          <div className="text-sm mt-3 tabular-nums">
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
            <Btn small ghost onClick={() => run(signOut)} disabled={busy}>
              <LogOut size={15} strokeWidth={1.5} />
              <span>로그아웃</span>
            </Btn>
          </div>
          <div className="text-xs text-sub mt-2.5">로그아웃해도 이 기기에 있는 단어는 지워지지 않습니다.</div>
        </>
      ) : (
        <>
          <div className="text-sm text-sub mt-2 leading-relaxed">
            이메일로 로그인하면 맥·아이패드·폰의 단어가 자동으로 맞춰집니다. 이 기기에 있는 단어는 로그인할 때 계정으로 합쳐집니다.
          </div>
          {!sent ? (
            <form
              className="flex flex-wrap gap-2 mt-3"
              onSubmit={(e) => { e.preventDefault(); if (email.trim()) run(async () => { await sendCode(email.trim()); setSent(true) }) }}
            >
              <input
                type="email" required autoComplete="email" inputMode="email" placeholder="이메일 주소"
                value={email} onChange={(e) => setEmail(e.target.value)}
                className={`${inputCls} flex-1 min-w-0 sm:min-w-[220px]`}
              />
              <Btn primary className="w-full sm:w-auto" disabled={busy || !email.trim()}>로그인 메일 받기</Btn>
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
              </div>
            </form>
          )}
        </>
      )}
      {!s.session && !err && s.linkError && <div className="text-sm text-bad mt-2.5">{s.linkError}</div>}
      {err && <div className="text-sm text-bad mt-2.5">{err}</div>}
    </div>
  )
}
