export interface CsvRow { foreign: string; korean: string; unit: string }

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
}

export function parseCsv(text: string): { rows: CsvRow[]; error?: string } {
  text = text.replace(/^﻿/, '')
  const first = text.split(/\r?\n/, 1)[0] ?? ''
  const delim = first.includes('\t') && !first.includes(',') ? '\t' : ','
  const data = parseRows(text, delim)
  if (data.length === 0) return { rows: [], error: '내용이 비어 있습니다.' }
  const head = data[0].map((h) => h.trim().toLowerCase())
  const find = (k: string) => head.findIndex((h) => ALIAS[k].includes(h))
  let fi = find('foreign'), ki = find('korean'), ui = find('unit')
  let body = data.slice(1)
  if (fi < 0 || ki < 0) {
    // 헤더가 없으면 0열=외국어, 1열=뜻, 2열=unit 으로 간주
    if (data[0].length < 2) return { rows: [], error: 'foreign, korean 컬럼이 필요합니다.' }
    fi = 0; ki = 1; ui = data[0].length > 2 ? 2 : -1
    body = data
  }
  const rows = body
    .map((r) => ({ foreign: (r[fi] ?? '').trim(), korean: (r[ki] ?? '').trim(), unit: ui >= 0 ? (r[ui] ?? '').trim() : '' }))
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
