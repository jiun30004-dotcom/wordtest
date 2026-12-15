import { useCallback, useEffect, useRef } from 'react'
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
/** 지우개: 이 반경(px) 안에 닿은 획은 통째로 지운다 */
const ERASER_R = 22
const INK = '#18181B'

/** 입력점을 가볍게 이동평균해 센서 잡음을 없앤다 (저장된 원본은 그대로, 그릴 때만 적용) */
function smoothInput(pts: number[][], pressure: boolean): number[][] {
  const n = pts.length
  if (n < 4) return pts
  let cur = pts
  for (let pass = 0; pass < 2; pass++) {
    cur = cur.map((p, i) => {
      if (i === 0 || i === n - 1) return p
      const a = cur[i - 1], b = cur[i + 1]
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4, p[2]]
    })
  }
  if (!pressure) return cur
  return cur.map((p, i) => {
    let sum = 0, c = 0
    for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) { sum += pts[j][2]; c++ }
    return [p[0], p[1], sum / c]
  })
}

function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, w: number, h: number, _done = true, zoom = 1) {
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
  let input: number[][] = []
  for (let i = 0, k = 0; i < pts.length; i += 2, k++) input.push([pts[i] * w, pts[i + 1] * h, s.pr?.[k] ?? 0.5])
  input = smoothInput(input, !!s.pr)
  // 굵기(지름): 필압이 있으면 0.3~1배 범위에서 변하고, 없으면(손가락·마우스) 일정
  const base = s.w * zoom * 1.35
  const dia = (pr: number) => (s.pr ? base * (0.5 - 0.4 * (0.5 - pr)) : base * 0.6)
  stamp(ctx, input, dia)
}

/**
 * 부드러운 곡선(Catmull-Rom)을 따라 둥근 점을 촘촘히 찍어 한 획을 채운다.
 * 외곽선 다각형을 만드는 방식과 달리 굵은 펜에서도 가장자리가 울퉁불퉁해지지 않는다.
 */
function stamp(ctx: CanvasRenderingContext2D, pts: number[][], dia: (pr: number) => number) {
  const n = pts.length
  if (!n) return
  ctx.beginPath()
  const dot = (x: number, y: number, r: number) => { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2) }
  if (n === 1) {
    dot(pts[0][0], pts[0][1], dia(pts[0][2]) / 2)
  } else {
    for (let i = 0; i < n - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)]
      const r1 = dia(p1[2]) / 2, r2 = dia(p2[2]) / 2
      const steps = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / Math.max(0.5, Math.min(r1, r2) * 0.3)))
      for (let k = 0; k < steps; k++) {
        const t = k / steps, t2 = t * t, t3 = t2 * t
        const x = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
        const y = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        dot(x, y, r1 + (r2 - r1) * t)
      }
    }
    const last = pts[n - 1]
    dot(last[0], last[1], dia(last[2]) / 2)
  }
  ctx.fill()
}

export default function HandCanvas({ strokes, onChange, tool, size = PEN_SIZES.m, locked, accept, zoom = 1 }: Props) {
  const [wrap, box] = useSize<HTMLDivElement>()
  const base = useRef<HTMLCanvasElement>(null) // 다 쓴 획
  const live = useRef<HTMLCanvasElement>(null) // 지금 쓰는 획만 (매 프레임 이것만 다시 그림)
  const cur = useRef<Stroke | null>(null)
  const erasing = useRef(false)
  const gone = useRef(new Set<number>()) // 지우는 중에 닿은 획의 번호 (손을 떼면 실제로 삭제)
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

  const drawBase = useCallback(() => {
    const ctx = prep(base.current)
    if (!ctx) return
    strokes.forEach((s, i) => { if (!gone.current.has(i)) drawStroke(ctx, s, box.w, box.h, true, zoom) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, box.w, box.h, zoom])

  useEffect(() => { drawBase(); prep(live.current) }, [drawBase])

  const drawLive = () => {
    raf.current = 0
    if (erasing.current) { drawBase(); return }
    const s = cur.current
    if (!s) return
    const ctx = prep(live.current)
    if (ctx) drawStroke(ctx, s, box.w, box.h, false, zoom)
  }
  const schedule = () => { if (!raf.current) raf.current = requestAnimationFrame(drawLive) }

  const pt = (e: PointerEvent, r: DOMRect) =>
    [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]

  /** (x, y) 근처를 지나는 획을 지울 목록에 넣는다. 변화가 있으면 true */
  const eraseAt = (x: number, y: number) => {
    const px = x * box.w, py = y * box.h
    let changed = false
    strokes.forEach((s, i) => {
      if (s.t !== 'p' || gone.current.has(i)) return
      const r = ERASER_R + (s.w * zoom) / 2
      const p = s.p
      for (let k = 0; k < p.length; k += 2) {
        const ax = p[k] * box.w, ay = p[k + 1] * box.h
        const bx = k + 2 < p.length ? p[k + 2] * box.w : ax, by = k + 2 < p.length ? p[k + 3] * box.h : ay
        const dx = bx - ax, dy = by - ay
        const len2 = dx * dx + dy * dy
        const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0
        if (Math.hypot(px - (ax + t * dx), py - (ay + t * dy)) <= r) { gone.current.add(i); changed = true; break }
      }
    })
    return changed
  }

  const down = (e: React.PointerEvent) => {
    if (locked || !accept(e.pointerType) || activeId.current !== null) return
    e.preventDefault()
    activeId.current = e.pointerId
    try { live.current!.setPointerCapture(e.pointerId) } catch { /* 캡처 실패해도 필기는 계속 */ }
    const [x, y] = pt(e.nativeEvent, live.current!.getBoundingClientRect())
    const pen = e.pointerType === 'pen'
    if (tool === 'eraser') {
      erasing.current = true
      eraseAt(x, y)
      schedule()
      return
    }
    cur.current = { t: 'p', w: size, p: [x, y], ...(pen ? { pr: [e.pressure || 0.5] } : {}) }
    schedule()
  }
  const move = (e: React.PointerEvent) => {
    if (activeId.current !== e.pointerId) return
    const s = cur.current
    const r0 = live.current!.getBoundingClientRect()
    if (erasing.current) {
      e.preventDefault()
      const evs0 = e.nativeEvent.getCoalescedEvents?.() ?? []
      let changed = false
      for (const ce of evs0.length ? evs0 : [e.nativeEvent]) {
        const [x, y] = pt(ce, r0)
        if (eraseAt(x, y)) changed = true
      }
      if (changed) schedule()
      return
    }
    if (!s) return
    e.preventDefault()
    const r = r0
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
    if (erasing.current) {
      erasing.current = false
      const hit = new Set(gone.current)
      gone.current.clear()
      if (raf.current) { cancelAnimationFrame(raf.current); raf.current = 0 }
      if (hit.size) onChange(strokes.filter((_, i) => !hit.has(i)))
      else drawBase()
      return
    }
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
