import { parseCsv } from '../src/lib/csv'
let fail = 0
const t = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
}

// 헤더 없는 4열: 단어, 뜻, 예문, 예문 해석
const ex = parseCsv([
  'boca,입,No debes hablar con la boca llena.,입이 가득 찬 상태로 말을 해서는 안 돼요.',
  'cerebro,"뇌, 지능",El cerebro humano es más grande que del mono.,사람의 뇌는 원숭이의 뇌보다 커요.',
  'cuello,목,El chico llevaba una bufanda alrededor del cuello.,그 청년은 목 (주위)에 목도리를 하고 있었어요.',
].join('\n')).rows
t('example: units 없음', ex.map((r) => r.unit), ['', '', ''])
t('example: 예문', ex[0].example, 'No debes hablar con la boca llena.')
t('example: 해석', ex[0].exampleKo, '입이 가득 찬 상태로 말을 해서는 안 돼요.')
t('example: 따옴표 뜻', ex[1].korean, '뇌, 지능')

// 헤더 없는 3열: 단어, 뜻, 세트명(반복)
const un = parseCsv('hola,안녕,Unit 1\ngracias,고맙습니다,Unit 1\ncasa,집,Unit 2\nlibro,책,Unit 2').rows
t('unit: 세트명', un.map((r) => r.unit), ['Unit 1', 'Unit 1', 'Unit 2', 'Unit 2'])
t('unit: 예문 없음', un[0].example, undefined)

// 헤더 있음
const hd = parseCsv('word,meaning,unit,example\nhola,안녕,U1,¡Hola!\ncasa,집,U1,Mi casa.').rows
t('header: unit', hd[1].unit, 'U1')
t('header: example', hd[1].example, 'Mi casa.')

// 2열
t('2열', parseCsv('hola,안녕').rows, [{ foreign: 'hola', korean: '안녕', unit: '' }])

if (fail) throw new Error(`${fail} failed`)
