import { useRef, useEffect, useState } from 'react'
import './VokuMotion.css'
const durations = {
  idle: 0,
  jump: 1810,
  mistake: 2130,
  bounce: 1100,
  greet: 2480,
  nod: 950,
  smile: 1800
}
type Motion = keyof typeof durations

function mount(canvas: HTMLCanvasElement, shade: HTMLSpanElement, initial: Motion) {
  const ctx = canvas.getContext('2d')!,
    img = new Image()
  let mode = initial,
    time = 0,
    last = 0,
    id = 0,
    stop = false
  const {
    sin,
    cos,
    PI,
    exp
  } = Math
  const pulse = (x: number) => sin(PI * Math.min(1, Math.max(0, x)))
  const arms = [new Path2D('M100 134 C103 123 117 125 124 135 C132 147 126 159 115 155 C106 152 97 143 100 134Z'), new Path2D('M236 134 C232 123 219 126 213 135 C206 147 211 159 222 155 C231 152 239 142 236 134Z')]
  const feet = [new Path2D('M129 193 C130 181 149 178 158 188 C165 198 154 200 145 200 Q129 200 129 193'), new Path2D('M206 193 C205 181 186 178 177 188 C170 198 181 200 190 200 Q206 200 206 193')]

  function limb(path: Path2D, x: number, y: number, dx: number, dy: number, angle: number, sx: number, sy: number) {
    ctx.save()
    ctx.translate(x + dx, y + dy)
    ctx.rotate(angle)
    ctx.scale(sx, sy)
    ctx.translate(-x, -y)
    ctx.shadowColor = '#58277e55'
    ctx.shadowBlur = 11
    ctx.shadowOffsetY = 6
    ctx.fillStyle = '#d6a6eb'
    ctx.fill(path)
    ctx.shadowColor = 'transparent'
    ctx.clip(path)
    ctx.drawImage(img, 0, 0)
    ctx.restore()
  }
  // Drawing coordinates use the original 282 × 214 artwork.
  const torso = document.createElement('canvas')
  torso.width = 282
  torso.height = 214
  const base = torso.cloneNode() as HTMLCanvasElement,
    features = torso.cloneNode() as HTMLCanvasElement

  function prepare() {
    const c = torso.getContext('2d')!
    c.drawImage(img, 105, 55, 124, 69, 105, 55, 124, 69)
    c.save()
    c.beginPath()
    c.moveTo(114, 123)
    c.bezierCurveTo(103, 176, 132, 197, 168, 197)
    c.bezierCurveTo(204, 197, 230, 172, 220, 123)
    c.closePath()
    c.clip()
    const g = c.createRadialGradient(160, 116, 10, 163, 125, 74)
    ;['#efc9ff', '#dfb5f3', '#cca0e5', '#ab77c5'].forEach((color, i) => g.addColorStop([0, .58, .86, 1][i], color))
    c.fillStyle = g
    c.fillRect(100, 123, 140, 80)
    c.restore()
    // Blend the original face into the rounded body beneath the moving arms.
    const mask = document.createElement('canvas')
    mask.width = 282
    mask.height = 214
    const m = mask.getContext('2d')!
    m.filter = 'blur(3px)'
    m.fillRect(134, 95, 70, 80)
    m.fillRect(109, 96, 116, 28)
    m.globalCompositeOperation = 'source-in'
    m.filter = 'none'
    m.drawImage(img, 0, 0)
    c.drawImage(mask, 0, 0)
    const pixels = c.getImageData(0, 0, 282, 214),
      data = pixels.data
    for (let j = 0; j < data.length; j += 4) if (data[j + 1] > 218) data[j + 3] *= Math.max(0, (252 - data[j + 1]) / 34)
    c.putImageData(pixels, 0, 0)
    if (initial !== 'greet') return
    // Separate the face from the original shading once, preserving the original RGB on recomposition.
    const under = c.getImageData(0, 0, 282, 214),
      ink = c.createImageData(282, 214)
    for (let x = 129; x < 208; x++) for (let y = 108; y <= 147; y++) {
      const falloff = (cx: number, cy: number, rx: number, ry: number) => Math.max(0, Math.min(1, 4 * (1 - Math.hypot((x - cx) / rx, (y - cy) / ry))))
      const weight = Math.max(falloff(152, 120, 9, 13), falloff(185, 120, 9, 13), falloff(168, 130, 12, 9), falloff(142, 132, 13, 15), falloff(195, 132, 13, 15))
      if (!weight) continue
      const j = 4 * (282 * y + x),
        f = (y - 108) / 39
      let alpha = 0
      for (let k = 0; k < 3; k++) {
        const original = data[j + k],
          bg = (1 - f) * data[4 * (282 * 108 + x) + k] + f * data[4 * (282 * 147 + x) + k]
        under.data[j + k] = original + weight * (bg - original)
        const b = under.data[j + k]
        alpha = Math.max(alpha, (b - original) / Math.max(b, 1), (original - b) / Math.max(255 - b, 1))
      }
      if (alpha > 0) {
        ink.data[j + 3] = Math.ceil(255 * alpha)
        for (let k = 0; k < 3; k++) ink.data[j + k] = under.data[j + k] + (data[j + k] - under.data[j + k]) * 255 / ink.data[j + 3]
      }
    }
    base.getContext('2d')!.putImageData(under, 0, 0)
    features.getContext('2d')!.putImageData(ink, 0, 0)
  }
  const holder = canvas.parentElement!
  let distance = 0,
    stride = 0

  function measure() {
    holder.style.removeProperty('transform')
    const rect = holder.getBoundingClientRect()
    distance = Math.max(0, Math.min(rect.width * .7, document.documentElement.clientWidth - rect.right - 8))
    stride = distance * 240 / (1.45 * (rect.width || 80) * 4)
  }
  if (initial === 'greet') {
    measure()
    window.addEventListener('resize', measure)
  }

  function profile(turn: number) {
    ctx.save()
    ctx.translate(168, 0)
    ctx.scale(1 - .075 * turn, 1)
    ctx.translate(-168, 0)
    ctx.drawImage(base, 0, 0)
    // Slide the face around the curved silhouette while the light stays fixed.
    const angle = turn * 1.39
    const project = (x: number) => 168 + 49 * sin(Math.max(-PI / 2, Math.asin((x - 168) / 49) - angle))
    ctx.beginPath()
    ctx.ellipse(167, 140, 53, 55, 0, 0, 2 * PI)
    ctx.clip()
    for (let x = 129; x < 208; x++) {
      const left = project(x),
        right = project(x + 1)
      if (right > left) ctx.drawImage(features, x, 108, 1, 40, left, 108, right - left, 40)
    }
    ctx.restore()
  }

  function render() {
    const t = time % 2600 / 1000,
      phase = time * PI / 1500
    let h = 0,
      a = 0,
      k = .02 * sin(phase),
      lift = 0,
      down = 0,
      blink = time % 3700 > 3550
    const clamp = (v: number) => Math.max(0, Math.min(1, v))
    const ease = (v: number) => (1 - cos(PI * clamp(v))) / 2
    const greeting = mode === 'greet'
    const side = greeting ? 1 - ease((t - .96) / .41) : 0
    let offset = 0
    const steps = greeting ? 4 * clamp((t - .055) / .84) : 0
    const index = Math.min(3, Math.floor(steps)),
      fraction = steps - index
    const lead = index % 2 === 0 ? 1 : -1
    const weight = sin(PI * fraction) ** 2
    const wave = greeting ? ease((t - 1.39) / .25) * ease((2.4 - t) / .28) : 0
    const nod = mode === 'nod' ? pulse(t / .93) ** 2 : 0
    if (greeting) {
      offset = distance * (1 - steps / 4)
      // Keep the supporting foot planted. Only the torso rises with each step.
      k = .018 * weight - .014 * pulse((t - .895) / .13)
      a = -.02 * sin(PI * steps) - .033 * wave
      blink = false
    }
    if (mode === 'nod') {
      k = -.052 * nod
      blink = nod > .57
    }
    if (mode === 'smile') {
      k = 0
      blink = false
    }
    if (mode === 'jump') {
      const u = Math.max(0, Math.min(1, (t - .2) / .72))
      h = 144 * u * (1 - u)
      a = .065 * sin(PI * u)
      k += -.09 * pulse(t / .2) + .045 * sin(2 * PI * u) - .085 * pulse((t - .92) / .24)
      lift = .76 * pulse((t - .08) / .92) - .2 * pulse(t / .17) - .18 * pulse((t - .98) / .35)
    }
    if (mode === 'mistake') {
      down = (1 - cos(PI * Math.min(1, t / .42, Math.max(0, (2.1 - t) / .7)))) / 2
      a = down * (.052 + .043 * sin(3 * PI * t) * exp(-t * 2))
      k -= .095 * down
      lift = -1.48 * down
      blink = t > .23 && t < 1.35
    }
    if (mode === 'bounce') {
      const squash = t < .16 ? sin(PI * t / .32) : cos(23 * (t - .16)) * exp(-5 * (t - .16))
      k -= .27 * squash
      lift = -.8 * squash
      blink = blink || t < .24
    }
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.clearRect(0, 0, 240, 240)
    if (initial === 'greet') holder.style.transform = offset ? 'translateX(' + offset + 'px)' : ''
    ctx.translate(120, 232 - h)
    ctx.save()
    ctx.rotate(a)
    ctx.scale(1 - .56 * k, 1 + k)
    ctx.translate(-168, -200)
    // Let the face dip a little farther than the crown during a nod.
    const dip = 6 * nod
    if (side) {
      profile(side)
    } else if (nod) {
      ctx.drawImage(torso, 0, 0, 282, 97, 0, 0, 282, 97 + dip)
      ctx.drawImage(torso, 0, 97, 282, 48, 0, 97 + dip, 282, 48)
      ctx.drawImage(torso, 0, 145, 282, 69, 0, 145 + dip, 282, 69 - dip)
    } else ctx.drawImage(torso, 0, 0)
    ctx.save()
    ctx.translate(0, dip)
    if (mode === 'mistake') {
      // Keep a small frown throughout the reaction, including its resting pose.
      ctx.save()
      ctx.translate(0, 260)
      ctx.scale(1, -1)
      ctx.drawImage(img, 159, 124, 20, 12, 159, 124, 20, 12)
      ctx.restore()
    }
    if (greeting || mode === 'jump' || mode === 'smile') {
      const joy = greeting ? ease((t - 1.37) / .22) * ease((2.42 - t) / .32) : (1 - cos(PI * Math.max(0, Math.min(1, t / .18, (1.78 - t) / .32)))) / 2
      if (joy > 0) {
        blink = false
        ctx.save()
        // Curve each eye as it narrows, keeping the original shading.
        for (const x of [152, 185]) {
          ctx.drawImage(img, x - 7, 111, 1, 18, x - 6, 111, 12, 18)
          const scale = 1 - .82 * joy
          ctx.globalAlpha = 1 - joy ** 3
          for (let j = -6; j < 6; j++) {
            const curve = joy * (.145 * (j + .5) ** 2 - 1.55)
            ctx.drawImage(img, x + j, 112, 1, 16, x + j, 120 + curve - 8 * scale, 1, 16 * scale)
          }
          ctx.globalAlpha = joy ** 3
          ctx.lineWidth = 2.55
          ctx.lineCap = "round"
          ctx.strokeStyle = "#48243e"
          ctx.beginPath()
          ctx.moveTo(x - 4, 120.8)
          ctx.bezierCurveTo(x - 2, 117.35, x + 2, 117.35, x + 4, 120.8)
          ctx.stroke()
          ctx.globalAlpha = 1
        }
        ctx.drawImage(img, 160, 125, 18, 10, 160 - 1.1 * joy, 125 - .6 * joy, 18 + 2.2 * joy, 10 + 1.2 * joy)
        ctx.restore()
      }
    }
    if (blink) for (const x of [152, 185]) {
      ctx.drawImage(img, x - 6, 110, 12, 2, x - 6, 111, 12, 18)
      ctx.beginPath()
      ctx.moveTo(x - 4, 121)
      ctx.quadraticCurveTo(x, 124, x + 4, 121)
      ctx.strokeStyle = '#4c2143'
      ctx.lineWidth = 2.3
      ctx.lineCap = 'round'
      ctx.stroke()
    }
    ctx.restore()
    for (const [i, d] of [-1, 1].entries()) {
      const raised = i === 1 ? wave : 0
      if (side) {
        if (i === 0) {
          const emerge = clamp(1 - side * 2.8)
          if (emerge > 0) limb(arms[0], 120, 148, 6 * (1 - emerge), 0, 0, emerge, 1)
        } else {
          const yaw = side * PI / 2
          const cx = 223 - 44 * (1 - cos(yaw)) + 5 * sin(PI * steps),
            cy = 141 + 4 * side
          limb(arms[1], 223, 141, cx - 223, cy - 141, side * (.14 + .25 * sin(PI * steps)), 1, 1)
        }
      } else if (raised) {
        // Stretch along the arm's diagonal while keeping the shoulder inside the body.
        const sway = .32 + .16 * sin(3 * PI * (t - 1.15))
        ctx.save()
        ctx.translate(214, 149)
        ctx.rotate(-raised * sway - PI / 4)
        ctx.scale(1 + .045 * raised, 1)
        ctx.rotate(PI / 4)
        ctx.translate(-214, -149)
        limb(arms[i], 214, 149, 0, 0, 0, 1, 1)
        ctx.restore()
      } else {
        const swing = greeting || mode === "nod" || mode === "smile" ? 0 : lift + .14 * sin(phase - .5 + d * .55) + d * a * 2
        limb(arms[i], 168 + d * 48, 148, 0, 2 * down, -d * swing, 1, 1)
      }
    }
    ctx.restore()
    ctx.translate(-168, -200)
    for (const [i, d] of [-1, 1].entries()) {
      const swingFoot = d === lead
      const travel = stride * ((swingFoot ? 0.5 : -0.5) + fraction - (swingFoot ? 2 * ease(fraction) : 0))
      const raise = swingFoot ? weight : 0
      const dx = side * (travel - d * 22 - 3)
      limb(feet[i], 168 + d * 22, 191, dx, -7 * raise, .12 * raise * cos(PI * fraction), 1, 1)
    }
    shade.style.transform = 'scaleX(' + (1 - h / 170 - k) + ')'
    shade.style.opacity = String(1 - h / 95)
  }
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

  function frame(now: number) {
    if (stop) return
    if (!reduced.matches) id = requestAnimationFrame(frame)
    if (canvas.offsetWidth === 0 || now - last < (mode === 'idle' ? 32 : 15)) return
    time += Math.min(40, now - last)
    last = now
    if (reduced.matches) {
      mode = 'idle'
      time = 0
    }
    if (mode !== 'idle' && time > durations[mode]) {
      mode = 'idle'
      time = 0
    }
    render()
  }

  function start() {
    cancelAnimationFrame(id)
    id = requestAnimationFrame(frame)
  }
  img.onload = () => {
    if (stop) return
    prepare()
    reduced.addEventListener('change', start)
    start()
  }
  img.src = './voku/motion.png'
  return () => {
    stop = true
    holder.style.transform = ''
    window.removeEventListener('resize', measure)
    reduced.removeEventListener('change', start)
    cancelAnimationFrame(id)
  }
}

export default function VokuMotion({ motion = 'idle', className }: { motion?: Motion; className: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const shade = useRef<HTMLSpanElement>(null)
  const [taps, setTaps] = useState(0)
  const home = motion === 'greet'
  useEffect(() => {
    if (canvas.current && shade.current) {
      return mount(canvas.current, shade.current, home && taps ? 'bounce' : motion)
    }
  }, [motion, home, taps])

  const content = <>
    <span ref={shade} />
    <canvas ref={canvas} width={480} height={480} />
  </>
  const classes = 'voku-motion ' + className
  return home
    ? <button type="button" className={classes} aria-label="보쿠" onClick={() => setTaps(n => n + 1)}>{content}</button>
    : <span className={classes} aria-hidden="true">{content}</span>
}
