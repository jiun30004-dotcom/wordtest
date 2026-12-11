/**
 * 타이핑 자동 채점 엔진
 * - 복수 뜻 분리: , ; / (괄호 안은 분리하지 않음)
 * - 괄호 자동 확장: "실행(하다)" → ["실행", "실행하다"]
 * - 무시: 전각/반각, 공백, 대소문자, 악센트(á, ñ …), 문장부호
 */

export function norm(s: string): string {
  return s
    .normalize('NFKC')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
}

/** 괄호 표기를 확장해 가능한 모든 표기 변형을 반환 */
export function expandParens(input: string): string[] {
  const s = input.normalize('NFKC')
  const out = new Set<string>()
  const re = /\(([^()]*)\)/
  const walk = (t: string) => {
    if (out.size >= 32) return
    const m = re.exec(t)
    if (!m) { out.add(t); return }
    const before = t.slice(0, m.index)
    const after = t.slice(m.index + m[0].length)
    walk(before + after) // 괄호 통째로 제거
    walk(before + m[1] + after) // 괄호 내용 포함
  }
  walk(s)
  return [...out].map((v) => v.replace(/[()]/g, '')).filter((v) => norm(v) !== '')
}

/** , ; / 로 복수 뜻 분리 (괄호 안의 구분자는 유지) */
export function splitMeanings(input: string): string[] {
  const s = input.normalize('NFKC')
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    if (depth === 0 && (ch === ',' || ch === ';' || ch === '/' || ch === '、')) {
      parts.push(cur)
      cur = ''
    } else cur += ch
  }
  parts.push(cur)
  return parts.map((p) => p.trim()).filter(Boolean)
}

const variantSet = (s: string) => new Set(expandParens(s).map(norm).filter(Boolean))

export type Verdict = 'correct' | 'partial' | 'wrong'
export interface GradeResult {
  verdict: Verdict
  parts: { label: string; ok: boolean }[] // 정답의 각 뜻과 일치 여부 (누락 표시용)
  missing: string[]
}

export function gradeTyping(answer: string, input: string): GradeResult {
  const parts = splitMeanings(answer).map((label) => ({ label, vars: variantSet(label) }))
  const typed = input.trim()
  if (!typed || parts.length === 0) {
    return { verdict: 'wrong', parts: parts.map((p) => ({ label: p.label, ok: false })), missing: parts.map((p) => p.label) }
  }

  // 정답 전체를 그대로 입력한 경우 (예: "Hello, how are you?")
  const whole = variantSet(answer)
  const typedWhole = variantSet(typed)
  if ([...typedWhole].some((v) => whole.has(v))) {
    return { verdict: 'correct', parts: parts.map((p) => ({ label: p.label, ok: true })), missing: [] }
  }

  const given = new Set<string>()
  for (const m of splitMeanings(typed)) for (const v of variantSet(m)) given.add(v)

  const marked = parts.map((p) => ({ label: p.label, ok: [...p.vars].some((v) => given.has(v)) }))
  const missing = marked.filter((p) => !p.ok).map((p) => p.label)
  const verdict: Verdict = missing.length === 0 ? 'correct' : missing.length < marked.length ? 'partial' : 'wrong'
  return { verdict, parts: marked, missing }
}
