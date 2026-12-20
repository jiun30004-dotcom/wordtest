import 'fake-indexeddb/auto'
import { createClient } from '@supabase/supabase-js'
import { db, deleteAllData, exportAll, fixedId, importAll } from '../src/db'
import { choices } from '../src/lib/choices'
import { addActivity, dayKey, recordStudy, srsApply, srsSplit } from '../src/lib/progress'
import { readHistory, syncHistory } from '../src/lib/history'
import type { Word, KV } from '../src/types'

Object.defineProperty(globalThis, 'localStorage', { value: { removeItem() {} }, configurable: true })
function check(label: string, ok: boolean) {
  if (!ok) throw new Error(label)
  console.log('ok  ', label)
}
async function rejects(fn: () => Promise<void>) {
  try { await fn() } catch { return true }
  return false
}

const folderId = fixedId(1), setId = fixedId(2), id = fixedId(3)
const word: Word = { id, folderId, setId, lang: 'en', foreign: 'apple', korean: '사과', correctCount: 0, wrongCount: 0, starred: 0, createdAt: 1 }
const es: Word = { ...word, lang: 'es', foreign: 'pera', korean: '배' }
const pool = [word, es, { ...word, foreign: 'pear', korean: '배' }, { ...word, foreign: 'APPLE', korean: '사과나무' }]
const keep = (a: string[]) => a
check('언어 구분과 중복 문제 제외', choices(word,pool,'f2k',keep).join() === '사과,배')
check('역방향 언어 구분', choices(word,pool,'k2f',keep).join() === 'apple,pear')
check('오답 후보 없음', choices(es,pool,'k2f',keep).length === 1)
check('보기 최대 4개', choices(word, [1,2,3,4,5].map(i => ({...word, foreign: 'x'+i, korean: '뜻'+i})), 'f2k', keep).length === 4)

await db.folders.add({ id: folderId, name: '교재', lang: 'en', createdAt: 1 })
await db.sets.add({ id: setId, folderId, name: '첫날', createdAt: 1 })
await db.words.add(word)
await db.kv.put({key:'activeQuiz', value:{id: 'quiz'}})
await db.kv.put({key:'activity', value:{[dayKey()]:2}})
await addActivity(1)
await recordStudy(id)
await srsApply(id,true)
const backup = await exportAll()
check('기존 학습량 이전', backup.history.activity[dayKey()] === 3)
check('새 카드 한도', srsSplit(Array.from({length:20},(_,i)=>({id:fixedId(i+10)})),backup.history.srs).fresh.length === 9)
for (const invalid of [
  { ...backup, sets: [] }, { ...backup, words: [word,word] }, { ...backup, history: {} }, { ...backup, version: 9 },
]) check('불완전한 파일 거부', await rejects(() => importAll(invalid)))
const fail = () => { throw new Error('저장 실패 모의') }
db.words.hook('creating', fail)
check('저장 중 오류 발생', await rejects(() => importAll(backup)))
db.words.hook('creating').unsubscribe(fail)
check('복원 실패 시 단어·시험·학습 기록 보존', !!await db.words.get(id) && !!await db.kv.get('activeQuiz') && (await readHistory()).studied[id].n === 1)

// 실제 Supabase 클라이언트의 HTTP 요청만 대체하고 두 기기의 IndexedDB 상태를 번갈아 로드한다.
const server = new Map<string, any>()
let offline = false
const client = createClient('https://test.invalid', 'test', { auth: { persistSession:false }, global: {
  fetch: async (url, init) => {
    if (offline) return Response.json({message:'offline'}, {status:400})
    if (init?.method === 'POST') {
      const row = JSON.parse(String(init.body))
      server.set(row.id,row)
      return new Response(null,{status:201})
    }
    const query = new URL(String(url)).searchParams
    const ids = query.get('id')
    return Response.json([...server.values()].filter(x => query.get('user_id') === 'eq.'+x.user_id && (!ids || ids.includes(x.id)))
      .map(x => query.get('select')?.includes('payload') ? x : {id:x.id,epoch:x.epoch,updated_at:x.updated_at}))
  },
}})
const sync = () => syncHistory(client, fixedId(10))
async function swap(rows: KV[] = []) {
  const old = await db.kv.toArray()
  await db.kv.clear()
  await db.kv.bulkPut(rows)
  return old
}
await sync()
let a = await swap()
await addActivity(4)
await recordStudy(id)
await sync()
await srsApply(id,true)
offline = true
check('통신 실패 감지', await rejects(sync))
offline = false
await sync()
let b = await swap(a)
await sync()
await sync()
const merged = await readHistory()
check('두 기기 합산 및 재시도 중복 방지', merged.activity[dayKey()] === 7 && merged.studied[id].n === 2)
check('최근 복습 단계 반영', merged.srs[id].box === 1)
await importAll(backup)
await sync()
a = await swap(b)
await sync()
check('복원 이전 기록 재합산 방지', (await readHistory()).activity[dayKey()] === 3)
await deleteAllData()
await sync()
await swap(a)
await sync()
check('전체 초기화 전파', !Object.keys((await readHistory()).srs).length)
await importAll(backup)
check('v3 복원 및 진행 중 시험 정리', (await readHistory()).studied[id].n === 1 && !await db.kv.get('activeQuiz'))
await importAll({ ...backup, version:2, history:undefined })
check('v2 복원 시 학습 기록 유지', (await readHistory()).activity[dayKey()] === 3)
await importAll({app:'wordtest',version:1,folders:[{...backup.folders[0],id:1}],sets:[{...backup.sets[0],id:2,folderId:1}],words:[{...word,id:3,setId:2,folderId:1}]})
check('숫자 ID 백업 호환', (await db.words.toArray())[0].setId === (await db.sets.toArray())[0].id)
