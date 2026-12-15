export interface CsvRow { foreign: string; korean: string; unit: string; example?: string; exampleKo?: string }

function parseRows(text: string, delim: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++ } else q = false
      } else cur += c
    } else if (c === '"') q = true
    else if (c === delim) { row.push(cur); cur = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cur); cur = ''
      rows.push(row); row = []
    } else cur += c
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row) }
  return rows.filter((r) => r.some((x) => x.trim() !== ''))
}

const ALIAS: Record<string, string[]> = {
  foreign: ['foreign', 'word', '외국어', '단어'],
  korean: ['korean', 'meaning', '뜻', '한국어'],
  unit: ['unit', 'set', '세트', '단원'],
  example: ['example', 'sentence', '예문'],
  exampleKo: ['example_ko', 'example_korean', 'translation', '예문 해석', '예문해석', '해석', '번역'],
}

/** 헤더 없는 파일의 3번째 열이 세트 이름처럼 보이는지 (짧고, 같은 값이 여러 행에 반복) */
function looksLikeUnit(values: string[]): boolean {
  const vs = values.map((v) => v.trim()).filter(Boolean)
  if (!vs.length) return false
  const distinct = new Set(vs).size
  return distinct <= Math.max(1, Math.floor(vs.length / 2)) && vs.every((v) => v.length <= 40)
}

export function parseCsv(text: string): { rows: CsvRow[]; error?: string } {
  text = text.replace(/^\uFEFF/, '')
  const first = text.split(/\r?\n/, 1)[0] ?? ''
  const delim = first.includes('\t') && !first.includes(',') ? '\t' : ','
  const data = parseRows(text, delim)
  if (data.length === 0) return { rows: [], error: '내용이 비어 있습니다.' }
  const head = data[0].map((h) => h.trim().toLowerCase())
  const find = (k: string) => head.findIndex((h) => ALIAS[k].includes(h))
  let fi = find('foreign'), ki = find('korean'), ui = find('unit'), ei = find('example'), xi = find('exampleKo')
  let body = data.slice(1)
  if (fi < 0 || ki < 0) {
    // 헤더 없음: 0열=외국어, 1열=뜻.
    // 2열은 반복되는 짧은 값이면 세트명(unit), 아니면 예문 / 3열은 예문 해석
    if (data[0].length < 2) return { rows: [], error: 'foreign, korean 컬럼이 필요합니다.' }
    body = data
    fi = 0; ki = 1; ui = -1; ei = -1; xi = -1
    const cols = Math.max(...data.map((r) => r.length))
    if (cols > 2) {
      if (looksLikeUnit(data.map((r) => r[2] ?? ''))) ui = 2
      else { ei = 2; if (cols > 3) xi = 3 }
    }
  }
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const rows = body
    .map((r) => {
      const row: CsvRow = { foreign: cell(r, fi), korean: cell(r, ki), unit: cell(r, ui) }
      const ex = cell(r, ei), exKo = cell(r, xi)
      if (ex) row.example = ex
      if (exKo) row.exampleKo = exKo
      return row
    })
    .filter((r) => r.foreign && r.korean)
  if (rows.length === 0) return { rows: [], error: '가져올 단어가 없습니다.' }
  return { rows }
}

/** 엑셀(CP949) CSV도 읽을 수 있도록 UTF-8 실패 시 euc-kr 로 디코딩 */
export async function readCsvFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    return new TextDecoder('euc-kr').decode(buf)
  }
}
