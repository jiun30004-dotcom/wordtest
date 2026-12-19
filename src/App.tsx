import type { ID } from './types'
import { lazy, Suspense, useCallback, useState } from 'react'
import Home from './pages/Home'
import FolderPage from './pages/FolderPage'
import SetPage from './pages/SetPage'
import type { DrillKind } from './pages/Drill'
// 홈·폴더·세트 말고는 필요할 때 내려받는다 (첫 화면이 빨리 뜸)
const Quiz = lazy(() => import('./pages/Quiz'))
const Study = lazy(() => import('./pages/Study'))
const Drill = lazy(() => import('./pages/Drill'))
const Result = lazy(() => import('./pages/Result'))
const Settings = lazy(() => import('./pages/Settings'))

export type Route =
  | { n: 'home' }
  | { n: 'folder'; id: ID }
  | { n: 'set'; id: ID }
  | { n: 'quiz' }
  | { n: 'study'; ids: ID[]; title: string; back?: { n: 'folder' | 'set'; id: ID } }
  | { n: 'drill'; kind: DrillKind; ids: ID[]; title: string; back?: { n: 'folder' | 'set'; id: ID }; cram?: boolean }
  | { n: 'result' }
  | { n: 'settings' }

const load = (): Route => {
  // 사파리 PWA 새로고침 시 풀던 시험으로 복귀
  if (localStorage.getItem('inQuiz')) return { n: 'quiz' }
  try { return JSON.parse(sessionStorage.getItem('route') ?? '') as Route } catch { return { n: 'home' } }
}

export default function App() {
  const [route, setRoute] = useState<Route>(load)
  const go = useCallback((r: Route) => {
    sessionStorage.setItem('route', JSON.stringify(r))
    window.scrollTo(0, 0)
    setRoute(r)
  }, [])

  const page = (() => {
    switch (route.n) {
      case 'folder': return <FolderPage id={route.id} go={go} />
      case 'set': return <SetPage id={route.id} go={go} />
      case 'quiz': return <Quiz go={go} />
      case 'study': return <Study go={go} ids={route.ids} title={route.title} back={route.back} />
      case 'drill': return <Drill go={go} kind={route.kind} ids={route.ids} title={route.title} back={route.back} cram={route.cram} />
      case 'result': return <Result go={go} />
      case 'settings': return <Settings go={go} />
      default: return <Home go={go} />
    }
  })()
  return <Suspense fallback={null}>{page}</Suspense>
}
