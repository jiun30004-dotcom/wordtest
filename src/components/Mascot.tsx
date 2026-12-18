/** 구름 캐릭터. 그림은 public/mascot/*.webp (투명 배경, 360×360) */
export type Pose =
  | 'hello' // 손 흔들기 + 메모장: 기본 인사
  | 'write' // 책에 쓰기: 공부 중
  | 'listen' // 헤드폰: 발음 듣기
  | 'perfect' // 100% 축하: 만점·목표 달성
  | 'confused' // 갸우뚱: 틀린 게 많을 때
  | 'night' // 담요+스탠드: 늦은 시간
  | 'streak' // 횃불+깃발: 연속 학습
  | 'sleep' // 책 베고 자기: 비어 있음
  | 'cards' // 단어 카드 가방: 단어 넣기

export function Mascot({ pose, size = 96, className = '' }: { pose: Pose; size?: number; className?: string }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}mascot/${pose}.webp`}
      width={size}
      height={size}
      alt=""
      aria-hidden
      draggable={false}
      className={`select-none pointer-events-none shrink-0 ${className}`}
    />
  )
}

/** 빈 화면 안내: 캐릭터 + 문구 */
export function EmptyState({ pose = 'sleep', children, className = '' }: { pose?: Pose; children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col items-center text-center text-sm text-sub py-8 px-6 bg-white/70 border border-dashed border-black/[0.1] rounded-2xl ${className}`}>
      <Mascot pose={pose} size={120} />
      <div className="mt-1">{children}</div>
    </div>
  )
}
