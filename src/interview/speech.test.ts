// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chooseVoice, useSpeechRecognition, useSpeechSynthesis, type RecognitionEvent } from './speech'

class MockRecognition {
  static instances: MockRecognition[] = []
  lang = ''
  interimResults = false
  continuous = false
  onstart: (() => void) | null = null
  onresult: ((event: RecognitionEvent) => void) | null = null
  onerror: ((event: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  start = vi.fn(() => this.onstart?.())
  abort = vi.fn(() => this.onend?.())

  constructor() { MockRecognition.instances.push(this) }
}

function segment(transcript: string, isFinal = false) {
  return { isFinal, 0: { transcript } }
}

class MockUtterance {
  onstart: (() => void) | null = null
  onend: (() => void) | null = null
  onerror: ((event: { error: string }) => void) | null = null
  lang = ''
  rate = 1
  voice: SpeechSynthesisVoice | null = null
  constructor(readonly text: string) {}
}

const voice = (name: string, lang: string, preferred = false): SpeechSynthesisVoice => ({
  name, lang, voiceURI: name, default: preferred, localService: true,
})
const options = { character: 'sarah', language: 'en-PH', rate: 0.9, voiceURI: '' } as const

function synthesis() {
  const speak = vi.fn<(utterance: MockUtterance) => void>()
  const cancel = vi.fn()
  vi.stubGlobal('speechSynthesis', { speak, cancel, getVoices: () => [voice('Sarah', 'en-US')] })
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance)
  return { speak, cancel }
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  MockRecognition.instances = []
})

describe('Browser speech recognition', () => {
  it('offers a feature-detected path when the recognition API is unavailable', () => {
    const transcript = vi.fn()
    const { result } = renderHook(() => useSpeechRecognition(transcript))
    expect(result.current.supported).toBe(false)
    act(() => result.current.start('en-PH'))
    expect(transcript).not.toHaveBeenCalled()
  })

  it('handles interim events and emits each final segment once', async () => {
    vi.stubGlobal('webkitSpeechRecognition', MockRecognition)
    const transcript = vi.fn()
    const { result, unmount } = renderHook(() => useSpeechRecognition(transcript))
    act(() => result.current.start('en-PH'))
    const recognition = MockRecognition.instances[0]
    expect(recognition.lang).toBe('en-PH')
    expect(recognition.continuous).toBe(true)
    act(() => recognition.onresult?.({ resultIndex: 0, results: [segment('review the draft')] }))
    expect(result.current.interim).toBe('review the draft')
    act(() => recognition.onresult?.({
      resultIndex: 0,
      results: [segment('review the draft', true), segment('then check')],
    }))
    act(() => recognition.onresult?.({
      resultIndex: 0,
      results: [segment('review the draft', true), segment('then check again', true)],
    }))
    expect(transcript.mock.calls).toEqual([['review the draft'], ['then check again']])
    expect(result.current.interim).toBe('')
    await act(async () => result.current.stop())
    expect(result.current.status).toBe('idle')
    unmount()
    expect(recognition.abort).toHaveBeenCalledTimes(1)
    expect(recognition.onresult).toBeNull()
  })

  it('restarts unexpected endings and releases the active session on unmount', () => {
    vi.stubGlobal('SpeechRecognition', MockRecognition)
    vi.useFakeTimers()
    const { result, unmount } = renderHook(() => useSpeechRecognition(vi.fn()))
    act(() => result.current.start('en-GB'))
    act(() => MockRecognition.instances[0].onend?.())
    expect(result.current.status).toBe('idle')
    act(() => vi.advanceTimersByTime(400))
    expect(MockRecognition.instances).toHaveLength(2)
    expect(result.current.status).toBe('listening')
    unmount()
    expect(MockRecognition.instances[1].abort).toHaveBeenCalledTimes(1)
    expect(MockRecognition.instances[1].onend).toBeNull()
  })

  it('shows microphone permission failure and skips automatic retry', () => {
    vi.stubGlobal('SpeechRecognition', MockRecognition)
    vi.useFakeTimers()
    const { result } = renderHook(() => useSpeechRecognition(vi.fn()))
    act(() => result.current.start('en-US'))
    act(() => {
      MockRecognition.instances[0].onerror?.({ error: 'not-allowed' })
      MockRecognition.instances[0].onend?.()
    })
    expect(result.current.error).toMatch(/permission was denied/i)
    act(() => vi.advanceTimersByTime(1_000))
    expect(MockRecognition.instances).toHaveLength(1)
  })

  it('falls back from an unsupported English locale to en-US', () => {
    vi.stubGlobal('SpeechRecognition', MockRecognition)
    vi.useFakeTimers()
    const { result } = renderHook(() => useSpeechRecognition(vi.fn()))
    act(() => result.current.start('en-PH'))
    act(() => {
      MockRecognition.instances[0].onerror?.({ error: 'language-not-supported' })
      MockRecognition.instances[0].onend?.()
      vi.advanceTimersByTime(400)
    })
    expect(MockRecognition.instances[1].lang).toBe('en-US')
    expect(result.current.status).toBe('listening')
  })
})

describe('Browser voice playback', () => {
  it('prefers explicit voice selection and searches English voices when no language matches', () => {
    const voices = [voice('Marie', 'fr-FR', true), voice('Sarah', 'en-US'), voice('Daniel', 'en-GB')]
    expect(chooseVoice(voices, 'en-PH', '', 'sarah')?.name).toBe('Sarah')
    expect(chooseVoice(voices, 'en-GB', 'Sarah', 'alex')?.name).toBe('Sarah')
    expect(chooseVoice(voices, 'en-GB', '', 'alex')?.name).toBe('Daniel')
  })

  it('continues with readable questions when synthesis is unsupported', async () => {
    const { result } = renderHook(useSpeechSynthesis)
    expect(result.current.supported).toBe(false)
    await act(async () => result.current.speak('What would you do?', options))
    expect(result.current.speaking).toBe(false)
  })

  it('changes speaking state only during playback and settles a cancellation', async () => {
    const mocked = synthesis()
    const { result } = renderHook(useSpeechSynthesis)
    let playback: Promise<void> | undefined
    act(() => { playback = result.current.speak('What would you do?', options) })
    const utterance = mocked.speak.mock.calls[0][0]
    expect(result.current.speaking).toBe(false)
    expect(utterance.voice?.name).toBe('Sarah')
    act(() => utterance.onstart?.())
    expect(result.current.speaking).toBe(true)
    await act(async () => {
      result.current.cancel()
      await playback
    })
    expect(result.current.speaking).toBe(false)
    expect(mocked.cancel).toHaveBeenCalledTimes(1)
    expect(utterance.onend).toBeNull()
  })

  it('releases the speech queue if a browser reports no start event', async () => {
    synthesis()
    vi.useFakeTimers()
    const { result } = renderHook(useSpeechSynthesis)
    act(() => { void result.current.speak('Read this question', options) })
    await act(async () => { await vi.advanceTimersByTimeAsync(4_000) })
    expect(result.current.speaking).toBe(false)
    expect(result.current.error).toMatch(/read the question/i)
  })
})
