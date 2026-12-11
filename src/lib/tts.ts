import type { Lang } from '../types'

export function speak(text: string, lang: Lang, enVoice: 'en-GB' | 'en-US', rate = 1) {
  if (!('speechSynthesis' in window) || !text) return
  const synth = window.speechSynthesis
  synth.cancel()
  const tag = lang === 'es' ? 'es-ES' : enVoice
  const u = new SpeechSynthesisUtterance(text)
  u.lang = tag
  u.rate = rate
  const voices = synth.getVoices()
  const v = voices.find((x) => x.lang.replace('_', '-') === tag) ?? voices.find((x) => x.lang.startsWith(tag.slice(0, 2)))
  if (v) u.voice = v
  synth.speak(u)
}
