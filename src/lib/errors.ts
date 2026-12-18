/**
 * Supabase(로그인·동기화) 오류를 한국어 안내로 바꾼다.
 * 알 수 없는 오류는 원문을 괄호에 붙여 둔다 (문제를 찾을 때 필요).
 */
export function koError(e: unknown): string {
  const err = (e ?? {}) as { message?: string; code?: string; status?: number; error_code?: string }
  const msg = String(err.message ?? e ?? '')
  const code = err.code ?? err.error_code ?? ''
  const low = msg.toLowerCase()

  if (code === 'invalid_credentials' || low.includes('invalid login credentials'))
    return '이메일이나 비밀번호가 맞지 않습니다. 비밀번호를 정한 적이 없다면 로그인 메일로 먼저 로그인해 주세요.'
  if (code === 'same_password')
    return '지금 쓰는 비밀번호와 같습니다. 다른 비밀번호를 입력해 주세요.'
  if (code === 'weak_password')
    return '비밀번호가 너무 쉽습니다. 더 길게, 글자와 숫자를 섞어서 정해 주세요.'
  if (code === 'reauthentication_needed')
    return '안전을 위해 다시 로그인해야 합니다. 로그아웃한 뒤 로그인 메일로 로그인하고 바로 비밀번호를 정해 주세요.'
  if (code === 'over_email_send_rate_limit' || low.includes('email rate limit'))
    return '로그인 메일을 너무 자주 요청했습니다. 한 시간쯤 뒤에 다시 시도해 주세요. 이미 받은 메일의 링크가 있다면 그것을 눌러도 됩니다.'
  if (code === 'over_request_rate_limit' || low.includes('for security purposes')) {
    const sec = msg.match(/(\d+)\s*seconds?/)?.[1]
    return sec ? `너무 빨리 다시 요청했습니다. ${sec}초 뒤에 다시 시도해 주세요.` : '요청이 너무 잦습니다. 잠시 뒤에 다시 시도해 주세요.'
  }
  if (code === 'otp_expired' || low.includes('token has expired') || low.includes('link is invalid'))
    return '코드나 로그인 링크가 틀렸거나 만료되었습니다. 로그인 메일을 새로 받아 가장 최근 메일로 시도해 주세요.'
  if (code === 'email_address_invalid' || low.includes('invalid format') || (low.includes('email') && low.includes('invalid')))
    return '이메일 주소를 다시 확인해 주세요.'
  if (code === 'signup_disabled' || low.includes('signups not allowed'))
    return '새 계정 만들기가 막혀 있습니다. 이미 쓰던 이메일로 로그인해 주세요.'
  if (code === 'session_expired' || code === 'refresh_token_not_found' || code === 'bad_jwt' || low.includes('jwt expired') || code === 'PGRST301' || err.status === 401)
    return '로그인이 만료되었습니다. 로그아웃한 뒤 다시 로그인해 주세요.'
  if (low.includes('failed to fetch') || low.includes('network') || low.includes('load failed') || (typeof navigator !== 'undefined' && navigator.onLine === false))
    return '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'
  if (err.status && err.status >= 500)
    return '서버에 일시적인 문제가 있습니다. 잠시 뒤에 다시 시도해 주세요.'
  return `문제가 생겼습니다. 잠시 뒤에 다시 시도해 주세요. (${msg || '알 수 없는 오류'})`
}

/** 로그인 링크가 만료되는 등 실패하면 Supabase 가 주소 # 뒤에 error 를 붙여 돌려보낸다 */
export function linkErrorFromHash(hash: string): string | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  if (!p.get('error') && !p.get('error_code')) return null
  return koError({ code: p.get('error_code') ?? '', message: p.get('error_description') ?? p.get('error') ?? '' })
}
