import { useCallback, useEffect, useRef } from 'react'
import { getStroke } from 'perfect-freehand'
import type { Stroke } from '../types'
import { useSize } from './ui'

interface Props {
  strokes: Stroke[]
  onChange: (s: Stroke[]) => void
  tool: 'pen' | 'eraser'
  /** 펜 굵기(px). 필압에 따라 대략 0.5배~1.4배로 변한다 */
  size?: number
  locked?: boolean
  /** 확대해서 쓸 때 배율. 저장되는 획은 그대로 두고 그릴 때만 굵기를 키운다 */
  zoom?: number
  /** pointerType 허용 여부: 아이패드는 pen 만, 아이폰은 touch 도 허용 */
  accept: (pointerType: string) => boolean
}

export const PEN_SIZES = { s: 2.4, m: 3.4, l: 4.8 } as const
const ERASER_W = 22
const INK = '#18181B'

/** perfect-freehand 윤곽선(점 목록)을 매끄러운 도형으로 채운다 */
function fillOutline(ctx: CanvasRenderingContext2D, pts: number[][]) {
  if (pts.length < 2) return
  ctx.beginPath()
  ctx.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i]
    const [x1, y1] = pts[(i + 1) % pts.length]
    ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2)
  }
  ctx.closePath()
  ctx.fill()
}

function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, w: number, h: number, done = true, zoom = 1) {
  const pts = s.p
  if (s.t === 'e') {
    ctx.globalCompositeOperation = 'destination-out'
    ctx.lineWidth = s.w * zoom
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(pts[0] * w, pts[1] * h)
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i] * w, pts[i + 1] * h)
    if (pts.length === 2) ctx.lineTo(pts[0] * w + 0.1, pts[1] * h)
    ctx.stroke()
    ctx.globalCompositeOperation = 'source-over'
    return
  }
  ctx.fillStyle = INK
  const input: number[][] = []
  for (let i = 0, k = 0; i < pts.length; i += 2, k++) input.push([pts[i] * w, pts[i + 1] * h, s.pr?.[k] ?? 0.5])
  const outline = getStroke(input, {
    size: s.w * zoom * 1.35,
    thinning: s.pr ? 0.4 : 0.3, // 필압이 있으면(애플펜슬) 굵기 변화를 조금 더 줌
    smoothing: 0.75,
    streamline: 0.55, // 손떨림·센서 잡음을 더 눌러 선을 곱게
    simulatePressure: !s.pr, // 손가락은 속도로 굵기를 흉내
    last: done,
    start: { taper: 0, cap: true },
    end: { taper: 0, cap: true },
  })
  fillOutline(ctx, outline)
}

export default function HandCanvas({ strokes, onChange, tool, size = PEN_SIZES.m, locked, accept, zoom = 1 }: Props) {
  const [wrap, box] = useSize<HTMLDivElement>()
  const base = useRef<HTMLCanvasElement>(null) // 다 쓴 획
  const live = useRef<HTMLCanvasElement>(null) // 지금 쓰는 획만 (매 프레임 이것만 다시 그림)
  const cur = useRef<Stroke | null>(null)
  const activeId = useRef<number | null>(null)
  const raf = useRef(0)

  const prep = (c: HTMLCanvasElement | null) => {
    if (!c || !box.w || !box.h) return null
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    if (c.width !== Math.round(box.w * dpr) || c.height !== Math.round(box.h * dpr)) {
      c.width = Math.round(box.w * dpr)
      c.height = Math.round(box.h * dpr)
    }
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, box.w, box.h)
    return ctx
  }

  const drawBase = useCallback((extra?: Stroke) => {
    const ctx = prep(base.current)
    if (!ctx) return
    for (const s of strokes) drawStroke(ctx, s, box.w, box.h, true, zoom)
    if (extra) drawStroke(ctx, extra, box.w, box.h, true, zoom) // 지우개는 아래층에서 바로 지운다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, box.w, box.h, zoom])

  useEffect(() => { drawBase(); prep(live.current) }, [drawBase])

  const drawLive = () => {
    raf.current = 0
    const s = cur.current
    if (!s) return
    if (s.t === 'e') { drawBase(s); return }
    const ctx = prep(live.current)
    if (ctx) drawStroke(ctx, s, box.w, box.h, false, zoom)
  }
  const schedule = () => { if (!raf.current) raf.current = requestAnimationFrame(drawLive) }

  const pt = (e: PointerEvent, r: DOMRect) =>
    [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]

  const down = (e: React.PointerEvent) => {
    if (locked || !accept(e.pointerType) || activeId.current !== null) return
    e.preventDefault()
    activeId.current = e.pointerId
    try { live.current!.setPointerCapture(e.pointerId) } catch { /* 캡처 실패해도 필기는 계속 */ }
    const [x, y] = pt(e.nativeEvent, live.current!.getBoundingClientRect())
    const pen = e.pointerType === 'pen'
    cur.current = tool === 'eraser'
      ? { t: 'e', w: ERASER_W, p: [x, y] }
      : { t: 'p', w: size, p: [x, y], ...(pen ? { pr: [e.pressure || 0.5] } : {}) }
    schedule()
  }
  const move = (e: React.PointerEvent) => {
    const s = cur.current
    if (activeId.current !== e.pointerId || !s) return
    e.preventDefault()
    const r = live.current!.getBoundingClientRect()
    const ne = e.nativeEvent
    const evs = ne.getCoalescedEvents?.() ?? []
    for (const ce of evs.length ? evs : [ne]) {
      const [x, y] = pt(ce, r)
      const n = s.p.length
      // 0.7px 도 안 움직인 점은 버려 센서 잡음으로 선이 거칠어지는 것을 막는다
      if (n >= 2 && Math.hypot((x - s.p[n - 2]) * r.width, (y - s.p[n - 1]) * r.height) < 0.7) continue
      s.p.push(x, y)
      if (s.pr) {
        const prev = s.pr[s.pr.length - 1]
        s.pr.push(prev + ((ce.pressure || 0.5) - prev) * 0.35) // 필압을 완만하게 이어 굵기가 출렁이지 않게
      }
    }
    schedule()
  }
  const up = (e: React.PointerEvent) => {
    if (activeId.current !== e.pointerId) return
    activeId.current = null
    const s = cur.current
    cur.current = null
    if (raf.current) { cancelAnimationFrame(raf.current); raf.current = 0 }
    if (s) {
      // 펜을 뗄 때 필압이 급히 0 으로 떨어지며 끝이 뭉개지는 것 방지
      if (s.pr && s.pr.length > 2) s.pr[s.pr.length - 1] = s.pr[s.pr.length - 2]
      // 다 쓴 획을 아래층에 바로 그려서 깜빡임 없이 넘긴다
      const ctx = base.current?.getContext('2d')
      if (ctx && s.t === 'p') drawStroke(ctx, s, box.w, box.h, true, zoom)
      prep(live.current)
      onChange([...strokes, s])
    }
  }

  return (
    <div ref={wrap} className="w-full h-full noselect relative">
      <canvas ref={base} className="ink absolute inset-0 pointer-events-none" />
      <canvas
        ref={live}
        className="ink absolute inset-0"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  )
}
