import { setExamAccount, syncExams } from './examSync'
import { syncHistory } from './history'
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { useSyncExternalStore } from 'react'
import { db, onLocalChange, REMOTE, remoteDeleting } from '../db'
import { koError, linkErrorFromHash } from './errors'
import type { Folder, ID, Outbox, SyncTable, WSet, Word } from '../types'

/**
 * Supabase 동기화.
 * - 기기 안 Dexie 가 원본. 바뀐 항목은 outbox 에 쌓였다가 서버로 올라간다(push).
 * - 서버에서 server_at 이후에 바뀐 행을 받아 와 반영한다(pull).
 * - 충돌은 updated_at(수정 시각)이 더 최근인 쪽이 이긴다. 삭제는 deleted 표시로 전달한다.
 */

// 로그인 링크 실패(만료 등)는 주소 # 뒤에 붙어 온다. Supabase 가 주소를 읽기 전에 먼저 챙겨 둔다
const linkError = typeof location !== 'undefined' ? linkErrorFromHash(location.hash) : null
// 새로고침할 때마다 같은 안내가 다시 뜨지 않도록 주소에서 오류 표시를 지운다
if (linkError) history.replaceState(null, '', location.href.split('#')[0])

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
export const syncConfigured = !!(URL && KEY)
let supabase: SupabaseClient | null = syncConfigured
  ? createClient(URL!, KEY!, {
      // 기본 메일은 6자리 코드 없이 로그인 링크만 보낸다 → 링크로 돌아오면 주소의 세션을 받아 로그인 (implicit flow)
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
    })
  : null

// ---- 상태 (React 에서 useSync 로 구독) ----
export interface SyncState {
  session: Session | null
  status: 'off' | 'idle' | 'syncing' | 'error' | 'offline'
  lastSyncedAt: number | null
  error: string | null
  pending: number
  /** 로그인 링크로 돌아왔지만 실패했을 때의 안내 */
  linkError: string | null
}
let state: SyncState = { session: null, status: 'off', lastSyncedAt: null, error: null, pending: 0, linkError }
const subs = new Set<() => void>()
const set = (p: Partial<SyncState>) => { state = { ...state, ...p }; subs.forEach((f) => f()) }
export const useSync = () =>
  useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => state)

// ---- 필드 변환 (앱 ↔ 서버) ----
type Row = Record<string, unknown>
const toRemote: Record<SyncTable, (x: any, uid: string) => Row> = {
  folders: (f: Folder, uid) => ({
    id: f.id, user_id: uid, name: f.name, lang: f.lang, created_at: f.createdAt, updated_at: f.updatedAt ?? f.createdAt, deleted: false,
  }),
  sets: (s: WSet, uid) => ({
    id: s.id, user_id: uid, folder_id: s.folderId, name: s.name, created_at: s.createdAt, updated_at: s.updatedAt ?? s.createdAt, deleted: false,
  }),
  words: (w: Word, uid) => ({
    id: w.id, user_id: uid, set_id: w.setId, folder_id: w.folderId, lang: w.lang, foreign: w.foreign, korean: w.korean,
    example: w.example ?? null, example_ko: w.exampleKo ?? null, starred: w.starred, wrong_count: w.wrongCount,
    correct_count: w.correctCount, created_at: w.createdAt, updated_at: w.updatedAt ?? w.createdAt, deleted: false,
  }),
}
const fromRemote: Record<SyncTable, (r: any) => object> = {
  folders: (r) => ({ id: r.id, name: r.name, lang: r.lang, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at) }),
  sets: (r) => ({ id: r.id, folderId: r.folder_id, name: r.name, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at) }),
  words: (r) => ({
    id: r.id, setId: r.set_id, folderId: r.folder_id, lang: r.lang, foreign: r.foreign, korean: r.korean,
    ...(r.example ? { example: r.example } : {}), ...(r.example_ko ? { exampleKo: r.example_ko } : {}),
    starred: r.starred ? 1 : 0, wrongCount: r.wrong_count, correctCount: r.correct_count,
    createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
  }),
}
const TABLES: SyncTable[] = ['folders', 'sets', 'words']
const CHUNK = 1000
const PARALLEL = 4 // 동시에 보내는 요청 수

// ---- push ----
/** 작업 목록을 동시에 최대 PARALLEL 개씩 실행 */
async function pool<T>(jobs: (() => Promise<T>)[]) {
  let i = 0
  await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, async () => {
    while (i < jobs.length) await jobs[i++]()
  }))
}

async function push(uid: string) {
  const items = await db.outbox.toArray()
  // 서버 테이블끼리는 서로 참조하지 않으므로 한꺼번에 올린다
  await Promise.all(TABLES.map((table) => pushTable(uid, table, items.filter((o) => o.table === table))))
}

async function pushTable(uid: string, table: SyncTable, mine: Outbox[]) {
  {
    if (!mine.length) return
    const live = mine.filter((o) => !o.deleted)
    const rows = (await db[table].bulkGet(live.map((o) => o.id))) as any[]
    const upserts = rows.filter(Boolean).map((r) => toRemote[table](r, uid))
    const jobs: (() => Promise<void>)[] = []
    for (let i = 0; i < upserts.length; i += CHUNK) {
      jobs.push(async () => {
        const { error } = await supabase!.from(table).upsert(upserts.slice(i, i + CHUNK), { onConflict: 'user_id,id' })
        if (error) throw error
      })
    }
    await pool(jobs)
    // 삭제: 행이 없으므로 표시만 바꾼다 (서버에 없던 행이면 아무 일도 없음)
    const dels = mine.filter((o) => o.deleted)
    for (let i = 0; i < dels.length; i += CHUNK) {
      const part = dels.slice(i, i + CHUNK)
      const at = Math.max(...part.map((o) => o.at))
      const { error } = await supabase!.from(table).update({ deleted: true, updated_at: at })
        .eq('user_id', uid).in('id', part.map((o) => o.id))
      if (error) throw error
    }
    // 올리는 동안 다시 바뀐 항목은 남겨 둔다
    await db.transaction('rw', db.outbox, async () => {
      for (const o of mine) {
        const cur = await db.outbox.get(o.key)
        if (cur && cur.at === o.at) await db.outbox.delete(o.key)
      }
    })
  }
}

// ---- pull ----
const cursorKey = (uid: string, t: SyncTable) => `cursor:${uid}:${t}`
const OVERLAP_MS = 30_000 // 늦게 커밋된 행을 놓치지 않도록 조금 겹쳐서 받는다 (반영은 중복돼도 안전)

async function pull(uid: string) {
  await Promise.all(TABLES.map((table) => pullTable(uid, table)))
}

async function pullTable(uid: string, table: SyncTable) {
  {
    const saved = (await db.kv.get(cursorKey(uid, table)))?.value as string | undefined
    let since = saved ? new Date(new Date(saved).getTime() - OVERLAP_MS).toISOString() : '1970-01-01T00:00:00Z'
    let last = saved
    for (;;) {
      const { data, error } = await supabase!.from(table).select('*')
        .eq('user_id', uid).gt('server_at', since).order('server_at').limit(1000)
      if (error) throw error
      if (!data.length) break
      await apply(table, data)
      since = last = data[data.length - 1].server_at
      if (data.length < 1000) break
    }
    if (last && last !== saved) await db.kv.put({ key: cursorKey(uid, table), value: last })
  }
}

async function apply(table: SyncTable, rows: any[]) {
  const t = db[table] as any
  await db.transaction('rw', t, db.outbox, async () => {
    const ids: ID[] = rows.map((r) => r.id)
    const locals = await t.bulkGet(ids)
    const pend = await db.outbox.bulkGet(ids.map((id) => `${table}:${id}`))
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], local = locals[i], p: Outbox | undefined = pend[i]
      const remoteAt = Number(r.updated_at)
      // 이 기기에서 더 최근에 바꾼 내용(아직 못 올린 삭제 포함)이 있으면 서버 값 무시
      if (p && p.at > remoteAt) continue
      if (local && (local.updatedAt ?? 0) > remoteAt) continue
      if (p) await db.outbox.delete(p.key)
      // 내가 올렸던 행이 그대로 돌아온 경우: 저장할 것이 없다
      if (!r.deleted && local && local.updatedAt === remoteAt) continue
      if (r.deleted) {
        if (local) {
          remoteDeleting.add(r.id)
          try { await t.delete(r.id) } finally { remoteDeleting.delete(r.id) }
        }
      } else {
        await t.put({ ...fromRemote[table](r), [REMOTE]: 1 })
      }
    }
  })
}

// ---- 첫 동기화: 이 기기에 있던 데이터를 모두 올림 ----
async function uploadAllOnce(uid: string) {
  const key = `uploaded:${uid}`
  if (await db.kv.get(key)) return
  const all: Outbox[] = []
  for (const table of TABLES) {
    const rows = (await db[table].toArray()) as { id?: ID; updatedAt?: number; createdAt: number }[]
    for (const r of rows) {
      const k = `${table}:${r.id}`
      all.push({ key: k, table, id: r.id!, deleted: 0, at: r.updatedAt ?? r.createdAt })
    }
  }
  // 이미 대기 중인 항목은 그대로 두고 나머지만 추가
  await db.transaction('rw', db.outbox, db.kv, async () => {
    const existing = new Set((await db.outbox.toCollection().primaryKeys()) as string[])
    await db.outbox.bulkPut(all.filter((o) => !existing.has(o.key)))
    await db.kv.put({ key, value: Date.now() })
  })
}

// ---- 안전장치: 기록이 outbox 에 남기 전에 앱이 닫힌 경우를 대비해, 최근 수정된 항목을 다시 대기열에 넣는다 ----
async function rescan(uid: string) {
  const key = `scan:${uid}`
  const since = ((await db.kv.get(key))?.value as number | undefined) ?? Date.now()
  const startedAt = Date.now()
  const add: Outbox[] = []
  for (const table of TABLES) {
    const rows = (await (db[table] as any).where('updatedAt').above(since - 60_000).toArray()) as { id: ID; updatedAt: number }[]
    for (const r of rows) add.push({ key: `${table}:${r.id}`, table, id: r.id, deleted: 0, at: r.updatedAt })
  }
  await db.transaction('rw', db.outbox, db.kv, async () => {
    const have = await db.outbox.bulkGet(add.map((o) => o.key))
    await db.outbox.bulkPut(add.filter((_, i) => !have[i]))
    await db.kv.put({ key, value: startedAt })
  })
}

// ---- 실행 ----
let running: Promise<void> | null = null
let again = false
export function syncNow(): Promise<void> {
  if (running) { again = true; return running }
  // 오프라인이나 로그아웃 상태에서 즉시 반환해도 finally가 할당 이후에 실행돼야 한다.
  running = Promise.resolve().then(async () => {
    try {
      do {
        again = false
        const uid = state.session?.user.id
        if (!supabase || !uid) return
        if (!navigator.onLine) { set({ status: 'offline' }); return }
        set({ status: 'syncing', error: null })
        await uploadAllOnce(uid)
        await rescan(uid)
        await pull(uid) // 받은 뒤 올려야 다른 기기의 최신 수정을 덮어쓰지 않는다 (서버도 오래된 수정은 거부)
        await push(uid)
        await syncHistory(supabase, uid)
        await syncExams(supabase, uid)
        set({ status: 'idle', lastSyncedAt: Date.now(), pending: await db.outbox.count() })
      } while (again)
    } catch (e: any) {
      console.error('동기화 실패', e)
      set({ status: navigator.onLine ? 'error' : 'offline', error: koError(e), pending: await db.outbox.count() })
    } finally {
      running = null
    }
  })
  return running
}

let timer: ReturnType<typeof setTimeout> | undefined
const soon = (ms = 1500) => { clearTimeout(timer); timer = setTimeout(() => syncNow(), ms) }

export function startSync() {
  if (!supabase) return
  set({ status: 'idle' })
  supabase.auth.onAuthStateChange((_ev, session) => {
    setExamAccount(session?.user.id ?? '')
    const changed = session?.user.id !== state.session?.user.id
    set({ session, status: session ? state.status : 'idle', ...(session ? { linkError: null } : {}) })
    if (session && changed) soon(0)
  })
  onLocalChange(() => { db.outbox.count().then((n) => set({ pending: n })); if (state.session) soon() })
  window.addEventListener('online', () => soon(0))
  window.addEventListener('offline', () => set({ status: 'offline' }))
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state.session) soon(0) })
  setInterval(() => { if (document.visibilityState === 'visible' && state.session) syncNow() }, 60_000)
}

// ---- 로그인 (비밀번호) ----
// 아이폰·아이패드 홈 화면 앱은 브라우저와 저장 공간이 달라 메일 링크로는 로그인되지 않는다 → 비밀번호로 로그인
export async function signInWithPassword(email: string, password: string) {
  const { error } = await supabase!.auth.signInWithPassword({ email, password })
  if (error) throw error
}
/** 로그인한 상태에서 비밀번호를 새로 정하거나 바꾼다 */
export async function setPassword(password: string) {
  const { error } = await supabase!.auth.updateUser({ password })
  if (error) throw error
}

// ---- 로그인 (메일의 링크 또는 6자리 코드) : 첫 가입, 비밀번호를 잊었을 때 ----
export async function sendCode(email: string) {
  const { error } = await supabase!.auth.signInWithOtp({
    email,
    // 메일의 로그인 링크를 누르면 지금 보고 있는 앱 주소로 돌아온다 (Supabase 의 Redirect URLs 에 등록 필요)
    // base: './' 이라 BASE_URL 을 쓰면 안 됨 → 지금 페이지의 폴더 주소 (예: https://…github.io/wordtest/)
    options: { shouldCreateUser: true, emailRedirectTo: location.href.split(/[?#]/)[0].replace(/[^/]*$/, '') },
  })
  if (error) throw error
}
export async function verifyCode(email: string, token: string) {
  const { error } = await supabase!.auth.verifyOtp({ email, token, type: 'email' })
  if (error) throw error
}
/** 로그아웃해도 이 기기의 단어는 남는다. 다른 계정으로 로그인하면 그 계정에 합쳐진다 */
export async function signOut() {
  await syncNow().catch(() => {})
  // 기본값(global)은 같은 계정의 모든 기기를 로그아웃시킨다 → 이 기기만
  await supabase!.auth.signOut({ scope: 'local' })
  set({ session: null, lastSyncedAt: null })
}

// 개발 중 테스트용: 가짜 서버 클라이언트로 바꿔 끼워 동기화 로직을 확인한다
if (import.meta.env.DEV) {
  ;(window as any).__sync = {
    use(client: SupabaseClient, session: Session) { supabase = client; setExamAccount(session.user.id); set({ session, status: 'idle' }) },
    syncNow, state: () => state,
  }
}
