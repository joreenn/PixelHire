import { useCallback, useEffect, useRef, useState } from 'react'
import type { Character } from './InterviewerAvatar'

export function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  useEffect(() => {
    if (!window.speechSynthesis) return
    const update = () => setVoices(window.speechSynthesis.getVoices())
    update()
    window.speechSynthesis.addEventListener('voiceschanged', update)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', update)
  }, [])
  return voices
}

export function chooseVoice(voices: SpeechSynthesisVoice[], language: string, selected: string, character: Character) {
  const english = voices.filter((voice) => voice.lang.toLowerCase().startsWith('en'))
  const exact = english.filter((voice) => voice.lang.toLowerCase() === language.toLowerCase())
  const characterVoice = character === 'alex' ? /alex|david|daniel|james|guy|tom/i : /sarah|samantha|zira|aria|jenny|susan|karen/i
  return voices.find((voice) => voice.voiceURI === selected && selected) ??
    exact.find((voice) => characterVoice.test(voice.name)) ??
    exact.find((voice) => voice.default) ?? exact[0] ??
    english.find((voice) => characterVoice.test(voice.name)) ??
    english.find((voice) => voice.default) ?? english[0]
}

interface SpeechOptions {
  character: Character
  language: string
  rate: number
  voiceURI: string
}

export function useSpeechSynthesis() {
  const [speaking, setSpeaking] = useState(false)
  const [error, setError] = useState<string>()
  const pending = useRef<(() => void) | null>(null)
  const supported = typeof window !== 'undefined' && Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance)

  const cancel = useCallback(() => {
    if (pending.current) {
      pending.current()
      window.speechSynthesis.cancel()
    }
  }, [])
  useEffect(() => cancel, [cancel])

  const speak = useCallback((text: string, options: SpeechOptions) => {
    cancel()
    setError(undefined)
    if (!supported || !text.trim()) return Promise.resolve()

    return new Promise<void>((resolve) => {
      const synthesis = window.speechSynthesis
      const utterance = new window.SpeechSynthesisUtterance(text)
      const voice = chooseVoice(synthesis.getVoices(), options.language, options.voiceURI, options.character)
      utterance.lang = voice?.lang ?? options.language
      utterance.voice = voice ?? null
      utterance.rate = options.rate
      let deadline: number
      const finish = () => {
        window.clearTimeout(deadline)
        utterance.onstart = utterance.onend = utterance.onerror = null
        pending.current = null
        setSpeaking(false)
        resolve()
      }
      const fail = () => {
        setError('Voice playback is unavailable. Read the question to continue.')
        finish()
      }
      const timeout = () => {
        fail()
        synthesis.cancel()
      }
      deadline = window.setTimeout(timeout, 4_000)
      pending.current = finish
      utterance.onstart = () => {
        window.clearTimeout(deadline)
        deadline = window.setTimeout(timeout, Math.min(105_000, Math.max(15_000, text.length * 130 / options.rate)))
        setSpeaking(true)
      }
      utterance.onend = finish
      utterance.onerror = (event) => {
        if (event.error === 'canceled' || event.error === 'interrupted') finish()
        else fail()
      }
      try {
        synthesis.speak(utterance)
      } catch {
        fail()
      }
    })
  }, [cancel, supported])

  return { supported, speaking, error, speak, cancel }
}

interface RecognitionResult {
  isFinal: boolean
  0?: { transcript: string }
}

export interface RecognitionEvent {
  resultIndex: number
  results: ArrayLike<RecognitionResult>
}

interface RecognitionInstance {
  lang: string
  interimResults: boolean
  continuous: boolean
  onstart: (() => void) | null
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  abort: () => void
}

type RecognitionConstructor = new () => RecognitionInstance
type RecognitionWindow = Window & {
  SpeechRecognition?: RecognitionConstructor
  webkitSpeechRecognition?: RecognitionConstructor
}

export function collectRecognition(event: RecognitionEvent, seen: Set<number>) {
  const final: string[] = []
  const interim: string[] = []
  for (let index = 0; index < event.results.length; index++) {
    const result = event.results[index]
    const transcript = result[0]?.transcript.trim()
    if (!transcript) continue
    if (!result.isFinal) interim.push(transcript)
    else if (index >= event.resultIndex && !seen.has(index)) {
      seen.add(index)
      final.push(transcript)
    }
  }
  return { final: final.join(' '), interim: interim.join(' ') }
}

const recognitionErrors: Record<string, string> = {
  'not-allowed': 'Microphone permission was denied. Enable access in your browser or type your answer.',
  'service-not-allowed': 'This browser blocks speech recognition. You can still type your answer.',
  'audio-capture': 'A microphone is unavailable. Check your connected device or type your answer.',
  'network': 'Speech recognition could not connect. Check your internet connection or type your answer.',
  'language-not-supported': 'This browser does not recognize the selected language. You can still type your answer.',
  'no-speech': 'No speech was detected. Speak clearly or type your answer.',
}

type RecognitionStatus = 'idle' | 'starting' | 'listening'

export function useSpeechRecognition(onFinal: (text: string) => void) {
  const [status, setStatus] = useState<RecognitionStatus>('idle')
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<string>()
  const callback = useRef(onFinal)
  const active = useRef<RecognitionInstance | null>(null)
  const wanted = useRef(false)
  const mounted = useRef(true)
  const startTimer = useRef<number | undefined>(undefined)
  const stopping = useRef<Promise<void> | null>(null)
  const recognitionWindow = typeof window === 'undefined' ? undefined : window as RecognitionWindow
  const SpeechRecognition = recognitionWindow?.SpeechRecognition ?? recognitionWindow?.webkitSpeechRecognition

  useEffect(() => { callback.current = onFinal }, [onFinal])

  const stop = useCallback((): Promise<void> => {
    wanted.current = false
    window.clearTimeout(startTimer.current)
    if (mounted.current) {
      setStatus('idle')
      setInterim('')
    }
    const instance = active.current
    if (!instance) return Promise.resolve()
    if (stopping.current) return stopping.current
    const finished = new Promise<void>((resolve) => {
      const finish = () => {
        window.clearTimeout(timeout)
        instance.onstart = instance.onresult = instance.onerror = instance.onend = null
        if (active.current === instance) active.current = null
        resolve()
      }
      const timeout = window.setTimeout(finish, 500)
      instance.onend = finish
      instance.onresult = instance.onerror = instance.onstart = null
      try { instance.abort() } catch { finish() }
    })
    stopping.current = finished
    void finished.then(() => { if (stopping.current === finished) stopping.current = null })
    return finished
  }, [])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      void stop()
    }
  }, [stop])

  const start = useCallback((language: string) => {
    if (!SpeechRecognition || wanted.current || active.current) return
    wanted.current = true
    setError(undefined)
    let rapidEnds = 0
    let selectedLanguage = language

    function open() {
      if (!wanted.current || !mounted.current || !SpeechRecognition) return
      const instance = new SpeechRecognition()
      const seen = new Set<number>()
      const opened = Date.now()
      instance.lang = selectedLanguage
      instance.interimResults = true
      instance.continuous = true
      active.current = instance
      setStatus('starting')
      instance.onstart = () => { if (wanted.current) setStatus('listening') }
      instance.onresult = (event) => {
        if (!wanted.current || active.current !== instance) return
        const result = collectRecognition(event, seen)
        if (result.final) {
          callback.current(result.final)
          setError(undefined)
        }
        setInterim(result.interim)
      }
      instance.onerror = (event) => {
        if (!wanted.current || active.current !== instance) return
        if (event.error === 'language-not-supported' && selectedLanguage !== 'en-US') {
          selectedLanguage = 'en-US'
          setError('This browser will retry recognition with English (US).')
          return
        }
        setError(recognitionErrors[event.error] ?? 'Speech recognition stopped. Restart the microphone or type your answer.')
        if (event.error !== 'no-speech') wanted.current = false
      }
      instance.onend = () => {
        if (active.current !== instance) return
        instance.onstart = instance.onresult = instance.onerror = instance.onend = null
        active.current = null
        setStatus('idle')
        setInterim('')
        if (!wanted.current || !mounted.current) return
        rapidEnds = Date.now() - opened < 2_000 ? rapidEnds + 1 : 0
        if (rapidEnds < 3) startTimer.current = window.setTimeout(open, 400)
        else {
          wanted.current = false
          setError('Speech recognition stopped repeatedly. Restart the microphone or type your answer.')
        }
      }
      try { instance.start() } catch {
        wanted.current = false
        active.current = null
        setStatus('idle')
        setError('Speech recognition could not start. Check your microphone or type your answer.')
      }
    }
    open()
  }, [SpeechRecognition])

  return { supported: Boolean(SpeechRecognition), status, interim, error, start, stop }
}
