import type { SupabaseClient } from '@supabase/supabase-js'
import { db, uuid } from '../db'
import { checkEntries } from './backup'
import type { Entry } from './records'

export type ExamMode = 'off' | 'questions' | 'answers' | 'purge'
type Preference = { mode: ExamMode; token: string; cursor: number }
type Change = { entry_id: string; revision: number; payload: Entry | null }
let current = ''
export function setExamAccount(uid: string) { current = uid }
const pref = (uid: string) => 'examPref:' + uid
const queue = (uid: string) => 'examQueue:' + uid + ':'
const cache = (uid: string) => 'examCache:' + uid + ':'
const rows = (prefix: string) => db.kv.where('key').startsWith(prefix)
export async function examPref(uid: string): Promise<Preference | undefined> {
  return (await db.kv.get(pref(uid)))?.value
}
const enabled = (mode?: ExamMode) => mode === 'questions' || mode === 'answers'

// Called inside complete's transaction. Only IDs are queued, never a second copy of the answers.
export async function queueExam(id: string) {
  const uid = current
  if (!uid) return
  await db.kv.put({ key: 'examOwner:' + id, value: uid })
  if (enabled((await examPref(uid))?.mode)) await db.kv.put({ key: queue(uid) + id, value: id })
}

export async function configureExams(uid: string, mode: ExamMode, past = false) {
  await db.transaction('rw', db.kv, async () => {
    if (!uid || uid !== current) throw new Error('계정을 다시 확인해 주세요.')
    await rows(cache(uid)).delete()
    await rows(queue(uid)).delete()
    await db.kv.put({ key: pref(uid), value: { mode, cursor: 0, token: uuid() } })
    if (enabled(mode) && past) {
      for (const { value: e } of await db.kv.orderBy('examAt').toArray()) {
        const owner = (await db.kv.get('examOwner:' + e.id))?.value
        if (!owner || owner === uid) {
          await db.kv.put({ key: 'examOwner:' + e.id, value: uid })
          await db.kv.put({ key: queue(uid) + e.id, value: e.id })
        }
      }
    }
    if (uid !== current) throw new Error('로그인 계정이 바뀌었어요.')
  })
}

// Restores never enqueue imported entries. Invalidate in-flight pages and pause downloads.
export async function resetExamSync() {
  await rows('examCache:').delete()
  await rows('examQueue:').delete()
  await rows('examPref:').filter(r => r.value.mode !== 'purge').delete()
}

function encode(e: Entry, answers: boolean) {
  const { id, at, day, mode, title, elapsed } = e
  return { id, at, day, mode, title, elapsed,
    items: e.items.map(({ id, prompt, answer, ok, partial, given }) =>
      ({ id, prompt, answer, ok, partial, ...(answers ? { given } : {}) })) }
}

export async function syncExams(client: SupabaseClient, uid: string) {
  while (uid && uid === current) {
    const p = await examPref(uid)
    if (!p || p.mode === 'off') return
    const batch = await rows(queue(uid)).limit(20).toArray()
    const entries = await db.kv.bulkGet(batch.map(r => 'entry:' + r.value))
    const answers = p.mode === 'answers'
    if ((await examPref(uid))?.token !== p.token || current !== uid) return
    const { data, error } = await client.rpc('sync_exams', {
      account: uid, since_rev: p.cursor, answers, purge: p.mode === 'purge',
      exams: entries.flatMap(row => row ? [encode(row.value, answers)] : []),
    })
    if (error) throw error
    const changes: Change[] = data
    const more = await db.transaction('rw', db.kv, async () => {
      const now = await examPref(uid)
      if (now?.token !== p.token || now.cursor !== p.cursor || current !== uid) return false
      for (const { entry_id, payload, revision } of changes) {
        const key = cache(uid) + entry_id
        if (payload === null) await db.kv.delete(key)
        else {
          const value = { ...payload, items: payload.items.map(i => ({ ...i, given: answers ? i.given ?? '' : '' })) }
          checkEntries([value])
          if (value.id !== entry_id || !['sheet','focus','tts'].includes(value.mode)) throw new Error('시험 기록 오류')
          await db.kv.put({ key, value })
        }
        p.cursor = revision
      }
      await db.kv.bulkDelete(batch.map(r => r.key))
      if (p.mode === 'purge') p.mode = 'off'
      await db.kv.put({ key: pref(uid), value: p })
      return changes.length === 50 || batch.length === 20
    })
    if (!more) return
  }
}

export async function withCloudExams(uid: string, local: Entry[], id: string, limit: number) {
  if (!uid || current !== uid || !enabled((await examPref(uid))?.mode)) return local
  const remote = id ? [await db.kv.get(cache(uid) + id)] : await rows(cache(uid)).toArray()
  const merged = new Map(local.map(e => [e.id, e]))
  for (const row of remote) if (row && !merged.has(row.value.id)) merged.set(row.value.id, row.value)
  return [...merged.values()].sort((a,b) => b.at-a.at).slice(0, limit+1)
}
