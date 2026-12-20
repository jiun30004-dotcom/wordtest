import type { Word } from '../types'

const normalized = (s: string) => s.normalize().trim().toLowerCase()

export function choices(word: Word, pool: Word[], dir: 'f2k' | 'k2f', shuffle: (a: string[]) => string[]) {
  const [front, back] = dir === 'f2k' ? ['foreign', 'korean'] as const : ['korean', 'foreign'] as const
  const answer = word[back]
  const seen = new Set([normalized(answer)])
  const candidates: string[] = []
  for (const other of pool) {
    if (other.lang !== word.lang || normalized(other[front]) === normalized(word[front])) continue
    const key = normalized(other[back])
    if (!key || seen.has(key)) continue
    seen.add(key)
    candidates.push(other[back])
  }
  return shuffle([answer, ...shuffle(candidates).slice(0, 3)])
}
