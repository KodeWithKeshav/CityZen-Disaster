// Shared narration player for the assistant: Sarvam TTS via the backend
// (/api/tts), with the browser's speechSynthesis as a fallback. Only one
// thing speaks at a time. Components subscribe to know what's playing.
import { useSyncExternalStore } from 'react'
import { apiClient, authStorage } from '../../services/api'

const BCP47 = { en: 'en-IN', hi: 'hi-IN', ta: 'ta-IN', te: 'te-IN', ml: 'ml-IN', kn: 'kn-IN' }
const audioCache = new Map() // `${lang}|${text}` -> object URL

let state = { speakingId: null, loadingId: null }
const listeners = new Set()
const emit = (patch) => {
  state = { ...state, ...patch }
  listeners.forEach(l => l())
}

let currentAudio = null
let requestSeq = 0

function stripMarkdown(text) {
  return String(text || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`#>]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function stopSpeaking() {
  requestSeq++
  if (currentAudio) {
    currentAudio.onended = null
    currentAudio.pause()
    currentAudio = null
  }
  if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel()
  emit({ speakingId: null, loadingId: null })
}

function speakWithBrowser(text, lang, id, onEnd) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null
  if (!synth) { emit({ speakingId: null, loadingId: null }); onEnd?.(); return }
  const utter = new SpeechSynthesisUtterance(stripMarkdown(text))
  utter.lang = BCP47[lang] || 'en-IN'
  const voice = synth.getVoices().find(v => v.lang?.toLowerCase().startsWith(utter.lang.slice(0, 2)))
  if (voice) utter.voice = voice
  utter.onend = () => { if (state.speakingId === id) emit({ speakingId: null }); onEnd?.() }
  utter.onerror = utter.onend
  emit({ speakingId: id, loadingId: null })
  synth.speak(utter)
}

/**
 * Speak `text` in `lang`. `id` identifies the speaker (a message id or tour
 * step) so the UI can show which one is playing. Resolves when it finishes.
 */
export function speak(text, { lang = 'en', id = 'default' } = {}) {
  stopSpeaking()
  const seq = ++requestSeq
  const key = `${lang}|${text}`
  emit({ loadingId: id })

  return new Promise(async (resolve) => {
    const finish = () => { if (seq === requestSeq) emit({ speakingId: null }); resolve() }
    try {
      let url = audioCache.get(key)
      if (!url) {
        const token = authStorage.getToken()
        const res = await fetch(apiClient.tts.speak, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ text, language: lang }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data.audio) throw new Error('tts failed')
        const bytes = Uint8Array.from(atob(data.audio), c => c.charCodeAt(0))
        url = URL.createObjectURL(new Blob([bytes], { type: data.mime || 'audio/wav' }))
        audioCache.set(key, url)
      }
      if (seq !== requestSeq) return resolve()
      const audio = new Audio(url)
      currentAudio = audio
      audio.onended = finish
      audio.onerror = finish
      emit({ speakingId: id, loadingId: null })
      await audio.play()
    } catch {
      if (seq !== requestSeq) return resolve()
      speakWithBrowser(text, lang, id, resolve)
    }
  })
}

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l) }
const getSnapshot = () => state

/** React hook: { speakingId, loadingId } */
export function useSpeechState() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
