import { ErrorNotice } from './Feedback'
import { useState } from 'react'
import { Field, Modal, inputCls } from './ui'

type Request = {
  title: string
  run: (name: string) => Promise<unknown> | void
} & (
  | { kind: 'name'; initial: string; allowEmpty?: boolean }
  | { kind: 'delete'; description: string }
)

export function useActionDialog() {
  const [request, open] = useState<Request | null>(null)
  const dialog = request && <ActionDialog request={request} close={() => open(null)} />
  return { open, dialog }
}

function ActionDialog({ request, close }: { request: Request; close: () => void }) {
  const [name, setName] = useState(request.kind === 'name' ? request.initial : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const disabled = busy || (request.kind === 'name' && !request.allowEmpty && !name.trim())
  async function submit() {
    if (disabled) return
    setBusy(true)
    try {
      await request.run(name.trim())
      close()
    } catch {
      setError('처리하지 못했어요. 다시 시도해 주세요.')
      setBusy(false)
    }
  }
  return <Modal title={request.title} onClose={() => { if (!busy) close() }}>
    {request.kind === 'name' ? (
      <Field label={request.allowEmpty ? '이름을 비우면 대분류 이름만 지워져요.' : '이름'}>
        <input data-initial-focus className={inputCls} value={name} disabled={busy}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void submit() }} />
      </Field>
    ) : (
      <div className="flex items-center gap-3 mb-5">
        <img width="64" height="64" alt="" src="./voku/thinking.png"/>
        <p className="text-sm leading-relaxed">{request.description} 되돌릴 수 없어요.</p>
      </div>
    )}
    {error && <ErrorNotice>{error}</ErrorNotice>}
    <div className="grid grid-cols-2 gap-2">
      <button data-initial-focus disabled={busy} className="action" onClick={close}>취소</button>
      <button disabled={disabled} onClick={submit}
        className={'action disabled:opacity-40 ' + (request.kind === 'delete' ? 'delete-action' : 'primary')}>
        {busy ? '처리 중…' : request.kind === 'delete' ? '삭제' : '저장'}
      </button>
    </div>
  </Modal>
}
