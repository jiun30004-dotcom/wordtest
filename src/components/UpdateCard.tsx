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
    <div className="rounded-2xl bg-white shadow-sm p-5 flex flex-wrap items-center gap-3">
      <div className="mr-auto text-sm">
        써보카 · {standalone ? '홈 화면 앱' : '브라우저 탭'} · {import.meta.env.VITE_BUILD}
        <p role="status" className="text-xs text-sub mt-1">{message}</p>
      </div>
      {state === 'ready'
        ? <Btn small primary disabled={dirty} onClick={applyUpdate}>업데이트 후 새로고침</Btn>
        : <Btn small disabled={['checking','applying','unsupported'].includes(state)} onClick={checkUpdate}>업데이트 확인</Btn>}
    </div>
  )
}
