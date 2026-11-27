// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { interviewConfigSchema, type DeviceSettings, type InterviewDetail } from '../../shared/contracts'
import { api } from '../lib/api'
import InterviewRoom from './InterviewRoom'
import type { RecognitionEvent } from './speech'

vi.mock('../lib/api', () => ({ api: vi.fn() }))
vi.mock('./InterviewerAvatar', () => ({
  characterNames: { alex: 'Alex', sarah: 'Sarah' },
  InterviewerAvatar: () => <img alt="Pixel-art interviewer" />,
  preloadAvatar: async () => ({}),
}))

const id = 'local-session'
const path = `/interview/${id}`
const endpoint = `/interviews/${id}`
const sequence: string[] = []
const stopTrack = vi.fn()

class Recognition {
  static active: Recognition | undefined
  onstart: (() => void) | null = null
  onresult: ((event: RecognitionEvent) => void) | null = null
  onerror: ((event: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  start = () => { Recognition.active = this; sequence.push('recognize'); this.onstart?.() }
  abort = () => { Recognition.active = undefined; sequence.push('abort'); this.onend?.() }
}

class Utterance {
  static current: Utterance | undefined
  onstart: (() => void) | null = null
  onend: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(readonly text: string) {}
}

function mockAudio() {
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
  vi.stubGlobal('SpeechRecognition', Recognition)
  vi.stubGlobal('speechSynthesis', {
    getVoices: () => [],
    cancel: vi.fn(),
    speak: (utterance: Utterance) => {
      expect(Recognition.active).toBeUndefined()
      sequence.push('speak')
      Utterance.current = utterance
      utterance.onstart?.()
    },
  })
  class AudioContext {
    state = 'running'
    createMediaStreamSource = () => ({ connect: vi.fn(), disconnect: vi.fn() })
    createAnalyser = () => ({ fftSize: 0, getByteTimeDomainData: (samples: Uint8Array) => samples.fill(128) })
    resume = async () => undefined
    close = async () => undefined
  }
  vi.stubGlobal('AudioContext', AudioContext)
}

function report(devices: Partial<DeviceSettings> = {}): InterviewDetail {
  return {
    session: {
      id, careerField: 'Engineering', jobPosition: 'Civil Engineer', competencies: [],
      config: interviewConfigSchema.parse({ customCareer: 'Engineering', customPosition: 'Civil Engineer', devices: { voice: false, ...devices } }),
      plannedCategories: ['general', 'technical', 'behavioral', 'technical', 'situational'],
      currentQuestionNumber: 1, status: 'in-progress', startedAt: '2026-11-27T06:00:00Z', completedAt: null, durationSeconds: 0,
    },
    answers: [],
    evaluation: null,
    questions: [{
      id: 'question-1', number: 1, text: 'What drew you to civil engineering?', category: 'general',
      competency: null, difficulty: 'intermediate', acknowledgment: null, isFollowUp: false, source: 'bank',
    }],
  }
}

function renderRoom(fresh = false) {
  return render(
    <MemoryRouter initialEntries={[fresh ? '/setup' : { pathname: path, state: { autoStartCamera: true } }]}>
      <Routes>
        <Route path="/setup" element={<Link to={path} state={{ autoStartCamera: true }}>Start practice</Link>} />
        <Route path={path} element={<InterviewRoom sessionId={id} />} />
      </Routes>
    </MemoryRouter>,
  )
}

function voiceEvent(segments: [string, boolean][]) {
  Recognition.active?.onresult?.({
    resultIndex: 0,
    results: segments.map(([transcript, isFinal]) => ({ 0: { transcript }, isFinal })),
  })
}

const getUserMedia = vi.fn<(constraints: MediaStreamConstraints) => Promise<MediaStream>>(async () => ({
  active: true, getTracks: () => [{ stop: stopTrack, addEventListener: vi.fn() }],
}) as unknown as MediaStream)

beforeEach(() => {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
})

afterEach(() => {
  cleanup()
  sequence.length = 0
  Utterance.current = undefined
  Recognition.active = undefined
  Reflect.deleteProperty(navigator, 'mediaDevices')
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('allows transcript correction and prevents recognition from overlapping an exact replay', async () => {
  mockAudio()
  const record = report({ microphone: true })
  const next = {
    ...record,
    session: { ...record.session, currentQuestionNumber: 2 },
    questions: [...record.questions, { ...record.questions[0], id: 'question-2', number: 2, text: 'Which site records would you review first?' }],
    answers: [{ id: 'answer-1', questionId: 'question-1', text: 'A bridge project.', method: 'mixed', durationSeconds: 1, wordCount: 3, skipped: false }],
  } satisfies InterviewDetail
  vi.mocked(api).mockResolvedValueOnce(record).mockResolvedValueOnce(next)
  renderRoom()
  const mic = await screen.findByRole('button', { name: 'Start microphone' })
  expect(getUserMedia).not.toHaveBeenCalled()
  fireEvent.click(mic)
  await waitFor(() => expect(sequence).toEqual(['recognize']))

  act(() => voiceEvent([['A bridge', false]]))
  expect(screen.getByText('A bridge')).toBeVisible()
  const answer = screen.getByRole('textbox', { name: 'Answer transcript' })
  expect(answer).toHaveValue('')
  expect(screen.getByRole('button', { name: 'Submit answer' })).toBeDisabled()
  act(() => voiceEvent([['A bridge exercise', true]]))
  expect(answer).toHaveValue('A bridge exercise')
  fireEvent.change(answer, { target: { value: 'A bridge project.' } })

  fireEvent.click(screen.getByRole('button', { name: 'Repeat question' }))
  await waitFor(() => expect(sequence).toEqual(['recognize', 'abort', 'speak']))
  expect(Utterance.current?.text).toBe(record.questions[0].text)
  expect(screen.getByRole('button', { name: 'Submit answer' })).toBeDisabled()
  act(() => Utterance.current?.onend?.())
  await waitFor(() => expect(sequence).toEqual(['recognize', 'abort', 'speak', 'recognize']))
  fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }))

  await screen.findByText('Which site records would you review first?')
  expect(api).toHaveBeenLastCalledWith(`${endpoint}/answer`, expect.objectContaining({
    body: expect.objectContaining({ questionId: 'question-1', text: 'A bridge project.', method: 'mixed' }),
  }))
  expect(answer).toHaveValue('')
})

it('requires a resolved transcript and allows canceling silence-based submission', async () => {
  mockAudio()
  vi.useFakeTimers()
  vi.mocked(api).mockResolvedValueOnce(report({ microphone: true, autoSubmit: true }))
  await act(async () => { renderRoom() })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start microphone' })) })
  act(() => voiceEvent([['One completed sentence.', true], ['unfinished', false]]))
  await act(async () => { await vi.advanceTimersByTimeAsync(8_000) })
  expect(screen.queryByRole('button', { name: 'Cancel auto-submit' })).not.toBeInTheDocument()
  expect(api).toHaveBeenCalledTimes(1)

  act(() => voiceEvent([['One completed sentence.', true], ['A final point.', true]]))
  await act(async () => { await vi.advanceTimersByTimeAsync(4_200) })
  fireEvent.click(screen.getByRole('button', { name: 'Cancel auto-submit' }))
  await act(async () => { await vi.advanceTimersByTimeAsync(8_000) })
  expect(screen.getByRole('textbox')).toHaveValue('One completed sentence. A final point.')
  expect(api).toHaveBeenCalledTimes(1)
})

it('honors fresh camera opt-in without requesting devices on a recreated history entry', async () => {
  vi.mocked(api).mockResolvedValue(report({ camera: true }))
  const reopened = renderRoom()
  await screen.findByText('What drew you to civil engineering?')
  expect(getUserMedia).not.toHaveBeenCalled()
  reopened.unmount()

  const fresh = renderRoom(true)
  fireEvent.click(screen.getByRole('link', { name: 'Start practice' }))
  await waitFor(() => expect(getUserMedia).toHaveBeenCalledWith({ audio: false, video: true }))
  expect(await screen.findByLabelText('Your local camera preview')).toBeInTheDocument()
  fresh.unmount()
  expect(stopTrack).toHaveBeenCalledOnce()
})
