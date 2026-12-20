import 'fake-indexeddb/auto'
import { db } from '../src/db'
import { viewRecords, offset } from '../src/lib/records'

declare const process: { memoryUsage(): {heapUsed:number} }
declare const global: { gc?: () => void }
const today = '2026-12-20'
await db.kv.bulkAdd(Array.from({length:12000}, (_,i) => ({
  key:'entry:'+i, value:{id:String(i),at:i,day:offset(today,-(i%365)),mode:i%10?'flash':'sheet',
  title:'시험', elapsed:100, items:[{id:String(i%500),prompt:'apple',answer:'사과',given:'배',ok:false}]}
})))
for (const view of ['exams','word','stats','errors'] as const) {
  global.gc?.()
  const heap = process.memoryUsage().heapUsed
  const start = performance.now()
  const entries = await viewRecords(view,view==='word'?'1':'',today,today)
  const rows = view === 'exams' ? [] : entries.flatMap(e=>e.items.map((item,index)=>({e,item,index})))
  console.log(view, entries.length, rows.length, Math.round(performance.now()-start),'ms',
    Math.round((process.memoryUsage().heapUsed-heap)/1024),'KiB')
}
