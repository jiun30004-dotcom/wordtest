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
await importAll({...backup,version:3,entries:undefined})
check('v3 복원 및 진행 중 시험 정리', (await readHistory()).studied[id].n === 1 && !await db.kv.get('activeQuiz'))
await importAll({ ...backup, version:2, history:undefined })
check('v2 복원 시 학습 기록 유지', (await readHistory()).activity[dayKey()] === 3)
await importAll({app:'wordtest',version:1,folders:[{...backup.folders[0],id:1}],sets:[{...backup.sets[0],id:2,folderId:1}],words:[{...word,id:3,setId:2,folderId:1}]})
check('숫자 ID 백업 호환', (await db.words.toArray())[0].setId === (await db.sets.toArray())[0].id)

// 매일 학습: 대상을 바꿔도 새 카드 할당량은 하루 전체에서 차감한다.
const { rate, undoRating } = await import('../src/lib/rating')
const { weakWord, recordBatch } = await import('../src/lib/progress')
const wid = (await db.words.toArray())[0].id!
const prior = await readHistory()
check('복습 전용 설정', srsSplit([{id:wid}], {}, 0).fresh.length === 0)
check('다른 세트에서도 오늘 시작량 차감', srsSplit([{id:wid}], prior.srs, 1).fresh.length === 0)
const first = await rate(wid, false, true)
check('카드 오답과 일정 저장', !!(await readHistory()).studied[wid].wrongAt && !!(await readHistory()).srs[wid])
await undoRating(first)
check('첫 평가 취소로 학습량·일정·점수 복원', JSON.stringify(await readHistory()) === JSON.stringify(prior) && (await db.words.get(wid))?.wrongCount === 0)
await rate(wid,false,true)
const again = await rate(wid,false,false)
const weak = async () => weakWord((await db.words.get(wid))!, (await readHistory()).studied)
check('2회 오답 시 취약',await weak())
await recordBatch([{id:wid,ok:true},{id:wid,ok:true}])
await recordStudy(wid)
check('필기는 정답 연속 횟수에서 제외',await weak())
check('이후 기록을 덮어쓰는 취소 차단',await rejects(()=>undoRating(again)))
const last = await rate(wid,true,true)
check('3회 연속 정답 시 졸업',!await weak())
await undoRating(last)
check('평가 취소 시 취약 상태도 복구',await weak())
await rate(wid,true,true)
await rate(wid,false,false)
check('졸업 후 다시 틀리면 재진입',await weak())
await sync()
const saved = await swap()
await sync()
check('다른 기기에서 오늘의 오답 확인', !!(await readHistory()).studied[wid]?.wrongAt)
await swap(saved)

const { complete, saveDraft, records, viewRecords, retryIds, score, forecast, offset, writing } = await import('../src/lib/records')
const { loadSession, startQuiz } = await import('../src/lib/quiz')
Object.defineProperty(globalThis, 'localStorage', { value: { removeItem() {}, setItem() {} }, configurable: true })
await importAll(backup)
await startQuiz({wordIds:[id,id], title:'복습', mode:'sheet'})
const draft = (await loadSession())!
draft.strict = true
draft.items[0].dir = 'f2k'
draft.typed[0] = '과일'
draft.rev[0] = true
draft.res[0] = 'p'
draft.res[1] = 'x'
await saveDraft(draft)
const resumed = (await loadSession())!
check('임시저장 후 재개', resumed.typed[0] === '과일' && !(await records()).length)
const shown = new Map([[id,word]])
check('미채점 답안은 결과 저장 차단', await rejects(() => complete({ ...resumed, res:{} }, shown)) && !(await records()).length)
db.kv.hook('creating', fail)
check('상세 저장 실패 감지',await rejects(()=>complete(resumed,shown)))
db.kv.hook('creating').unsubscribe(fail)
check('완료 실패 시 점수 롤백', (await db.words.get(id))!.wrongCount===0 && !(await loadSession())!.applied)
await Promise.all([complete(resumed,shown),complete(resumed,shown)])
await saveDraft(draft)
const exams = await records()
check('중복 완료 및 늦은 임시 저장 방지', exams.length===1 && (await loadSession())!.finished && (await db.words.get(id))!.wrongCount===1)
const items = exams[0].items
check('미채점 제외 및 엄격 부분 정답',items.length===1 && items[0].partial===true && !items[0].ok)
check('오답 재시험 중복 제거', retryIds([...items,...items],shown).join()===id)
await startQuiz({wordIds:[id], title:'관대', mode:'focus'})
const next = (await loadSession())!
next.rev[0]=true
next.res[0]='p'
next.strict=false
await complete(next,shown)
await writing(word)
check('관대 부분 정답 포함 및 필기 분모 제외',score((await records()).flatMap(e=>e.items)).pct==='50%')
const rating = await rate(id,false,false,{prompt:'apple',answer:'사과',picked:'배'})
check('객관식 선택 답 저장',(await records()).some(e=>e.mode==='choice' && e.items[0].given==='배'))
await undoRating(rating)
check('평가 취소 시 상세 기록 삭제',(await records()).length===3)
await db.words.update(id,{korean:'수정'})
await db.words.delete(id)
check('삭제 후 당시 정답 유지 및 재시험 제외',(await records()).find(e=>e.id===draft.id)!.items[0].answer==='사과' && !retryIds(items,new Map()).length)
const archive = JSON.parse(JSON.stringify(await exportAll()))
await deleteAllData()
check('초기화 시 상세 삭제',!(await records()).length)
await importAll(archive)
check('복원 후 단어별 색인', (await viewRecords('word',id,dayKey(),dayKey())).length===3)
check('시험 페이지 추가 조회 감지', (await viewRecords('exams','',dayKey(),dayKey(),1)).length===2)
check('달력의 과거 선택일 조회', (await viewRecords('stats','',offset(dayKey(),90),dayKey())).length===3)
check('기본 오답 기간 제한', !(await viewRecords('errors','',offset(dayKey(),8),dayKey())).length)
check('v4 상세 복원',(await records()).length===3)
check('잘못된 상세 거부',await rejects(()=>importAll({...archive,entries:[{...exams[0],items:[{}]}]})))
db.words.hook('creating',fail)
await rejects(()=>importAll(backup))
db.words.hook('creating').unsubscribe(fail)
check('복원 실패 시 상세 보존',(await records()).length===3)
await importAll({...backup,version:2})
check('구버전 복원 시 상세 유지',(await records()).length===3)
check('자정 및 윤년 월말',dayKey(new Date(2024,1,29,23,59))==='2024-02-29' && offset('2024-02-29',1)==='2024-03-01' && offset('2027-01-01',-1)==='2026-12-31')
const plan = forecast([word,{...word,id:'b'},{...word,id:'c',folderId:'x'},{...word,id:'d'}],{
  [id]:{box:0,due:'2026-12-30'}, b:{box:0,due:'2026-12-31'}, c:{box:0,due:'2027-01-01'}, d:{box:0,due:'2027-01-06'}
},[folderId],'2026-12-31')
check('밀린 카드 분리 및 폴더별 7일 일정',plan.overdue===1 && [...plan.counts.values()].join()==='1,0,0,0,0,0,1')

for (const version of [3,4]) {
  server.clear()
  await swap()
  await db.kv.add({key:'entry:'+draft.id,value:exams[0]})
  await sync()
  a = await swap()
  await db.kv.add({key:'entry:'+next.id,value:archive.entries.find((e:any)=>e.id===next.id)})
  await sync()
  b = await swap(a)
  db.words.hook('creating',fail)
  await rejects(()=>importAll(backup))
  db.words.hook('creating').unsubscribe(fail)
  await sync()
  check('실패 후 두 기기 원본 유지', (await records())[0]?.id===draft.id && b.some(x=>x.key==='entry:'+next.id))
  await importAll({...backup,version,entries:version===4?[exams[0]]:undefined})
  await sync()
  a = await swap(b)
  await sync()
  await sync()
  check('v'+version+' 복원 후 다른 기기 시험 보존',(await records())[0]?.id===next.id)
  b = await swap(a)
  await deleteAllData()
  await sync()
  await swap(b)
  await sync()
  check('명시적 초기화 후 다른 기기 시험 삭제',!(await records()).length)
}

await syncHistory(client,fixedId(11))
check('계정 전환 시 초기화 명령 전송 차단', [...server.values()].some(row=>row.user_id===fixedId(11) && !row.payload.resetAt))
await swap()
await db.kv.add({key:'entry:'+draft.id,value:exams[0]})
server.clear()
server.set('legacy',{id:'legacy',user_id:fixedId(10),epoch:1,updated_at:1,payload:backup.history})
await sync()
check('구버전의 삭제 표시 없는 누계 교체 시 답안 유지', (await records())[0]?.id===draft.id)
check('상세 답안 미전송', [...server.values()].every(row=>!JSON.stringify(row).includes('과일')))

// v1 저장소에 색인 없는 기존 상세 기록을 넣어 업그레이드한다.
const {default:Dexie} = await import('dexie')
await db.delete()
const legacy = new Dexie('wordtest2')
legacy.version(1).stores({kv:'key'})
await legacy.table('kv').add({key:'entry:'+draft.id,value:exams[0]})
legacy.close()
await db.open()
check('기존 시험 색인 생성 및 답안 보존',(await viewRecords('word',id,dayKey(),dayKey()))[0]?.items[0].given==='과일')

const { importWords, moveWords, planImport } = await import('../src/lib/wordTransfer')
const apple = { file: 0, setName: 'A', unit: '', foreign: ' Apple ', korean: '사과' }
const batch = [apple, apple, { ...apple, file: 1, setName: 'B' }, { ...apple, korean: '사과하다', file: 1 }]
const csvPlan = planImport(batch, [es], 'en', false)
check('파일 내·파일 간 중복 구분과 다른 뜻 유지', csvPlan.counts.within === 1 && csvPlan.counts.across === 1 && csvPlan.accepted.length === 2)
check('다른 언어 유지', planImport([apple], [{...word,lang:'es'}], 'en', false).accepted.length === 1)
check('폴더 중복 우선 집계와 모두 가져오기', planImport(batch,[word],'en',true).counts.folder === 3 && planImport(batch,[word],'en',true).accepted.length === 4)
await db.words.clear()
await db.folders.clear()
await db.sets.clear()
db.words.hook('creating',fail)
check('CSV 저장 실패', await rejects(async () => { await importWords(batch,'new','test','en',false) }))
db.words.hook('creating').unsubscribe(fail)
check('CSV 실패 시 폴더와 세트 롤백', !(await db.folders.count()) && !(await db.sets.count()))
const folderA = (await importWords(batch,'new','test','en',false))!
check('중복만 있는 세트 제외', await db.sets.count() === 1 && await db.words.count() === 2)
check('재등록 시 빈 세트 방지', !await importWords(batch,folderA,'test','en',false) && await db.sets.count() === 1)
const folderB = (await importWords([apple],'new','dest','en',false))!
await importWords([apple],'new','es','es',false)
const destination = (await db.sets.where('folderId').equals(folderB).first())!.id!
const source = (await db.sets.where('folderId').equals(folderA).first())!.id!
const spanish = (await db.sets.filter(s=>s.folderId!==folderA && s.folderId!==folderB).first())!.id!
await db.words.put({...word,folderId:folderA,setId:source,foreign:'pear',starred:1,correctCount:4,wrongCount:2})
await srsApply(id,true)
const schedule = (await readHistory()).srs[id]
const selected = await db.words.where('setId').equals(source).primaryKeys()
check('다른 언어 이동 거부',await rejects(async()=>{await moveWords(source,spanish,selected)}))
check('삭제된 단어 포함 시 일괄 취소',await rejects(async()=>{await moveWords(source,destination,[id,'missing'])}))
await db.outbox.clear()
check('선택 이동 시 중복은 원본에 유지',await moveWords(source,destination,selected)===2 && await db.words.where('setId').equals(source).count()===1)
const moved = (await db.words.get(id))!
check('ID·별표·점수 유지와 폴더 갱신',moved.starred===1 && moved.correctCount===4 && moved.wrongCount===2 && moved.folderId===folderB && moved.setId===destination)
check('복습 일정과 상세 답안 보존',JSON.stringify(schedule)===JSON.stringify((await readHistory()).srs[id]) && (await viewRecords('word',id,dayKey(),dayKey()))[0]?.items[0].given==='과일')
check('동기화 대기열에 이동한 두 단어 갱신',await db.outbox.count()===2 && (await db.outbox.get('words:'+id))?.deleted===0)
check('단일 이동',await moveWords(destination,source,[id])===1 && (await db.words.get(id))?.folderId===folderA)

const { seedSamples } = await import('../src/seed')
const { deleteFolder, sampleWordIdByIndex } = await import('../src/db')
const sampleId = fixedId(2000), sampleWord = sampleWordIdByIndex('en', 0)
check('샘플 모듈 로드 시 자동 생성 없음', !await db.folders.get(sampleId))
check('설정에서만 샘플 추가', await seedSamples())
await db.words.update(sampleWord, {starred:1, correctCount:7})
check('샘플 재추가 시 기존 점수 유지', !await seedSamples() && (await db.words.get(sampleWord))?.correctCount===7)
await moveWords(fixedId(2001),destination,[sampleWord])
await deleteFolder(sampleId)
db.close()
await db.open()
check('재실행 후 샘플 삭제 및 동기화 대기 유지', !await db.folders.get(sampleId) && (await db.outbox.get('folders:'+sampleId))?.deleted===1)
await seedSamples()
const kept = await db.words.get(sampleWord)
check('수동 추가 시 옮긴 단어 보존', kept?.setId===destination && kept.starred===1 && kept.correctCount===7)

// 시험 기록 전송은 기기별 동의 후에만 가능하다.
{
  const { configureExams, queueExam, setExamAccount, syncExams, withCloudExams, examPref } = await import('../src/lib/examSync')
  const uid = fixedId(710), other = fixedId(711)
  const e = { id: fixedId(712), title:'시험', at:100, day:'2026-01-01', elapsed:50, mode:'focus' as const,
    items:[{ id:fixedId(713), prompt:'집', answer:'house', given:'home', ok:false }] }
  let sends = 0, fail = false, switchUser = false, removed = false
  let body = ''
  const remote = {
    async rpc(_: string, args: { exams: unknown[]; purge: boolean }) {
      sends++
      body = JSON.stringify(args.exams)
      if (fail) throw new Error('offline')
      if (switchUser) setExamAccount(other)
      return { data: args.purge ? [] : [{ entry_id:e.id, payload:removed ? null : e, revision:sends }] }
    },
  } as unknown as typeof client
  await db.kv.clear()
  setExamAccount(uid)
  await db.kv.add({ key:'entry:'+e.id, value:e })
  await queueExam(e.id)
  const run = () => syncExams(remote,uid)
  const list = () => withCloudExams(uid, [], '', 30)
  await run()
  check('비동의 시 시험 전송 없음', sends === 0)
  await configureExams(uid,'questions')
  await run()
  check('과거 기록 별도 동의 및 답안 수신 차단', body==='[]' && (await list())[0].items[0].given==='')
  await configureExams(uid,'questions',true)
  fail = true
  check('오프라인 시험 대기',await rejects(run))
  fail = false
  await run()
  check('재시도 시 답안 제외', body.includes(e.id) && !body.includes('given') && !body.includes('home'))
  await run()
  check('재전송 방지 및 중복 제거',body==='[]' && (await withCloudExams(uid,[e],'',30)).length===1)
  await configureExams(uid,'answers')
  await queueExam(e.id)
  switchUser = true
  await run()
  check('계정 전환 후 지연 응답 무시',(await examPref(uid))?.cursor===0 && !(await list()).length)
  await configureExams(other,'answers',true)
  await syncExams(remote,other)
  check('다른 계정의 시험 업로드 제외',body==='[]')
  switchUser = false
  setExamAccount(uid)
  await run()
  check('동의 후 답안 포함',body.includes('home') && (await list())[0].items[0].given==='home')
  removed = true
  await run()
  check('삭제 전파 후 원본 유지',!(await list()).length && !!await db.kv.get('entry:'+e.id))
  const backup = await exportAll()
  await importAll(backup)
  check('복원 후 동의 및 대기 목록 초기화',!await examPref(uid) && !(await db.kv.where('key').startsWith('examQueue:').count()))
  await configureExams(uid,'purge')
  await run()
  check('서버 사본 삭제 완료 후 비활성화',(await examPref(uid))?.mode==='off')
}

// 어느 화면에서 시작하든 풀던 시험은 사용자가 확인해야만 교체된다.
{
  let asked = 0, answer = false
  Object.defineProperty(globalThis, 'confirm', { value: () => { asked++; return answer }, configurable: true })
  const start = (title: string) => startQuiz({ wordIds:[id], title, mode:'sheet' })
  await db.kv.delete('activeQuiz')
  await start('풀던 시험')
  check('풀던 시험이 없으면 묻지 않음', asked===0 && (await loadSession())?.title==='풀던 시험')
  const open = (await loadSession())!
  open.ink[0] = [{ t:'p', w:3, p:[0.1,0.1,0.2,0.2] }]
  await saveDraft(open)
  const cancelled = await start('새 시험')
  check('교체를 취소하면 풀던 시험과 필기 유지', JSON.stringify(await loadSession())===JSON.stringify(open))
  check('취소하면 시작하지 않았다고 알림', asked===1 && cancelled===false)
  answer = true
  const replaced = await start('새 시험')
  check('확인하면 새 시험으로 교체', asked===2 && replaced===true && (await loadSession())?.title==='새 시험')
  await db.kv.put({ key:'activeQuiz', value:{ ...(await loadSession())!, finished:true } })
  await start('재시험')
  check('끝난 시험은 묻지 않고 교체', asked===2 && (await loadSession())?.title==='재시험')
  await db.kv.delete('activeQuiz')
  const taps = await Promise.all([start('첫 번째'), start('두 번째')])
  check('연달아 눌러도 한 번만 시작', asked===2 && taps.filter(Boolean).length===1 && (await loadSession())?.title==='첫 번째')
}

// 인식이 끝나기 전까지 필기는 미채점이다.
{
  const { revealItems, prepareGrading, gradeInk, isWrong } = await import('../src/lib/quiz')
  const ink = { 0:[{ t:'p' as const, w:3, p:[0.1,0.1,0.2,0.2] }] }
  const open = (over: Partial<typeof draft>) => revealItems({ ...draft, input:'pen', ink, typed:{}, res:{}, rev:{},
    items:[{ wordId:id, dir:'f2k' }, { wordId:id, dir:'f2k' }], ...over }, [0,1], new Map([[id,word]]))
  check('집중 쓰기 필기는 인식 전까지 미채점', open({ mode:'focus' }).rev[0] && !open({ mode:'focus' }).res[0])
  check('받아쓰기 필기는 인식 전까지 미채점', open({ mode:'tts' }).rev[0] && !open({ mode:'tts' }).res[0])
  check('빈칸은 바로 오답', open({ mode:'focus' }).res[1]==='x')
  const sheet = open({ mode:'sheet' })
  check('시험지 필기는 인식 전까지 미채점', sheet.rev[0] && !sheet.res[0] && sheet.res[1]==='x')
  check('입력 방식 변경 후에도 필기 답안은 미채점', !open({mode:'sheet',input:'type'}).res[0])
  const read = (text: string, confidence = 0.97) => ({ text, confidence })
  const correct = gradeInk(sheet, 0, '사과', read('사과'))
  const wrong = gradeInk(sheet, 0, '사과', read('배'))
  check('필기 인식 정답과 오답 구분', correct.res[0]==='o' && isWrong(wrong,0) && wrong.recognized?.[0]==='배')
  check('인식 결과가 불확실하면 직접 확인', !gradeInk(sheet,0,'사과',read('사과',0.5)).res[0])
  check('기호만 인식하면 직접 확인', !gradeInk(sheet,0,'사과',read('.')).res[0])
  check('늦은 인식 결과가 직접 채점한 오답을 덮어쓰지 않음', gradeInk({ ...sheet,res:{0:'x'} },0,'사과',read('사과')).res[0]==='x')
  check('집중 쓰기 필기도 부분 정답 적용', gradeInk(open({mode:'focus'}),0,'사과, 애플',read('사과')).res[0]==='p')
  check('받아쓰기 스페인어 필기도 기존 채점 규칙 적용', gradeInk(open({mode:'tts'}),0,'niño',read('NINO')).res[0]==='o')
  check('필기가 없는 칸은 인식 대상에서 제외', gradeInk(sheet,1,'사과',read('사과')).res[1]==='x')
  const old = { ...sheet, manualInkGrading:undefined, res:{ 0:'o' as const, 1:'x' as const } }
  const updated = prepareGrading(old)
  check('진행 중인 이전 시험의 자동 정답만 다시 확인', !updated.res[0] && updated.res[1]==='x')
  check('직접 맞음으로 채점한 필기는 재개해도 유지', prepareGrading({ ...updated, res:old.res }).res[0]==='o')
  check('완료된 이전 시험은 보존', prepareGrading({ ...old, finished:true }).res[0]==='o')
  const typed = open({ mode:'focus', input:'type', ink:{}, typed:{ 0:'사과', 1:'배' } })
  check('타이핑은 바로 채점', typed.res[0]==='o' && typed.res[1]==='x')
  check('이미 채점한 답은 유지', open({ mode:'sheet', rev:{ 0:true }, res:{ 0:'x' } }).res[0]==='x')
}

// 시험과 객관식에서 틀린 단어만 내일 복습에 넣는다. 맞힌 단어의 일정과 하루 새 카드 수는 그대로 둔다.
{
  const { editHistory } = await import('../src/lib/history')
  const [unseen, passed, slipped, learned, mixed, picked] = [801,802,803,804,805,806].map(fixedId)
  const others = Array.from({ length:20 }, (_,i) => ({ id:fixedId(i+820) }))
  const tomorrow = offset(dayKey(),1), old = { box:3, due:offset(dayKey(),9), born:'2026-01-01', at:1 }
  const srs = async () => (await readHistory()).srs
  const same = (a: unknown, b: unknown) => JSON.stringify(a)===JSON.stringify(b)
  await db.kv.clear()
  await db.words.bulkPut([unseen,passed,slipped,learned,mixed,picked].map((id,i) => ({ ...word, id, foreign:'단어'+i })))
  await editHistory('srs', (local, total) => { for (const id of [slipped,learned,picked]) local[id] = total[id] = { ...old } })
  const take = async (answers: [string, 'o'|'x'|'p'][], strict = true) => {
    await startQuiz({ wordIds:answers.map(([id]) => id), title:'복습 일정', mode:'sheet' })
    const s = (await loadSession())!
    s.strict = strict
    s.items = answers.map(([wordId]) => ({ wordId, dir:'f2k' as const }))
    answers.forEach(([,r],i) => { s.rev[i] = true; s.res[i] = r })
    return () => complete(s, new Map())
  }
  const lateFail = (_: unknown, key: string) => { if (key==='activeQuiz') throw new Error('저장 실패 모의') }
  const finish = await take([[unseen,'x'],[passed,'o'],[slipped,'x'],[learned,'o'],[mixed,'x'],[mixed,'o']])
  db.kv.hook('updating', lateFail)
  check('시험 저장이 실패하면 복습 일정도 그대로', await rejects(finish) && !(await srs())[unseen] && same((await srs())[slipped],old))
  db.kv.hook('updating').unsubscribe(lateFail)
  await finish()
  const after = await srs()
  check('시험에서 틀린 단어는 내일 복습', after[unseen]?.box===0 && after[unseen].due===tomorrow)
  check('외우던 단어도 틀리면 내일부터 다시', after[slipped].box===0 && after[slipped].due===tomorrow && after[slipped].born==='2026-01-01')
  check('맞힌 단어의 일정은 그대로', !after[passed] && same(after[learned],old))
  check('같은 단어를 한 번이라도 틀리면 내일 복습', after[mixed]?.due===tomorrow)
  check('틀린 단어가 들어와도 오늘 새 카드 수 유지', srsSplit(others,after,10).fresh.length===10)
  await srsApply(unseen,true)
  check('들어온 단어를 카드로 복습해도 새 카드 수 유지', srsSplit(others,await srs(),10).fresh.length===10)
  await (await take([[passed,'p']],false))()
  check('관대 모드의 부분 정답은 복습에 넣지 않음', !(await srs())[passed])
  await (await take([[passed,'p']],true))()
  check('엄격 모드의 부분 정답은 내일 복습', (await srs())[passed]?.due===tomorrow)
  const choice = (ok: boolean) => rate(picked, ok, false, { prompt:'단어', answer:'사과', picked:ok ? '사과' : '배' })
  await choice(true)
  check('객관식 정답은 일정 유지', same((await srs())[picked],old))
  const missed = await choice(false)
  check('객관식 오답은 내일 복습', (await srs())[picked].box===0 && (await srs())[picked].due===tomorrow)
  await undoRating(missed)
  check('객관식 평가를 취소하면 일정 복구', same((await srs())[picked],old))
  await rate(picked,false,false)
  check('일정에 반영하지 않는 카드 복습은 그대로', same((await srs())[picked],old))
}
