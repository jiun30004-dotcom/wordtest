import { gradeTyping, expandParens } from '../src/lib/grader'
let fail = 0
const t = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
}
t('expand', expandParens('실행(하다)'), ['실행', '실행하다'])
t('fullwidth', expandParens('실행（하다）'), ['실행', '실행하다'])
t('paren: 실행 입력', gradeTyping('실행(하다)', '실행').verdict, 'correct')
t('paren: 실행하다 입력', gradeTyping('실행(하다)', '실행하다').verdict, 'correct')
t('paren: 입력측 괄호', gradeTyping('실행하다', '실행(하다)').verdict, 'correct')
t('partial', gradeTyping('요금, 비율', '요금').verdict, 'partial')
t('partial missing', gradeTyping('요금, 비율', '요금').missing, ['비율'])
t('both', gradeTyping('요금, 비율', '비율; 요금').verdict, 'correct')
t('slash', gradeTyping('이익 / 혜택', '혜택').verdict, 'partial')
t('wrong', gradeTyping('요금, 비율', '집').verdict, 'wrong')
t('empty', gradeTyping('요금', '').verdict, 'wrong')
t('accent', gradeTyping('el niño', 'EL NINO').verdict, 'correct')
t('accent2', gradeTyping('la mañana', 'la manana').verdict, 'correct')
t('acute', gradeTyping('adiós', 'adios').verdict, 'correct')
t('space', gradeTyping('먹다', ' 먹 다 ').verdict, 'correct')
t('whole sentence', gradeTyping('Hello, how are you?', 'hello how are you').verdict, 'correct')
t('paren w/ comma', gradeTyping('공부(하다, 배우다)', '공부').verdict, 'correct')
t('mixed', gradeTyping('소년, 아이', '아이').verdict, 'partial')
if (fail) throw new Error(`${fail} failed`)
