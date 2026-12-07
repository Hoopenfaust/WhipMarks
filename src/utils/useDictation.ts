import { useState, useRef, useEffect, useCallback } from 'react'
import { invoke } from '@tauri-apps/api/core'

// In the desktop app, WebView2's SpeechRecognition fails with a "network" error, so we record
// the mic ourselves and transcribe each phrase with a local Whisper (src-tauri `transcribe`).
// In a plain browser we use the Web Speech API.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const isTauri = typeof (window as any).__TAURI_INTERNALS__ !== 'undefined'

// WebView2/Chromium ends a recognition session after a pause in speech (and after ~60s)
// even with `continuous = true`, so we restart it until the user explicitly stops.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Recognition = any

// Errors that won't fix themselves by restarting — give up instead of looping.
const FATAL_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported'])

// Filler words (um, umm, uh, er, erm, hmm, mm) plus any comma the recogniser attached to them.
const FILLERS = /\b(?:u+m+|u+h+|e+r+m*|h+m+|m{2,})\b[,.]?/gi

function stripFillers(text: string) {
  return text.replace(FILLERS, '').replace(/\s{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').trim()
}

// Whisper (and Web Speech) write US spelling; convert to Canadian. Canadian keeps -ize/-yze,
// so only -our, -re, doubled-l, -ce and a few one-offs change. Suffixes are listed explicitly
// because Canadian drops the u in e.g. honorary, laborious, humorous.
const OUR_STEMS = ['behavior', 'color', 'endeavor', 'favor', 'flavor', 'harbor', 'honor', 'humor', 'labor', 'neighbor', 'odor', 'rumor', 'savor', 'armor', 'vapor', 'parlor', 'valor', 'rigor', 'clamor']
const OUR_SUFFIX = '(s|ed|ing|ful|fully|less|able|ably|al|ally|ite|ites|er|ers|hood|hoods|ist|ists|way|ways)?'
const RE_WORDS: Record<string, string> = {
  center: 'centre', centers: 'centres', centered: 'centred', centering: 'centring',
  theater: 'theatre', theaters: 'theatres', fiber: 'fibre', fibers: 'fibres', fiberglass: 'fibreglass',
  caliber: 'calibre', somber: 'sombre', meager: 'meagre', luster: 'lustre', specter: 'spectre',
  meters: 'metres', millimeter: 'millimetre', millimeters: 'millimetres', centimeter: 'centimetre',
  centimeters: 'centimetres', kilometer: 'kilometre', kilometers: 'kilometres', liter: 'litre', liters: 'litres',
  maneuver: 'manoeuvre', maneuvers: 'manoeuvres', maneuvered: 'manoeuvred', maneuvering: 'manoeuvring',
}
const DOUBLE_L_STEMS = ['travel', 'model', 'label', 'cancel', 'fuel', 'level', 'signal', 'counsel', 'channel', 'tunnel', 'panel', 'marshal', 'total', 'jewel', 'dial', 'duel', 'enamel', 'funnel', 'pedal', 'shovel', 'snorkel', 'tassel', 'bevel', 'chisel', 'stencil', 'pencil', 'equal']
const OTHER_WORDS: Record<string, string> = {
  gray: 'grey', grays: 'greys', grayed: 'greyed', grayish: 'greyish', grayscale: 'greyscale',
  defense: 'defence', offense: 'offence', catalog: 'catalogue', catalogs: 'catalogues', dialog: 'dialogue', dialogs: 'dialogues',
  analog: 'analogue', mold: 'mould', molds: 'moulds', molded: 'moulded', molding: 'moulding', moldings: 'mouldings',
  jewelry: 'jewellery', marvelous: 'marvellous', marvelously: 'marvellously', woolen: 'woollen',
  fulfill: 'fulfil', fulfills: 'fulfils', enroll: 'enrol', enrolls: 'enrols', skillful: 'skilful', skillfully: 'skilfully',
  willful: 'wilful', installment: 'instalment', enrollment: 'enrolment', fulfillment: 'fulfilment',
  ...RE_WORDS,
}
const SPELLINGS: [RegExp, (m: string, ...g: string[]) => string][] = [
  [new RegExp(`\\b(${OUR_STEMS.join('|')})${OUR_SUFFIX}\\b`, 'gi'), (_, stem, suf = '') => stem.slice(0, -1) + (stem.endsWith('R') ? 'UR' : 'ur') + suf],
  [new RegExp(`\\b(${DOUBLE_L_STEMS.join('|')})(ed|ing|er|ers)\\b`, 'gi'), (_, stem, suf) => stem + stem.slice(-1) + suf],
  [new RegExp(`\\b(${Object.keys(OTHER_WORDS).join('|')})\\b`, 'gi'), m => matchCase(m, OTHER_WORDS[m.toLowerCase()])],
]

function matchCase(original: string, replacement: string) {
  if (original === original.toUpperCase() && original.length > 1) return replacement.toUpperCase()
  if (original[0] === original[0].toUpperCase()) return replacement[0].toUpperCase() + replacement.slice(1)
  return replacement
}

function canadianSpelling(text: string) {
  return SPELLINGS.reduce((t, [re, fn]) => t.replace(re, fn), text)
}

// Whisper marks non-speech as e.g. "[BLANK_AUDIO]" or "(wind blowing)".
function stripWhisperTags(text: string) {
  return text.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
}

const SAMPLE_RATE = 16000
const SPEECH_RMS = 0.01          // buffer loudness that counts as speech
const PAUSE_MS = 2000            // silence after speech that ends a live phrase
const MAX_PHRASE_MS = 25000      // Whisper handles up to 30s per call
const KEEP_SILENCE_MS = 1000     // the whole-recording pass keeps at most this much of each pause (long silence makes Whisper invent text)

// Words from the course, so Whisper spells them right. Given to every transcription as a prompt.
const VOCABULARY = 'Industrial design feedback on form, function, proportion, ergonomics, affordance, sketching, ' +
  'orthographic drawing, line work, rendering, CAD, SolidWorks, Plasticity, prototype, iteration, user research, ' +
  'materials, CMF, manufacturability, injection moulding, presentation boards.'

// Whisper writes "..." where you paused to think ("strong, but... the handle"). Feedback doesn't want it.
function stripPauseEllipses(text: string) {
  return text.replace(/\s*(?:\.{3}|…)\s*(?=\S)/g, ' ').replace(/\s*(?:\.{3}|…)\s*$/, '')
}

const tidy = (text: string) => canadianSpelling(stripFillers(stripPauseEllipses(stripWhisperTags(text))))
const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length

function toWav(chunks: Float32Array[]) {
  const n = chunks.reduce((a, c) => a + c.length, 0)
  const buf = new ArrayBuffer(44 + n * 2)
  const v = new DataView(buf)
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, SAMPLE_RATE, true); v.setUint32(28, SAMPLE_RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  str(36, 'data'); v.setUint32(40, n * 2, true)
  let o = 44
  for (const c of chunks) for (let i = 0; i < c.length; i++, o += 2) v.setInt16(o, Math.max(-1, Math.min(1, c[i])) * 0x7fff, true)
  return new Uint8Array(buf)
}

/** A change to the dictated-into text, given the text as it is now. */
export type TextUpdate = (prev: string) => string

const append = (t: string): TextUpdate => prev => prev ? prev + ' ' + t : t
// Swap the rough live text for the clean version, unless it was edited in the meantime.
const replace = (live: string, clean: string): TextUpdate => prev => {
  const i = prev.lastIndexOf(live)
  return i === -1 ? prev : prev.slice(0, i) + clean + prev.slice(i + live.length)
}

interface Session {
  end: () => void              // stop the mic (the clean-up pass then runs)
  done: Promise<void>          // all transcription for this recording finished
  discard: boolean             // drop anything transcribed from now on
  collected: TextUpdate[] | null // updates made after stop(current), to hand back to the caller
}

/**
 * Dictation into a text field. `onUpdate` receives changes to apply to the text (pass a state setter).
 * Desktop: each phrase appears as you speak; when you stop, the whole recording is transcribed again
 * with a more accurate model and replaces the phrase-by-phrase text, so pausing to think mid-sentence
 * doesn't leave broken sentences.
 *
 * `stop()` cancels: anything still being transcribed is dropped. `stop(current)` is for saving: it
 * resolves with `current` plus whatever was still being transcribed, once it's done.
 */
export function useDictation(onUpdate: (update: TextUpdate) => void) {
  const [recording, setRecording] = useState(false)
  const [finishing, setFinishing] = useState(false)   // the clean-up pass is running
  const wantedRef = useRef(false)
  const recognitionRef = useRef<Recognition>(null)   // web path
  const sessionRef = useRef<Session | null>(null)    // native path
  const onUpdateRef = useRef(onUpdate)
  useEffect(() => { onUpdateRef.current = onUpdate })

  const stop = useCallback(async (current?: string): Promise<string> => {
    wantedRef.current = false
    recognitionRef.current?.stop()
    recognitionRef.current = null
    setRecording(false)
    const s = sessionRef.current
    if (!s) return current ?? ''
    if (current === undefined) s.discard = true
    else s.collected = []
    s.end()
    await s.done
    return (s.collected ?? []).reduce((t, f) => f(t), current ?? '')
  }, [])

  const startWhisper = useCallback(async () => {
    wantedRef.current = true
    setRecording(true)
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    } catch (err) {
      stop()
      alert(`Couldn't open the microphone: ${err}`)
      return
    }
    if (!wantedRef.current) { stream.getTracks().forEach(t => t.stop()); return }

    const ctx = new AudioContext({ sampleRate: SAMPLE_RATE })
    const source = ctx.createMediaStreamSource(stream)
    const proc = ctx.createScriptProcessor(4096, 1, 1)
    let phrase: Float32Array[] = []     // the live phrase being spoken
    let heardSpeech = false
    let silentMs = 0
    let phraseMs = 0
    const recordingAudio: Float32Array[] = []  // the whole recording, long pauses shortened, for the clean-up pass
    let pauseMs = 0
    const livePieces: string[] = []
    let failed = false
    // Phrases are transcribed one at a time so text lands in the order it was spoken.
    let queue = Promise.resolve()
    let resolveDone!: () => void
    const session: Session = { end: () => {}, done: new Promise(r => { resolveDone = r }), discard: false, collected: null }
    sessionRef.current = session

    const emit = (update: TextUpdate) => {
      if (session.discard) return
      onUpdateRef.current(update)
      session.collected?.push(update)
    }
    const run = (wav: Uint8Array, prompt: string, accurate: boolean) =>
      invoke<string>('transcribe', { wav: Array.from(wav), prompt, accurate }).then(tidy)
    const fail = (err: unknown) => {
      if (failed) return
      failed = true
      stop()
      alert(String(err))
    }

    const flush = () => {
      const chunks = phrase
      const hasSpeech = heardSpeech
      phrase = []; heardSpeech = false; silentMs = 0; phraseMs = 0
      if (!hasSpeech) return
      const wav = toWav(chunks)
      queue = queue.then(async () => {
        if (failed || session.discard) return
        try {
          // What's been said so far helps Whisper carry on the sentence and keep the spelling consistent.
          const text = await run(wav, `${VOCABULARY} ${livePieces.join(' ').slice(-300)}`, false)
          if (text) { livePieces.push(text); emit(append(text)) }
        } catch (err) { fail(err) }
      })
    }

    proc.onaudioprocess = e => {
      const data = new Float32Array(e.inputBuffer.getChannelData(0))
      const ms = (data.length / SAMPLE_RATE) * 1000
      let sum = 0
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i]
      const loud = Math.sqrt(sum / data.length) > SPEECH_RMS
      if (loud) { heardSpeech = true; silentMs = 0; pauseMs = 0 } else { silentMs += ms; pauseMs += ms }
      // Keep a little leading silence so the first word isn't clipped, but don't pile up quiet audio.
      if (!heardSpeech && phrase.length >= 2) phrase.shift()
      phrase.push(data)
      phraseMs += ms
      // The first word brings its lead-in (already in `phrase`); after that, every buffer except long pauses.
      if (recordingAudio.length === 0) { if (loud) recordingAudio.push(...phrase) }
      else if (pauseMs <= KEEP_SILENCE_MS) recordingAudio.push(data)
      if (heardSpeech && (silentMs >= PAUSE_MS || phraseMs >= MAX_PHRASE_MS)) flush()
    }
    source.connect(proc)
    proc.connect(ctx.destination)

    let ended = false
    session.end = () => {
      if (ended) return
      ended = true
      proc.onaudioprocess = null
      source.disconnect(); proc.disconnect()
      stream.getTracks().forEach(t => t.stop())
      ctx.close()
      flush()
      queue = queue.then(async () => {
        // Clean-up pass: only worth it once something was said, and only if nothing failed.
        if (failed || session.discard || livePieces.length === 0) return
        setFinishing(true)
        try {
          const live = livePieces.join(' ')
          const clean = await run(toWav(recordingAudio), VOCABULARY, true)
          // Whisper occasionally skips a stretch of a long recording. If the clean version is much
          // shorter than what was heard live, keep the live text.
          if (clean && clean !== live && wordCount(clean) >= wordCount(live) * 0.8) emit(replace(live, clean))
        } catch { /* keep the live text */ }
      })
      queue.finally(() => {
        if (sessionRef.current === session) sessionRef.current = null
        setFinishing(false)
        resolveDone()
      })
    }
  }, [stop])

  const startWeb = useCallback(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition
    if (!SR) return
    const r: Recognition = new SR()
    r.continuous = true
    r.interimResults = false
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    r.onresult = (e: any) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const transcript = canadianSpelling(stripFillers(Array.from({ length: e.results.length - e.resultIndex }, (_: any, i: number) =>
        e.results[e.resultIndex + i][0].transcript
      ).join(' ')))
      if (transcript) onUpdateRef.current(append(transcript))
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    r.onerror = (e: any) => { if (FATAL_ERRORS.has(e.error)) wantedRef.current = false }
    r.onend = () => {
      if (wantedRef.current && recognitionRef.current === r) {
        try { r.start(); return } catch { /* fall through and stop */ }
      }
      if (recognitionRef.current === r) { recognitionRef.current = null; wantedRef.current = false; setRecording(false) }
    }
    wantedRef.current = true
    recognitionRef.current = r
    r.start()
    setRecording(true)
  }, [])

  const toggle = useCallback(() => {
    if (wantedRef.current) {
      // Stop button: the mic stops, and the clean-up pass still lands in the text.
      wantedRef.current = false
      recognitionRef.current?.stop()
      recognitionRef.current = null
      setRecording(false)
      sessionRef.current?.end()
    } else if (sessionRef.current) {
      return   // still tidying up the last recording
    } else if (isTauri) startWhisper()
    else startWeb()
  }, [startWhisper, startWeb])

  useEffect(() => () => {
    wantedRef.current = false
    recognitionRef.current?.stop()
    const s = sessionRef.current
    if (s) { s.discard = true; s.end() }
  }, [])

  return { recording, finishing, toggle, stop }
}
