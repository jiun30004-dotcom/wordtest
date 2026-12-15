import { db, fixedId, getSettings, registerSampleWords, sampleWordIdByIndex, saveSettings, SAMPLE } from './db'
import type { Lang } from './types'

const ES: [string, string][] = [
  ['hola', '안녕'],
  ['gracias', '고맙습니다'],
  ['la casa', '집'],
  ['el libro', '책'],
  ['comer', '먹다'],
  ['beber', '마시다'],
  ['el niño', '소년, 아이'],
  ['la mañana', '아침'],
  ['el agua', '물'],
  ['trabajar', '일하다'],
  ['la tarifa', '요금, 비율'],
  ['estudiar', '공부(하다)'],
]
const EN: [string, string][] = [
  ['implement', '실행(하다), 이행(하다)'],
  ['rate', '요금, 비율'],
  ['abandon', '버리다; 포기하다'],
  ['accurate', '정확한'],
  ['benefit', '이익 / 혜택'],
  ['consider', '고려하다'],
  ['demand', '요구(하다), 수요'],
  ['efficient', '효율적인'],
  ['figure', '수치, 숫자'],
  ['generate', '생성하다'],
  ['maintain', '유지하다'],
  ['require', '필요로 하다, 요구하다'],
]

registerSampleWords({ es: ES.map((r) => r[0]), en: EN.map((r) => r[0]) })

/** 샘플은 고정 ID 를 써서 여러 기기에서 만들어도 동기화 시 하나로 합쳐진다 */
async function make(lang: Lang, rows: [string, string][]) {
  const now = Date.now()
  const { folder, set, n } = SAMPLE[lang]
  const folderId = fixedId(n * 1000), setId = fixedId(n * 1000 + 1)
  await db.folders.put({ id: folderId, name: folder, lang, createdAt: now })
  await db.sets.put({ id: setId, folderId, name: set, createdAt: now })
  await db.words.bulkPut(
    rows.map(([foreign, korean], i) => ({
      id: sampleWordIdByIndex(lang, i), setId, folderId, lang, foreign, korean, starred: 0 as const, wrongCount: 0, correctCount: 0, createdAt: now + i,
    })),
  )
}

export async function seedSamples() {
  await make('es', ES)
  await make('en', EN)
}

export async function ensureSeed() {
  const st = await getSettings()
  if (st.seeded) return
  if ((await db.folders.count()) === 0) await seedSamples()
  await saveSettings({ seeded: true })
}
