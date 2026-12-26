import VokuMotion from './VokuMotion'
import { Check, X, ChevronLeft, RotateCcw, Volume2 } from 'lucide-react'
import type { ID, Word } from '../types'
import { Seg } from './ui'
import { LangBadge } from './Voku'

type Direction = 'f2k' | 'k2f'
type Choice = {
  celebrate: boolean
  encourage: boolean
  options: string[]
  picked: string | null
  choose: (option: string) => void
  advance: () => void
}

type Session = {
  choice?: Choice
  title: string
  word?: Word
  front: string
  answer: string
  dir: Direction
  setDir: (dir: Direction) => void
  flipped: boolean
  flip: () => void
  judge: (known: boolean) => void
  undo: (() => void) | null
  say: (word: Word) => void
  exit: () => void
  fallback: boolean
  pos: number
  length: number
  known: number
  total: number
  missed: Word[]
  restart: (ids?: ID[]) => void
}

export default function DrillSession({
  title, word, front, answer, dir, setDir, flipped, flip, judge, undo, say, exit,
  choice, fallback, pos, length, known, total, missed, restart,
}: Session) {
  const done = pos >= length
  const pct = length ? pos / length * 100 : 0
  return (
    <main className="voku flash-session safe-b">
      <div className="flex flex-col gap-4 md:gap-6 mx-auto w-full max-w-[720px] h-full px-4 md:px-8 pb-4 md:pb-8 pt-2 md:pt-6">
        <header className="shrink-0">
          <div className="flex items-center gap-2">
            <button aria-label="나가기" onClick={exit} className="h-11 w-11 -ml-3 grid place-items-center text-sub"><ChevronLeft /></button>
            <img src={choice ? './voku/mode_test.png' : './voku/mode_flashcards.png'} width={30} alt="" />
            <h1 className="flex-1 truncate font-bold md:text-xl" title={title}>{title}</h1>
            {undo && <button className="h-11 text-xs text-accent font-semibold flex items-center gap-1" onClick={undo}>
              <RotateCcw size={15} />평가 취소
            </button>}
          </div>
          {!!length && <div className="flex gap-3 items-center mt-2 text-xs text-sub tabular-nums">
            <div role="progressbar" aria-label="학습 진행률" aria-valuenow={Math.round(pct)} className="h-2 flex-1 bg-accent-soft rounded-full">
              <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: pct + '%' }} />
            </div>
            <span><b className="text-accent">{Math.min(pos + 1, length)}</b> / {length}</span>
          </div>}
        </header>
        {!length ? (
          <div className="my-auto text-center">
            <img className="mx-auto w-24 mb-4" src="./voku/master.png" alt="" />
            학습할 단어가 없습니다.
            <button className="action mx-auto mt-5" onClick={exit}>돌아가기</button>
          </div>
        ) : done ? (
          <>
            <section className="flex-1 min-h-0 overflow-y-auto">
              <div className="rounded-3xl bg-accent-soft text-center p-6 md:p-10">
                <VokuMotion motion="jump" className="w-28 md:w-36 mx-auto mb-3" />
                <h2 className="text-2xl font-bold">{missed.length ? '한 바퀴 끝!' : '모두 알고 있어요!'}</h2>
                <p className="mt-3 text-sm text-sub">{choice ? '처음에 맞힌 단어' : '처음부터 안 단어'} <b className="text-accent">{known} / {total}</b></p>
              </div>
              {!!missed.length && <h3 className="mt-6 mb-2 font-bold">{choice ? '틀린 단어' : '헷갈린 단어'} <span className="text-accent">{missed.length}</span></h3>}
              {missed.map(m => (
                <div key={m.id} className="flex items-center gap-2 border-t py-3">
                  <div className="flex-1 min-w-0 break-words">
                    <strong>{m.foreign}</strong>
                    <p className="text-sm text-sub">{m.korean}</p>
                  </div>
                  <SoundButton play={() => say(m)} />
                </div>
              ))}
            </section>
            <footer className="grid grid-cols-2 gap-2">
              {!!missed.length && <button className="action primary col-span-2" onClick={() => restart(missed.map(m => m.id!))}>
                <RotateCcw size={17} /> {choice ? '틀린 단어만 다시 풀기' : '헷갈린 것만'}
              </button>}
              <button className="action" onClick={exit}>나가기</button>
              <button className={missed.length ? 'action' : 'action primary'} onClick={() => restart()}>처음부터</button>
            </footer>
          </>
        ) : word && (
          <>
            <div className="shrink-0 mx-auto w-full max-w-sm">
              <Seg className="segments" value={dir} disabled={choice?.picked != null} onChange={next => { if (choice?.picked == null) setDir(next) }} options={[
                { v: 'f2k', label: '외국어 → 한국어' },
                { v: 'k2f', label: '한국어 → 외국어' },
              ]} />
            </div>
            {choice && !fallback ? (
              <ChoiceQuestion key={pos} {...choice} word={word} dir={dir} front={front} answer={answer} say={say} />
            ) : (
              <>
                <section
                  key={pos}
                  className="flash-card cursor-pointer flex-1 min-h-0 overflow-y-auto rounded-3xl bg-accent-soft flex flex-col p-4 md:p-7"
                  onClick={event => {
                    if ((event.target as Element).closest('.flash-tools button')) return
                    // Keyboard and assistive clicks have no pointer position.
                    if (!flipped || event.detail === 0) return flip()
                    const { left, width } = event.currentTarget.getBoundingClientRect()
                    judge(event.clientX >= left + width / 2)
                  }}
                >
                  {fallback && <p className="text-center text-xs text-sub">같은 언어의 보기가 부족해 이 문제는 카드로 연습해요.</p>}
                  <div className="flash-tools flex items-center justify-between">
                    <LangBadge lang={word.lang} />
                    <SoundButton play={() => say(word)} />
                  </div>
                  <button className="flex flex-col flex-auto shrink-0 items-center w-full break-words" aria-expanded={flipped}>
                    <span className="flash-copy flex flex-col flex-auto justify-center items-center py-5 w-full">
                      <strong className="w-full text-[clamp(32px,9vw,50px)] leading-tight">{front}</strong>
                      {flipped ? (
                        <>
                          <span className="my-5 w-12 border-t border-purple-300" />
                          <span className="flash-answer w-full text-[27px] md:text-[33px] font-semibold text-accent">{answer}</span>
                          {word.example && <span className="w-full mt-6 text-base leading-relaxed">
                            {word.example}
                            {word.exampleKo && <span className="block text-sm text-sub mt-1">{word.exampleKo}</span>}
                          </span>}
                        </>
                      ) : (
                        <span className="text-sm text-accent font-semibold mt-6">탭해서 {dir === 'f2k' ? '뜻' : '단어'} 보기</span>
                      )}
                    </span>
                    {flipped && <span className="flex justify-between w-full text-xs text-sub">
                      <span>← 헷갈려요</span><span>알아요 →</span>
                    </span>}
                    <VokuMotion className="w-20 md:w-24 mx-auto shrink-0" />
                  </button>
                </section>
                <footer className="grid grid-cols-2 gap-3">
                  <button className="action text-accent" disabled={!flipped} onClick={() => judge(false)}><RotateCcw size={18} />헷갈려요</button>
                  <button className="action primary" disabled={!flipped} onClick={() => judge(true)}><Check size={20} />알아요</button>
                </footer>
              </>
            )}
          </>
        )}
      </div>
    </main>
  )
}

function SoundButton({ play }: { play: () => void }) {
  return <button aria-label="발음 듣기" className="w-11 h-11 bg-white rounded-xl grid place-items-center text-accent" onClick={play}>
    <Volume2 size={21} />
  </button>
}

function ChoiceQuestion({
  word, dir, front, answer, say, options, picked, choose, advance, celebrate, encourage,
}: Choice & Pick<Session, 'dir' | 'front' | 'answer' | 'say'> & { word: Word }) {
  const answered = picked !== null
  const correct = picked === answer
  const motion = !answered ? 'waiting'
    : !correct ? (encourage ? 'cheer' : 'mistake')
    : celebrate ? 'spin' : 'smile'
  return (
    <>
      <section className="choice-content flex-1 min-h-0 overflow-y-auto flex flex-col gap-4 md:gap-6">
        <div className="choice-prompt flex flex-col flex-auto shrink-0 items-center rounded-3xl bg-accent-soft p-4 md:p-6">
          <div className="flex items-center justify-end w-full min-h-11">
            {dir === 'f2k' && <SoundButton play={() => say(word)} />}
          </div>
          <div className="my-auto w-full text-center py-3">
            <p className="text-sm text-sub">{dir === 'f2k' ? '이 단어의 뜻은?' : '이 뜻의 단어는?'}</p>
            <h2 className="mt-2 font-bold break-words text-[clamp(32px,9vw,48px)] leading-tight">{front}</h2>
          </div>
          <VokuMotion motion={motion} className="w-20 h-20 md:w-28 md:h-28" />
        </div>
        <div className="choice-options grid gap-2.5 md:grid-cols-2 md:gap-3 shrink-0">
          {options.map((option, i) => {
            const right = answered && option === answer
            const wrong = answered && option === picked && !correct
            const style = right ? 'bg-accent-soft text-accent border-[var(--purple)]'
              : wrong ? 'bg-red-50 text-bad border-red-300'
              : answered ? 'bg-white text-sub' : 'bg-white active:bg-accent-soft'
            return (
              <button key={option} disabled={answered} onClick={() => choose(option)}
                className={`flex gap-3 items-center text-left min-h-[60px] md:min-h-[88px] rounded-2xl px-4 py-3 border font-semibold md:text-lg ${style}`}>
                <span className={`shrink-0 grid place-items-center w-7 h-7 rounded-lg text-xs ${right ? 'bg-accent text-white' : wrong ? 'bg-bad text-white' : 'bg-surface text-sub'}`}>
                  {right ? <Check aria-label="정답" size={17} /> : wrong ? <X aria-label="오답" size={17} /> : i + 1}
                </span>
                <span className="min-w-0 break-words">{option}</span>
              </button>
            )
          })}
        </div>
      </section>
      <footer className="choice-feedback flex items-center gap-3 min-h-[52px] shrink-0">
        <p role="status" className="flex-1 text-center text-sm font-semibold text-accent">
          {answered ? correct ? '정답이에요!' : '정답은 ' + (options.indexOf(answer) + 1) + '번이에요' : ''}
        </p>
        {answered && !correct && <button className="action primary flex-1" onClick={advance}>다음</button>}
      </footer>
    </>
  )
}
