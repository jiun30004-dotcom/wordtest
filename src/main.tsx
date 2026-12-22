import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { startUpdates } from './lib/updates'
import App from './App'
import { PageBoundary } from './components/Feedback'
import './seed' // 이전 백업의 샘플 단어 ID 매핑만 등록
import { migrateV1 } from './db'
import '@fontsource-variable/inter'
import './index.css'

startUpdates()
// 사파리의 저장소 자동 정리 방지 요청
navigator.storage?.persist?.()

migrateV1()
  .catch((e) => console.error('데이터 이전 실패', e))
  .finally(() => {
  void import('./lib/sync').then(({ startSync }) => startSync()).catch(e => console.error('동기화 시작 실패', e))
  createRoot(document.getElementById('root')!).render(<StrictMode><PageBoundary><App /></PageBoundary></StrictMode>)
})
