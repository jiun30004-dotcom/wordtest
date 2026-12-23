import { single } from './records'
import { ensureHistory } from './history'
import { db, notifyChange } from '../db'
import { addActivity, dayKey, recordStudy, srsApply, srsMiss } from './progress'

// 실행 취소에는 해당 단어와 평가일의 값만 보관한다.
async function snapshot(id: string, day: string) {
  const w = await db.words.get(id)
  if (!w) throw new Error('단어가 삭제되었습니다.')
  const [part, studied, activity, srs] = await db.kv.bulkGet(['localHistory', 'studied', 'activity', 'srs'])
  const own = part?.value.payload
  return {
    counts: { correctCount: w.correctCount, wrongCount: w.wrongCount },
    epoch: part?.value.epoch ?? 0,
    local: { studied: own?.studied[id], activity: own?.activity[day], srs: own?.srs[id] },
    total: { studied: studied?.value[id], activity: activity?.value[day], srs: srs?.value[id] },
  }
}

/** schedule: 카드 평가를 복습 일정에 반영할지. 객관식은 이 값과 상관없이 틀렸을 때만 내일 복습에 넣는다 */
export async function rate(id: string, ok: boolean, schedule: boolean, detail?: { prompt: string; answer: string; picked?: string }) {
  const day = dayKey()
  const mode = detail?.picked === undefined ? 'flash' : 'choice'
  return db.transaction('rw', db.words, db.kv, async () => {
    // 첫 평가 전의 기존 로컬 기록도 취소할 수 있게 기기별 저장소를 초기화한다.
    await ensureHistory()
    const before = await snapshot(id, day)
    const key = ok ? 'correctCount' : 'wrongCount'
    await db.words.update(id, { [key]: before.counts[key] + 1 })
    await recordStudy(id, ok)
    await addActivity(1, day)
    const word = (await db.words.get(id))!
    const entry = await single({ id, ok, prompt: detail?.prompt ?? word.foreign, answer: detail?.answer ?? word.korean,
      given: detail?.picked ?? (ok ? '알아요' : '헷갈려요') }, mode, day)
    if (mode === 'choice') await srsMiss(ok ? [] : [id])
    else if (schedule) await srsApply(id, ok)
    const after = await snapshot(id, day)
    return { id, day, entry, before, after }
  })
}

type Rating = Awaited<ReturnType<typeof rate>>

export async function undoRating({ id, day, entry, before, after }: Rating) {
  await db.transaction('rw', db.words, db.kv, async () => {
    const current = await snapshot(id, day)
    if (JSON.stringify(current) !== JSON.stringify(after)) throw new Error('학습 기록이 변경되어 취소할 수 없습니다.')
    await db.kv.delete('entry:' + entry)
    await db.words.update(id, before.counts)
    const part = (await db.kv.get('localHistory'))!.value
    for (const key of ['activity', 'studied', 'srs'] as const) {
      const entry = key === 'activity' ? day : id
      const total = (await db.kv.get(key))?.value ?? {}
      const local = part.payload[key]
      if (before.local[key] === undefined) delete local[entry]
      else local[entry] = before.local[key]
      if (before.total[key] === undefined) delete total[entry]
      else total[entry] = before.total[key]
      await db.kv.put({ key, value: total })
    }
    part.updated_at = Math.max(Date.now(), part.updated_at + 1)
    await db.kv.put({ key: 'localHistory', value: part })
  })
  notifyChange()
}
