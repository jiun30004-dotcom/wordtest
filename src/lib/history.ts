import { resetExamSync } from './examSync'
import type { SupabaseClient } from '@supabase/supabase-js'
import { checkHistory } from './backup'
import { db, uuid, notifyChange } from '../db'

export type HistoryData = {
  resetAt?: number
  resetOwner?: string
  activity: Record<string, number>
  studied: Record<string, { n: number; at: number; wrongAt?: number; hits?: number[] }>
  srs: Record<string, { box: number; due: string; born?: string; at?: number }>
}
type Part = { id: string; epoch: number; updated_at: number; payload: HistoryData }
const empty = (): HistoryData => ({ activity: {}, studied: {}, srs: {} })
const keys = ['activity', 'studied', 'srs'] as const

export async function readHistory(): Promise<HistoryData> {
  const [activity, studied, srs] = await db.kv.bulkGet([...keys])
  return { activity: activity?.value ?? {}, studied: studied?.value ?? {}, srs: srs?.value ?? {} }
}

async function writeHistory(data: HistoryData) {
  await db.kv.bulkPut(keys.map(key => ({ key, value: data[key] })))
}

// 기존 기기의 기록은 최초 1회만 이 기기의 몫으로 가져온다.
export async function ensureHistory(): Promise<Part> {
  const saved = await db.kv.get('localHistory')
  if (saved) return saved.value
  const part = { id: uuid(), epoch: 0, updated_at: 1, payload: await readHistory() }
  await db.kv.put({ key: 'localHistory', value: part })
  return part
}

export async function replaceHistory(payload?: HistoryData) {
  const part = await ensureHistory()
  part.epoch = part.updated_at = Math.max(Date.now(), part.epoch + 1, part.updated_at + 1)
  // 백업 파일에서 삭제 명령을 가져오지 않는다.
  part.payload = payload
    ? { ...payload, resetAt: part.payload.resetAt, resetOwner: part.payload.resetOwner }
    : { ...empty(), resetAt: part.epoch, resetOwner: (await db.kv.get('historyOwner'))?.value }
  await db.kv.put({ key: 'localHistory', value: part })
  await writeHistory(part.payload)
}

export async function editHistory<K extends keyof HistoryData>(key: K, update: (data: HistoryData[K], total: HistoryData[K]) => void) {
  await db.transaction('rw', db.kv, async () => {
    const part = await ensureHistory()
    const total = (await db.kv.get(key))?.value ?? {}
    update(part.payload[key], total)
    part.updated_at = Math.max(Date.now(), part.updated_at + 1)
    await db.kv.bulkPut([{ key: 'localHistory', value: part }, { key, value: total }])
  })
  notifyChange()
}

function combine(parts: Part[]) {
  const result = empty()
  for (const { payload } of parts.sort((a,b) => a.id.localeCompare(b.id))) {
    for (const [day,n] of Object.entries(payload.activity)) result.activity[day] = (result.activity[day] ?? 0) + n
    for (const [id,entry] of Object.entries(payload.studied)) {
      const prev = result.studied[id]
      const wrongAt = Math.max(prev?.wrongAt ?? 0, entry.wrongAt ?? 0)
      const hits = [...(prev?.hits ?? []), ...(entry.hits ?? [])].filter(t => t > wrongAt).sort((a,b) => a-b).slice(-3)
      result.studied[id] = { n: (prev?.n ?? 0) + entry.n, at: Math.max(prev?.at ?? 0, entry.at), wrongAt, hits }
    }
    for (const [id,card] of Object.entries(payload.srs)) {
      const prev = result.srs[id]
      if (!prev || (card.at ?? 0) >= (prev.at ?? 0)) result.srs[id] = card
    }
  }
  return result
}

// 기기별 누계만 업로드한다. 내려받은 합계를 재전송하지 않아 재시도해도 중복되지 않는다.
export async function syncHistory(client: SupabaseClient, uid: string) {
  const table = client.from('learning_history')
  const { data, error } = await table.select('id,epoch,updated_at').eq('user_id', uid)
  if (error) {
    if (error.code === 'PGRST205' || error.code === '42P01') throw new Error('학습 기록 동기화를 위해 Supabase schema.sql을 적용해 주세요.')
    throw error
  }
  const local = await db.transaction('rw', db.kv, async () => {
    const part = await ensureHistory()
    if (part.payload.resetAt && !part.payload.resetOwner) {
      part.payload.resetOwner = uid
      await db.kv.put({ key: 'localHistory', value: part })
    }
    return part
  })
  if (local.payload.resetOwner !== uid) {
    delete local.payload.resetAt
    delete local.payload.resetOwner
  }
  const epoch = Math.max(local.epoch, ...data.map(x => x.epoch))
  const others = data.filter(x => x.epoch === epoch && x.id !== local.id)
  const cacheKey = 'historyPeers:' + uid
  let peers: Part[] = (await db.kv.get(cacheKey))?.value ?? []
  const changed = others.filter(x => !peers.some(p => p.id === x.id && p.updated_at === x.updated_at))
  const peersChanged = changed.length > 0 || peers.length !== others.length
  if (changed.length) {
    const rows = await table.select('id,epoch,updated_at,payload').eq('user_id', uid).in('id', changed.map(x => x.id))
    if (rows.error) throw rows.error
    for (const row of rows.data) checkHistory(row.payload)
    peers = [...peers.filter(p => !changed.some(x => x.id === p.id)), ...rows.data]
  }
  peers = peers.filter(p => p.epoch === epoch && others.some(x => x.id === p.id))
  if (local.epoch === epoch && !data.some(x => x.id === local.id && x.updated_at >= local.updated_at)) {
    const sent = await table.upsert({ ...local, user_id: uid }, { onConflict: 'user_id,id' })
    if (sent.error) throw sent.error
  }
  await db.transaction('rw', db.kv, async () => {
    const current = await ensureHistory()
    if (current.epoch > epoch) return
    const owner = (await db.kv.get('historyOwner'))?.value
    if (!peersChanged && current.epoch === epoch && owner === uid) return
    await db.kv.put({ key: 'historyOwner', value: uid })
    if (current.epoch < epoch) {
      const resetAt = Math.max(0, ...peers.map(p => p.payload.resetOwner === uid && Number.isSafeInteger(p.payload.resetAt) ? p.payload.resetAt! : 0))
      if ((!owner || owner === uid) && resetAt > current.epoch && resetAt <= epoch) {
        await resetExamSync()
        await db.kv.where('key').startsWith('entry:').delete()
      }
      current.epoch = epoch
      current.updated_at = Math.max(Date.now(), current.updated_at + 1)
      current.payload = { ...empty(), resetAt, resetOwner: uid }
      await db.kv.put({ key: 'localHistory', value: current })
    }
    await db.kv.put({ key: cacheKey, value: peers })
    await writeHistory(combine([current, ...peers]))
  })
}
