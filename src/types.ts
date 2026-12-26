export type Lang = 'es' | 'en'
/** 기기 간 겹치지 않는 고유 ID (UUID) */
export type ID = string
/** updatedAt: 마지막 수정 시각(ms). 동기화 시 최신 판단에 사용 */
/** 시험·학습을 시작한 화면 (끝나고 돌아갈 곳) */
export type Back = { n: 'folder' | 'set'; id: ID } | { n: 'tests' }

export interface Folder { id?: ID; name: string; lang: Lang; createdAt: number; updatedAt?: number }
export interface WSet { id?: ID; folderId: ID; name: string; createdAt: number; updatedAt?: number }
export interface Word {
  id?: ID
  setId: ID
  folderId: ID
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
  updatedAt?: number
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
  penSize: 's' | 'm' | 'l'
  /** 하루 목표 단어 수 */
  dailyGoal: number
  newCards: number
  cardFolders: ID[] | null
  /** 홈 인사말에 쓰는 닉네임 */
  nickname: string
  /** 세트 정렬: 최신순 / 오래된순 / 이름순 */
  setSort: 'new' | 'old' | 'name'
  /** 세트 보기: 카드 / 촘촘한 목록 */
  setView: 'card' | 'list'
}

export interface Stroke { t: 'p' | 'e'; w: number; p: number[]; pr?: number[] } // p: 정규화(0~1) x,y 쌍, pr: 애플펜슬 필압(0~1)
export type Res = 'o' | 'x' | 'p'
export interface QuizItem { wordId: ID; dir: 'f2k' | 'k2f' }
export interface QuizSession {
  id: string
  title: string
  mode: Mode
  direction: Direction
  shuffle: boolean
  input: InputKind
  strict: boolean
  baseIds: ID[]
  items: QuizItem[]
  pos: number
  typed: Record<number, string>
  ink: Record<number, Stroke[]>
  res: Record<number, Res>
  rev: Record<number, boolean>
  manualInkGrading?: boolean
  recognized?: Record<number, string>
  applied: boolean
  finished: boolean
  ttsAuto: boolean
  startedAt: number
  /** 이 시험으로 숙련 단계가 오른 단어 수 */
  grew?: number
  /** 시험을 시작한 화면 (결과·나가기 후 복귀용) */
  back?: Back
}

/** 동기화 대기열: 로컬에서 바뀌었지만 아직 서버에 올리지 않은 항목 */
export type SyncTable = 'folders' | 'sets' | 'words'
export interface Outbox { key: string; table: SyncTable; id: ID; deleted: 0 | 1; at: number }
