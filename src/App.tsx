import { LoadingState } from './components/Feedback'
import type { Back, ID } from './types'
import { lazy, Suspense, useCallback, useState } from 'react'
import Home from './pages/Home'
import FolderPage from './pages/FolderPage'
import SetPage from './pages/SetPage'
import Library from './pages/Library'
import TabBar, { TAB_H, tabOf } from './components/TabBar'
import { canLeave } from './lib/navGuard'
import type { DrillKind } from './pages/Drill'
// 홈·폴더·세트 말고는 필요할 때 내려받는다 (첫 화면이 빨리 뜸)
const Quiz = lazy(() => import('./pages/Quiz'))
const Study = lazy(() => import('./pages/Study'))
const Drill = lazy(() => import('./pages/Drill'))
const Result = lazy(() => import('./pages/Result'))
const Records = lazy(() => import('./pages/Records'))
const Tests = lazy(() => import('./pages/Tests'))
const Settings = lazy(() => import('./pages/Settings'))

export type Route =
  | { n: 'home' }
  | { n: 'folders' }
  | { n: 'tests' }
  | { n: 'records'; view: 'stats' | 'exams' | 'errors' | 'word'; id?: ID }
  | { n: 'folder'; id: ID }
  | { n: 'set'; id: ID; focus?: ID }
  | { n: 'quiz' }
  | { n: 'study'; ids: ID[]; title: string; back?: Back }
  | { n: 'drill'; kind: DrillKind; ids: ID[]; title: string; back?: Back; cram?: boolean }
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
    if (!canLeave()) return
    sessionStorage.setItem('route', JSON.stringify(r))
    window.scrollTo(0, 0)
    setRoute(r)
  }, [])

  const page = (() => {
    switch (route.n) {
      case 'folders': return <Library go={go} />
      case 'records': return <Records key={route.view + ":" + (route.id ?? "")} route={route} go={go} />
      case 'tests': return <Tests go={go} />
      case 'folder': return <FolderPage id={route.id} go={go} />
      case 'set': return <SetPage focus={route.focus} id={route.id} go={go} />
      case 'quiz': return <Quiz go={go} />
      case 'study': return <Study go={go} ids={route.ids} title={route.title} back={route.back} />
      case 'drill': return <Drill go={go} kind={route.kind} ids={route.ids} title={route.title} back={route.back} cram={route.cram} />
      case 'result': return <Result go={go} />
      case 'settings': return <Settings go={go} />
      default: return <Home go={go} />
    }
  })()
  const tab = tabOf(route)
  return (
    <Suspense fallback={<div className="min-h-dvh grid place-items-center bg-[#FCFCFF]"><LoadingState /></div>}>
      {tab ? <div className={["home", "folders", "folder", "set", "tests", "records", "settings"].includes(route.n) ? "voku" : undefined} style={{ paddingBottom: `calc(${TAB_H}px + env(safe-area-inset-bottom))` }}>{page}</div> : page}
      {tab && <TabBar active={tab} go={go} />}
    </Suspense>
  )
}
