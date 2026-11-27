// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAudioActivity, useMediaDevice } from './media'

const stopTrack = vi.fn()
const stream = {
  active: true,
  getTracks: () => [{ stop: stopTrack, addEventListener: vi.fn() }],
} as unknown as MediaStream

afterEach(() => {
  cleanup()
  stopTrack.mockClear()
  Reflect.deleteProperty(navigator, 'mediaDevices')
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function media(getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>) {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
}

describe('Local media controls', () => {
  it('requests permission only on enable, then stops camera tracks on disable', async () => {
    const getUserMedia = vi.fn(async () => stream)
    media(getUserMedia)
    const { result } = renderHook(() => useMediaDevice('camera'))
    expect(getUserMedia).not.toHaveBeenCalled()
    await act(async () => { await result.current.start() })
    expect(getUserMedia).toHaveBeenCalledWith({ audio: false, video: true })
    expect(result.current.stream).toBe(stream)
    act(() => result.current.stop())
    expect(stopTrack).toHaveBeenCalledTimes(1)
    expect(result.current.stream).toBeNull()
  })

  it('reports microphone permission denial while keeping manual input available', async () => {
    media(async () => { throw new DOMException('Permission rejected', 'NotAllowedError') })
    const { result } = renderHook(() => useMediaDevice('microphone'))
    await act(async () => { await result.current.start() })
    expect(result.current.error).toMatch(/microphone was denied/i)
    expect(result.current.stream).toBeNull()
    expect(result.current.pending).toBe(false)
  })

  it('discards permission results that arrive after routing away', async () => {
    let allow: (stream: MediaStream) => void = () => undefined
    media(() => new Promise((resolve) => { allow = resolve }))
    const { result, unmount } = renderHook(() => useMediaDevice('microphone'))
    let opened: Promise<boolean> | undefined
    act(() => { opened = result.current.start() })
    unmount()
    await act(async () => { allow(stream); await opened })
    expect(stopTrack).toHaveBeenCalledTimes(1)
    await expect(opened).resolves.toBe(false)
  })

  it('measures quiet and activity levels and closes the audio context on cleanup', () => {
    vi.useFakeTimers()
    let amplitude = 128
    const disconnect = vi.fn()
    const close = vi.fn(async () => undefined)
    class MockAudio {
      state = 'running'
      createMediaStreamSource = () => ({ disconnect, connect: vi.fn() })
      createAnalyser = () => ({ fftSize: 0, getByteTimeDomainData: (samples: Uint8Array) => samples.fill(amplitude) })
      resume = async () => undefined
      close = close
    }
    vi.stubGlobal('AudioContext', MockAudio)
    const { result, unmount } = renderHook(() => useAudioActivity(stream))
    act(() => vi.advanceTimersByTime(95))
    expect(result.current).toEqual({ available: true, level: 0 })
    amplitude = 148
    act(() => vi.advanceTimersByTime(95))
    expect(result.current.level).toBeGreaterThan(0.16)
    unmount()
    expect(disconnect).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()
  })
})
