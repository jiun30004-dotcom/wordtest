import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { startUpdates } from './lib/updates'
import App from './App'
import { ensureSeed } from './seed'
import { migrateV1 } from './db'
import { startSync } from './lib/sync'
import '@fontsource-variable/inter'
import './index.css'

startUpdates()
// 사파리의 저장소 자동 정리 방지 요청
navigator.storage?.persist?.()

migrateV1()
  .catch((e) => console.error('데이터 이전 실패', e))
  .then(() => ensureSeed())
  .finally(() => {
  startSync()
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
})
