import { useSyncExternalStore } from 'react'
import { applyUpdate, checkUpdate, subscribe, updateStatus } from '../lib/updates'
import { Btn } from './ui'

export function UpdateCard({ dirty }: { dirty: boolean }) {
  const state = useSyncExternalStore(subscribe, updateStatus)
  const standalone = matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone
  const message = {
    idle: '', checking: '확인 중…', applying: '적용 중…', current: '최신 버전입니다.',
    unsupported: '이 환경에서는 업데이트를 확인할 수 없습니다.',
    ready: dirty ? '설정을 먼저 저장해 주세요.' : '새 버전을 사용할 수 있습니다.',
    error: '확인에 실패했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.',
  }[state]
  return (
    <div className="settings-version">
      <img src="./voku/studying.png" width="64" height="64" alt=""/>
      <div className="min-w-0 text-sm">
        <h2 className="font-bold text-base">써보카 · {standalone ? '홈 화면 앱' : '브라우저 탭'}</h2>
        <span className="text-xs text-accent-brand">빌드 <span className="inline-block">{import.meta.env.VITE_BUILD}</span></span>
        <p role="status" className="text-xs text-sub mt-1">{message}</p>
      </div>
      {state === 'ready'
        ? <Btn className="action primary" small primary disabled={dirty} onClick={applyUpdate}>업데이트 후 새로고침</Btn>
        : <Btn className="action" small disabled={['checking','applying','unsupported'].includes(state)} onClick={checkUpdate}>업데이트 확인</Btn>}
    </div>
  )
}

export function HomeUpdate() {
  const state = useSyncExternalStore(subscribe, updateStatus)
  if (state !== 'ready' && state !== 'applying') return null
  return (
    <section className="settings-version">
      <img src="./voku/studying.png" width="64" height="64" alt="" />
      <h2 role="status" className="font-semibold">
        {state === 'ready' ? '새 버전이 준비됐어요.' : '업데이트 적용 중…'}
      </h2>
      <Btn className="action primary" small primary disabled={state === 'applying'} onClick={applyUpdate}>업데이트 후 새로고침</Btn>
    </section>
  )
}
