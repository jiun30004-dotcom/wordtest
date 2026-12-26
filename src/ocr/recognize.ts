import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import korean from './korean-rec.onnx?url'
import latin from './latin-rec.onnx?url'
import koDict from './korean-dict.txt?raw'
import latinDict from './latin-dict.txt?raw'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = { wasm: new URL(wasm, document.baseURI).href }
const models = { korean, latin }
type Script = keyof typeof models
const sessions = new Map<Script, Promise<ort.InferenceSession>>()
const alphabet = (dict: string) => ['', ...dict.trimEnd().split(/\r?\n/), ' ']
const chars = { korean: alphabet(koDict), latin: alphabet(latinDict) }

function session(script: Script) {
  let ready = sessions.get(script)
  if (!ready) {
    ready = ort.InferenceSession.create(models[script], { executionProviders: ['wasm'] })
      .catch(error => { sessions.delete(script); throw error })
    sessions.set(script, ready)
  }
  return ready
}

// 투명한 필기 레이어에서 잉크 범위만 잘라 48px 높이의 한 줄로 정규화한다.
function lineImage(canvas: HTMLCanvasElement) {
  const { width: w, height: h } = canvas
  const rgba = canvas.getContext('2d')!.getImageData(0, 0, w, h).data
  let left = w, right = -1, top = h, bottom = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (rgba[(y * w + x) * 4 + 3] < 48) continue
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = y
  }
  if (right <= left || bottom <= top) return
  const width = Math.min(952, Math.round(40 * (right - left + 1) / (bottom - top + 1)))
  const line = document.createElement('canvas')
  line.width = width + 8
  line.height = 48
  const ctx = line.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, line.width, 48)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(canvas, left, top, right-left+1, bottom-top+1, 4, 4, width, 40)
  const pixels = ctx.getImageData(0, 0, line.width, 48).data
  const stride = Math.max(320, Math.ceil(line.width / 8) * 8)
  const data = new Float32Array(3 * 48 * stride)
  for (let y = 0; y < 48; y++) for (let x = 0; x < line.width; x++) {
    const value = pixels[(y * line.width + x) * 4] / 127.5 - 1
    for (let c = 0; c < 3; c++) data[(c * 48 + y) * stride + x] = value
  }
  return new ort.Tensor('float32', data, [1, 3, 48, stride])
}

export async function recognize(canvas: HTMLCanvasElement, script: Script) {
  const input = lineImage(canvas)
  if (!input) return
  const model = await session(script)
  const output = (await model.run({ [model.inputNames[0]]: input }))[model.outputNames[0]]
  const dict = chars[script]
  if (output.dims[2] !== dict.length || output.type !== 'float32') throw Error('문자표 불일치')
  // CTC 디코딩. 연속된 동일 문자와 공백 토큰(0)을 제외한다.
  let text = '', sum = 0, count = 0, last = 0
  const scores = output.data as Float32Array
  for (let i = 0; i < scores.length; i += dict.length) {
    let best = 0
    for (let j = 1; j < dict.length; j++) if (scores[i+j] > scores[i+best]) best = j
    if (best && best !== last) {
      text += dict[best]
      if (dict[best].trim()) { sum += scores[i+best]; count++ }
    }
    last = best
  }
  if (count) return { text: text.trim().normalize('NFC'), confidence: sum / count }
}
