import { useCallback, useEffect, useRef } from 'react'
import type { Stroke } from '../types'
import { useSize } from './ui'

interface Props {
  strokes: Stroke[]
  onChange: (s: Stroke[]) => void
  tool: 'pen' | 'eraser'
  locked?: boolean
  /** pointerType 허용 여부: 아이패드는 pen 만, 아이폰은 touch 도 허용 */
  accept: (pointerType: string) => boolean
}

const PEN_W = 2.6
const ERASER_W = 22

function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, w: number, h: number) {
  const pts = s.p
  ctx.globalCompositeOperation = s.t === 'e' ? 'destination-out' : 'source-over'
  ctx.strokeStyle = '#18181B'
  ctx.fillStyle = '#18181B'
  ctx.lineWidth = s.w
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (pts.length === 2) {
    ctx.beginPath()
    ctx.arc(pts[0] * w, pts[1] * h, s.w / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  ctx.beginPath()
  ctx.moveTo(pts[0] * w, pts[1] * h)
  for (let i = 2; i < pts.length - 2; i += 2) {
    const mx = ((pts[i] + pts[i + 2]) / 2) * w
    const my = ((pts[i + 1] + pts[i + 3]) / 2) * h
    ctx.quadraticCurveTo(pts[i] * w, pts[i + 1] * h, mx, my)
  }
  ctx.lineTo(pts[pts.length - 2] * w, pts[pts.length - 1] * h)
  ctx.stroke()
}

export default function HandCanvas({ strokes, onChange, tool, locked, accept }: Props) {
  const [wrap, size] = useSize<HTMLDivElement>()
  const cv = useRef<HTMLCanvasElement>(null)
  const cur = useRef<Stroke | null>(null)
  const activeId = useRef<number | null>(null)

  const redraw = useCallback(() => {
    const c = cv.current
    if (!c || !size.w || !size.h) return
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    if (c.width !== Math.round(size.w * dpr) || c.height !== Math.round(size.h * dpr)) {
      c.width = Math.round(size.w * dpr)
      c.height = Math.round(size.h * dpr)
    }
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)
    for (const s of strokes) drawStroke(ctx, s, size.w, size.h)
    if (cur.current) drawStroke(ctx, cur.current, size.w, size.h)
    ctx.globalCompositeOperation = 'source-over'
  }, [strokes, size.w, size.h])

  useEffect(redraw, [redraw])

  const pt = (e: React.PointerEvent | PointerEvent) => {
    const r = cv.current!.getBoundingClientRect()
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]
  }

  const down = (e: React.PointerEvent) => {
    if (locked || !accept(e.pointerType) || activeId.current !== null) return
    e.preventDefault()
    activeId.current = e.pointerId
    cv.current!.setPointerCapture(e.pointerId)
    const [x, y] = pt(e)
    cur.current = { t: tool === 'eraser' ? 'e' : 'p', w: tool === 'eraser' ? ERASER_W : PEN_W, p: [x, y] }
    redraw()
  }
  const move = (e: React.PointerEvent) => {
    if (activeId.current !== e.pointerId || !cur.current) return
    e.preventDefault()
    const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? []
    for (const ce of evs.length ? evs : [e.nativeEvent as PointerEvent]) {
      const [x, y] = pt(ce)
      cur.current.p.push(x, y)
    }
    redraw()
  }
  const up = (e: React.PointerEvent) => {
    if (activeId.current !== e.pointerId) return
    activeId.current = null
    const s = cur.current
    cur.current = null
    if (s) onChange([...strokes, s])
  }

  return (
    <div ref={wrap} className="w-full h-full noselect">
      <canvas
        ref={cv}
        className="ink"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  )
}
