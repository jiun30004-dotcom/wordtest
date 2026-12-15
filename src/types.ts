export type Lang = 'es' | 'en'
export interface Folder { id?: number; name: string; lang: Lang; createdAt: number }
export interface WSet { id?: number; folderId: number; name: string; createdAt: number }
export interface Word {
  id?: number
  setId: number
  folderId: number
  lang: Lang
  foreign: string
  korean: string
  /** 예문 (선택) */
  example?: string
  /** 예문 해석 (선택) */
  exampleKo?: string
  starred: 0 | 1
  wrongCount: number
  correctCount: number
  createdAt: number
}
export interface KV { key: string; value: any }

export type Mode = 'sheet' | 'focus' | 'tts'
export type Direction = 'f2k' | 'k2f' | 'cross'
export type InputKind = 'pen' | 'type'

export interface Settings {
  gradeMode: 'strict' | 'lenient'
  enVoice: 'en-GB' | 'en-US'
  fingerWrite: 'auto' | 'on' | 'off' // 아이패드는 auto=펜슬만, 아이폰은 auto=손가락
  ttsAuto: boolean
  direction: Direction
  shuffle: boolean
  input: InputKind
  seeded: boolean
}

export interface Stroke { t: 'p' | 'e'; w: number; p: number[] } // p: 정규화(0~1) x,y 쌍
export type Res = 'o' | 'x' | 'p'
export interface QuizItem { wordId: number; dir: 'f2k' | 'k2f' }
export interface QuizSession {
  id: string
  title: string
  mode: Mode
  direction: Direction
  shuffle: boolean
  input: InputKind
  strict: boolean
  baseIds: number[]
  items: QuizItem[]
  pos: number
  typed: Record<number, string>
  ink: Record<number, Stroke[]>
  res: Record<number, Res>
  rev: Record<number, boolean>
  applied: boolean
  finished: boolean
  ttsAuto: boolean
  startedAt: number
  /** 시험을 시작한 화면 (결과·나가기 후 복귀용) */
  back?: { n: 'folder' | 'set'; id: number }
}
