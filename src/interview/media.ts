import { useCallback, useEffect, useRef, useState } from 'react'

export function useMediaDevice(kind: 'microphone' | 'camera') {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const current = useRef<MediaStream | null>(null)
  const request = useRef(0)
  const opening = useRef(false)

  const release = useCallback(() => {
    request.current++
    opening.current = false
    current.current?.getTracks().forEach((track) => track.stop())
    current.current = null
  }, [])
  const stop = useCallback(() => {
    release()
    setStream(null)
    setPending(false)
  }, [release])

  useEffect(() => release, [release])

  const start = useCallback(async (): Promise<boolean> => {
    if (current.current?.active) return true
    if (opening.current) return false
    setError(undefined)
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(`The ${kind} is unavailable. Use a supported browser over HTTPS or continue without it.`)
      return false
    }
    const token = ++request.current
    opening.current = true
    setPending(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: kind === 'microphone', video: kind === 'camera' })
      if (token !== request.current) {
        stream.getTracks().forEach((track) => track.stop())
        return false
      }
      current.current = stream
      setStream(stream)
      for (const track of stream.getTracks()) {
        track.addEventListener('ended', () => {
          if (current.current !== stream) return
          setError(`The ${kind} stopped. Reconnect it to continue using it.`)
          stop()
        }, { once: true })
      }
      return true
    } catch (error) {
      if (token !== request.current) return false
      const denied = error instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(error.name)
      setError(denied ? `Permission to use the ${kind} was denied. Check your browser settings.` : `The ${kind} could not start. Check your device and try again.`)
      return false
    } finally {
      if (request.current === token) {
        opening.current = false
        setPending(false)
      }
    }
  }, [kind, stop])

  return { stream, pending, error, start, stop }
}

export function useAudioActivity(stream: MediaStream | null) {
  const [level, setLevel] = useState(0)
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    setLevel(0)
    setAvailable(false)
    const AudioContext = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof window.AudioContext }).webkitAudioContext
    if (!stream || !AudioContext) return
    let context: AudioContext
    try { context = new AudioContext() } catch { return }
    let input: MediaStreamAudioSourceNode
    let analyser: AnalyserNode
    try {
      input = context.createMediaStreamSource(stream)
      analyser = context.createAnalyser()
    } catch {
      void context.close().catch(() => undefined)
      return
    }
    analyser.fftSize = 512
    input.connect(analyser)
    const samples = new Uint8Array(analyser.fftSize)
    void context.resume().catch(() => undefined)
    const timer = window.setInterval(() => {
      setAvailable(context.state === 'running')
      analyser.getByteTimeDomainData(samples)
      let energy = 0
      for (const sample of samples) energy += ((sample - 128) / 128) ** 2
      setLevel(Math.min(1, Math.sqrt(energy / samples.length) * 6))
    }, 95)
    return () => {
      window.clearInterval(timer)
      input.disconnect()
      void context.close().catch(() => undefined)
    }
  }, [stream])
  return { level, available }
}
