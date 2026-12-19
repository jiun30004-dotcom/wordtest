/** 화면 이동 전에 확인이 필요한 화면(예: 저장 안 한 설정)이 등록하는 가드. false 면 이동 취소 */
let guard: (() => boolean) | null = null
export const setNavGuard = (g: (() => boolean) | null) => { guard = g }
export const canLeave = () => (guard ? guard() : true)
