// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { interviewConfigSchema, type DeviceSettings, type InterviewDetail } from '../../shared/contracts'
import { api, ApiError } from '../lib/api'
import { answerDraftKey, readAnswerDrafts } from '../lib/answerDrafts'
import InterviewRoom from './InterviewRoom'
import type { RecognitionEvent } from './speech'

vi.mock('../lib/api', async importOriginal => ({ ...await importOriginal<typeof import('../lib/api')>(), api: vi.fn() }))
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
const openDialog = vi.fn(function (this: HTMLDialogElement) { this.open = true })
const closeDialog = vi.fn(function (this: HTMLDialogElement) { this.open = false })

class Recognition {
  static active: Recognition | undefined
  onstart: (() => void) | null = null
  onspeechstart: (() => void) | null = null
  onspeechend: (() => void) | null = null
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
        <Route path={`${path}/results`} element={<h1>Interview results</h1>} />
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

function approveTranscription() {
  fireEvent.click(screen.getByRole('button', { name: 'Use microphone' }))
}

const getUserMedia = vi.fn<(constraints: MediaStreamConstraints) => Promise<MediaStream>>(async () => ({
  active: true, getTracks: () => [{ stop: stopTrack, addEventListener: vi.fn() }],
}) as unknown as MediaStream)

beforeEach(() => {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { value: openDialog, configurable: true },
    close: { value: closeDialog, configurable: true },
  })
})

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  sequence.length = 0
  Utterance.current = undefined
  Recognition.active = undefined
  Reflect.deleteProperty(navigator, 'mediaDevices')
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
  vi.resetAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it.each([
  [true, 'Start microphone'],
  [false, 'Enable microphone'],
] as const)('discloses browser transcription before enabling the microphone (preferred: %s)', async (microphone, label) => {
  mockAudio()
  vi.mocked(api).mockResolvedValueOnce(report({ microphone }))
  renderRoom()
  const control = await screen.findByRole('button', { name: label })
  fireEvent.click(control)
  const dialog = screen.getByRole('dialog', { name: 'Use the microphone?' })
  expect(dialog).toHaveAccessibleDescription(/browser may send microphone audio to its speech recognition service/)
  expect(getUserMedia).not.toHaveBeenCalled()
  expect(Recognition.active).toBeUndefined()

  fireEvent.click(screen.getByRole('button', { name: 'Keep typing' }))
  expect(dialog).not.toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Answer transcript' })).not.toHaveAttribute('readonly')
  expect(getUserMedia).not.toHaveBeenCalled()

  fireEvent.click(control)
  approveTranscription()
  await waitFor(() => expect(Recognition.active).toBeDefined())
  expect(getUserMedia).toHaveBeenCalledExactlyOnceWith({ audio: true, video: false })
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
  approveTranscription()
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
  expect(readAnswerDrafts(answerDraftKey(undefined, id))).toEqual([])
})

it('requires a resolved transcript and allows canceling silence-based submission', async () => {
  mockAudio()
  vi.useFakeTimers()
  vi.mocked(api).mockResolvedValueOnce(report({ microphone: true, autoSubmit: true }))
  await act(async () => { renderRoom() })
  fireEvent.click(screen.getByRole('button', { name: 'Start microphone' }))
  await act(async () => { approveTranscription() })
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

it('waits for a fresh visible countdown before submitting a voice answer', async () => {
  mockAudio()
  vi.useFakeTimers()
  let hidden = false
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  const record = report({ microphone: true, autoSubmit: true })
  vi.mocked(api).mockResolvedValue(record)
  await act(async () => { renderRoom() })
  fireEvent.click(screen.getByRole('button', { name: 'Start microphone' }))
  await act(async () => { approveTranscription() })
  await act(async () => { await vi.advanceTimersByTimeAsync(100) })
  act(() => voiceEvent([['The final transcript.', true]]))
  await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
  expect(screen.getByRole('button', { name: 'Cancel auto-submit' })).toBeVisible()

  act(() => {
    hidden = true
    document.dispatchEvent(new Event('visibilitychange'))
  })
  expect(screen.queryByRole('button', { name: 'Cancel auto-submit' })).not.toBeInTheDocument()
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
  expect(api).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('textbox')).toHaveValue('The final transcript.')

  act(() => {
    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await act(async () => { await vi.advanceTimersByTimeAsync(3_800) })
  expect(screen.queryByRole('button', { name: 'Cancel auto-submit' })).not.toBeInTheDocument()
  await act(async () => { await vi.advanceTimersByTimeAsync(200) })
  expect(screen.getByText('Submitting in 3s')).toBeVisible()
  expect(api).toHaveBeenLastCalledWith(endpoint, expect.not.objectContaining({ method: 'POST' }))
  expect(api).toHaveBeenCalledTimes(2)
  await act(async () => { await vi.advanceTimersByTimeAsync(3_000) })
  expect(api).toHaveBeenLastCalledWith(`${endpoint}/answer`, expect.objectContaining({ method: 'POST' }))
})

it.each(['button', 'escape'])('closes the native end dialog before unmounting by %s', async dismissal => {
  const record = report()
  vi.mocked(api).mockResolvedValueOnce(record)
  renderRoom()
  await screen.findByText(record.questions[0].text)
  fireEvent.click(screen.getByRole('button', { name: 'End interview' }))
  const dialog = screen.getByRole('dialog', { name: 'End this interview?' })
  expect(dialog).toBeVisible()
  if (dismissal === 'button') fireEvent.click(screen.getByRole('button', { name: 'Keep practicing' }))
  else fireEvent(dialog, new Event('cancel', { cancelable: true }))
  expect(dialog).not.toBeInTheDocument()
  expect(closeDialog).toHaveBeenCalledOnce()
})

it('lets the server record practice time on pause without sending a duration', async () => {
  const record = report()
  vi.mocked(api).mockResolvedValueOnce(record).mockResolvedValueOnce({ ...record, session: { ...record.session, status: 'paused' } })
  renderRoom()
  await screen.findByText(record.questions[0].text)
  fireEvent.click(screen.getByRole('button', { name: 'Pause interview' }))
  await waitFor(() => expect(api).toHaveBeenLastCalledWith(`${endpoint}/pause`, expect.objectContaining({ method: 'POST', body: undefined })))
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

it('reconciles a saved next question before reopening an interrupted session', async () => {
  const record = report()
  const nextQuestion = { ...record.questions[0], id: 'question-2', number: 2, text: 'Which site records would you review first?' }
  const interrupted = {
    ...record,
    questions: [...record.questions, nextQuestion],
    answers: [{ id: 'answer-1', questionId: 'question-1', text: 'A bridge project.', method: 'text', durationSeconds: 1, wordCount: 3, skipped: false }],
  } satisfies InterviewDetail
  const repaired = { ...interrupted, session: { ...interrupted.session, currentQuestionNumber: 2 } }
  let finishRepair!: (value: InterviewDetail) => void
  vi.mocked(api)
    .mockResolvedValueOnce(interrupted)
    .mockReturnValueOnce(new Promise<InterviewDetail>(resolve => { finishRepair = resolve }))
    .mockResolvedValueOnce({
      ...repaired,
      session: { ...repaired.session, currentQuestionNumber: 3 },
      questions: [...repaired.questions, { ...nextQuestion, id: 'question-3', number: 3, text: 'How would you document the issue?' }],
      answers: [...repaired.answers, { ...interrupted.answers[0], id: 'answer-2', questionId: 'question-2', text: 'The inspection reports.' }],
    })
  renderRoom()

  await waitFor(() => expect(api).toHaveBeenNthCalledWith(2, `${endpoint}/resume`, expect.objectContaining({ method: 'POST' })))
  expect(screen.queryByText(nextQuestion.text)).not.toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Answer transcript' })).toHaveAttribute('readonly')

  await act(async () => { finishRepair(repaired) })
  expect(await screen.findByText(nextQuestion.text)).toBeVisible()
  expect(screen.queryByText(record.questions[0].text)).not.toBeInTheDocument()
  fireEvent.change(screen.getByRole('textbox', { name: 'Answer transcript' }), { target: { value: 'The inspection reports.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }))
  await waitFor(() => expect(api).toHaveBeenNthCalledWith(3, `${endpoint}/answer`, expect.objectContaining({
    body: expect.objectContaining({ questionId: 'question-2', text: 'The inspection reports.' }),
  })))
  expect(await screen.findByText('How would you document the issue?')).toBeVisible()
})

it('aborts the pending room operation and releases both streams when unmounted', async () => {
  mockAudio()
  const stopCamera = vi.fn()
  const stopMic = vi.fn()
  getUserMedia.mockImplementation(async constraints => ({
    active: true,
    getTracks: () => [{ stop: constraints.video ? stopCamera : stopMic, addEventListener: vi.fn() }],
  }) as unknown as MediaStream)
  let lateResponse!: (value: InterviewDetail) => void
  const record = report({ microphone: true })
  vi.mocked(api)
    .mockResolvedValueOnce(record)
    .mockReturnValueOnce(new Promise<InterviewDetail>(resolve => { lateResponse = resolve }))
  const room = renderRoom()
  fireEvent.click(await screen.findByRole('button', { name: 'Start microphone' }))
  approveTranscription()
  await waitFor(() => expect(Recognition.active).toBeDefined())
  fireEvent.click(screen.getByRole('button', { name: 'Enable camera' }))
  expect(await screen.findByLabelText('Your local camera preview')).toBeVisible()
  fireEvent.change(screen.getByRole('textbox', { name: 'Answer transcript' }), { target: { value: 'An answer saved just before switching accounts.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }))
  await waitFor(() => expect(api).toHaveBeenCalledTimes(2))
  const signal = vi.mocked(api).mock.calls[1][1]?.signal
  expect(signal?.aborted).toBe(false)

  room.unmount()
  expect(signal?.aborted).toBe(true)
  expect(stopCamera).toHaveBeenCalledOnce()
  expect(stopMic).toHaveBeenCalledOnce()
  expect(Recognition.active).toBeUndefined()
  await act(async () => { lateResponse(record) })
  expect(Recognition.active).toBeUndefined()
  expect(api).toHaveBeenCalledTimes(2)
})

it('stops capture and offers the unsent draft when returning to an interview ended in another tab', async () => {
  mockAudio()
  const stopCamera = vi.fn()
  const stopMic = vi.fn()
  getUserMedia.mockImplementation(async constraints => ({
    active: true,
    getTracks: () => [{ stop: constraints.video ? stopCamera : stopMic, addEventListener: vi.fn() }],
  }) as unknown as MediaStream)
  const record = report({ microphone: true })
  vi.mocked(api).mockResolvedValueOnce(record)
    .mockResolvedValueOnce({ ...record, session: { ...record.session, status: 'incomplete' } })
  renderRoom()
  fireEvent.click(await screen.findByRole('button', { name: 'Start microphone' }))
  approveTranscription()
  await waitFor(() => expect(Recognition.active).toBeDefined())
  fireEvent.click(screen.getByRole('button', { name: 'Enable camera' }))
  expect(await screen.findByLabelText('Your local camera preview')).toBeVisible()
  fireEvent.change(screen.getByRole('textbox', { name: 'Answer transcript' }), { target: { value: 'My unsent answer.' } })

  await act(async () => {
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
  })
  expect(await screen.findByRole('heading', { name: 'Interview ended' })).toBeVisible()
  expect(screen.getByRole('textbox', { name: 'Answer draft' })).toHaveValue('My unsent answer.')
  expect(screen.getByRole('button', { name: 'Copy answer draft' })).toBeEnabled()
  expect(Recognition.active).toBeUndefined()
  expect(stopMic).toHaveBeenCalledOnce()
  expect(stopCamera).toHaveBeenCalledOnce()
  expect(api).toHaveBeenCalledTimes(2)
})

it('releases the microphone on terminal recognition failure and only restarts on request', async () => {
  mockAudio()
  vi.mocked(api).mockResolvedValueOnce(report({ microphone: true }))
  renderRoom()
  fireEvent.click(await screen.findByRole('button', { name: 'Start microphone' }))
  approveTranscription()
  await waitFor(() => expect(Recognition.active).toBeDefined())
  act(() => voiceEvent([['A completed answer.', true], ['interim text', false]]))

  act(() => Recognition.active?.onerror?.({ error: 'network' }))
  expect(screen.getByText(/speech recognition could not connect/i)).toBeVisible()
  expect(Recognition.active).toBeUndefined()
  expect(stopTrack).toHaveBeenCalledOnce()
  expect(screen.getByRole('textbox')).toHaveValue('A completed answer.')
  expect(screen.queryByText('interim text')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Submit answer' })).toBeEnabled()
  expect(getUserMedia).toHaveBeenCalledOnce()

  fireEvent.click(screen.getByRole('button', { name: 'Start microphone' }))
  await waitFor(() => expect(sequence).toEqual(['recognize', 'abort', 'recognize']))
  expect(getUserMedia).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('textbox')).toHaveValue('A completed answer.')
})

it('ends recognition if the microphone track disconnects', async () => {
  mockAudio()
  const track = Object.assign(new EventTarget(), { stop: vi.fn() })
  getUserMedia.mockResolvedValueOnce({ active: true, getTracks: () => [track] } as unknown as MediaStream)
  vi.mocked(api).mockResolvedValueOnce(report({ microphone: true }))
  renderRoom()
  fireEvent.click(await screen.findByRole('button', { name: 'Start microphone' }))
  approveTranscription()
  await waitFor(() => expect(Recognition.active).toBeDefined())
  act(() => track.dispatchEvent(new Event('ended')))
  expect(Recognition.active).toBeUndefined()
  expect(screen.getByText(/microphone stopped/i)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Start microphone' })).toBeEnabled()
})

it('unlocks a rejected answer without discarding the draft and allows a correction', async () => {
  const record = report()
  vi.mocked(api)
    .mockResolvedValueOnce(record)
    .mockRejectedValueOnce(new ApiError('Keep your answer to 4 characters or fewer.', 400, 'answer_length'))
    .mockResolvedValueOnce({
      ...record,
      session: { ...record.session, currentQuestionNumber: 2 },
      questions: [...record.questions, { ...record.questions[0], id: 'question-2', number: 2, text: 'Which records would you review?' }],
      answers: [{ id: 'answer-1', questionId: 'question-1', method: 'text', text: 'Done', durationSeconds: 1, wordCount: 1, skipped: false }],
    })
  renderRoom()
  await screen.findByText(record.questions[0].text)
  const answer = screen.getByRole('textbox')
  fireEvent.change(answer, { target: { value: 'Too long.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Keep your answer to 4 characters or fewer.')
  expect(answer).toHaveValue('Too long.')
  expect(answer).not.toHaveAttribute('readonly')
  expect(screen.getByRole('button', { name: 'Skip question' })).toBeEnabled()
  fireEvent.change(answer, { target: { value: 'Done' } })
  fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }))
  expect(await screen.findByText('Which records would you review?')).toBeVisible()
  expect(api).toHaveBeenLastCalledWith(`${endpoint}/answer`, expect.objectContaining({ body: expect.objectContaining({ text: 'Done' }) }))
})

it('refreshes stale progress without submitting the old draft against the new question', async () => {
  const record = report()
  vi.mocked(api)
    .mockResolvedValueOnce(record)
    .mockRejectedValueOnce(new ApiError('This question already has a saved answer.', 409, 'already_answered'))
    .mockResolvedValueOnce({
      ...record,
      session: { ...record.session, currentQuestionNumber: 2 },
      questions: [...record.questions, { ...record.questions[0], id: 'question-2', number: 2, text: 'Which records would you review?' }],
      answers: [{ id: 'answer-1', questionId: 'question-1', method: 'text', text: 'Answer from the other tab.', durationSeconds: 1, wordCount: 5, skipped: false }],
    })
  renderRoom()
  await screen.findByText(record.questions[0].text)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Unsaved text from this tab.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }))
  expect(await screen.findByText('Which records would you review?')).toBeVisible()
  expect(screen.getByRole('textbox')).toHaveValue('')
  expect(screen.getByRole('textbox')).not.toHaveAttribute('readonly')
  expect(screen.getByRole('button', { name: 'Submit answer' })).toBeDisabled()
  expect(screen.getByText('Draft from the previous question')).toBeVisible()
  expect(screen.getByText('Unsaved text from this tab.')).toBeInTheDocument()
  expect(api).toHaveBeenCalledTimes(3)
  expect(api).toHaveBeenLastCalledWith(endpoint, expect.not.objectContaining({ method: 'POST' }))
})

it('restores the current question and removes a draft that the server already saved', async () => {
  const record = report()
  const key = answerDraftKey(undefined, id)
  const saved = { questionId: 'question-1', text: 'I would check the site report.', method: 'text' }
  const draft = { questionId: 'question-2', text: 'I would notify the project lead.', method: 'voice' }
  sessionStorage.setItem(key, JSON.stringify([saved, draft]))
  vi.mocked(api).mockResolvedValueOnce({
    ...record,
    session: { ...record.session, currentQuestionNumber: 2 },
    questions: [...record.questions, { ...record.questions[0], id: 'question-2', number: 2 }],
    answers: [{ ...saved, id: 'answer-1', durationSeconds: 2, wordCount: 6, skipped: false }],
  })

  renderRoom()
  const answer = await screen.findByRole('textbox', { name: 'Answer transcript' })
  await waitFor(() => expect(answer).toHaveValue(draft.text))
  expect(screen.queryByText('Draft from the previous question')).toBeNull()
  expect(readAnswerDrafts(key)).toEqual([draft])
})

it('offers to copy an unsent answer when a status refresh finds a closed interview', async () => {
  const record = report()
  const draft = 'I would verify the permit records before proceeding.'
  vi.mocked(api)
    .mockResolvedValueOnce(record)
    .mockRejectedValueOnce(new ApiError('Resume the interview before submitting an answer.', 409, 'interview_inactive'))
    .mockResolvedValueOnce({ ...record, session: { ...record.session, status: 'incomplete' } })
  renderRoom()

  const answer = await screen.findByRole('textbox', { name: 'Answer transcript' })
  await waitFor(() => expect(answer).not.toHaveAttribute('readonly'))
  fireEvent.change(answer, { target: { value: draft } })
  fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }))

  expect(await screen.findByRole('heading', { name: 'Interview ended' })).toBeVisible()
  const preserved = screen.getByRole('textbox', { name: 'Answer draft' }) as HTMLTextAreaElement
  expect(preserved).toHaveValue(draft)
  expect(preserved).toHaveAttribute('readonly')
  fireEvent.click(screen.getByRole('button', { name: 'Copy answer draft' }))
  expect(preserved).toHaveFocus()
  expect(preserved.selectionEnd).toBe(draft.length)
  fireEvent.click(screen.getByRole('link', { name: 'View results' }))
  expect(await screen.findByRole('heading', { name: 'Interview results' })).toBeVisible()
})

it.each(['pause', 'resume'] as const)('preserves the draft when %s returns a closed interview', async action => {
  const record = report()
  const closed = { ...record, session: { ...record.session, status: 'incomplete' } }
  vi.mocked(api).mockResolvedValueOnce(record)
  if (action === 'resume') vi.mocked(api).mockResolvedValueOnce({ ...record, session: { ...record.session, status: 'paused' } })
  vi.mocked(api).mockResolvedValueOnce(closed)
  renderRoom()
  const answer = await screen.findByRole('textbox', { name: 'Answer transcript' })
  await waitFor(() => expect(answer).not.toHaveAttribute('readonly'))
  fireEvent.change(answer, { target: { value: 'A draft from before the pause.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Pause interview' }))
  if (action === 'resume') fireEvent.click(await screen.findByRole('button', { name: /^Resume interview$/i }))

  expect(await screen.findByRole('heading', { name: 'Interview ended' })).toBeVisible()
  expect(screen.getByRole('textbox', { name: 'Answer draft' })).toHaveValue('A draft from before the pause.')
  expect(screen.queryByRole('button', { name: 'Submit answer' })).toBeNull()
  expect(api).toHaveBeenLastCalledWith(`${endpoint}/${action}`, expect.objectContaining({ method: 'POST' }))
})

it('opens results directly when an answer retry returns its saved answer in a closed interview', async () => {
  const record = report()
  const text = 'I would confirm the latest plans.'
  vi.mocked(api).mockResolvedValueOnce(record).mockResolvedValueOnce({
    ...record, session: { ...record.session, status: 'incomplete' },
    answers: [{ id: 'answer-1', questionId: 'question-1', method: 'text', text, durationSeconds: 1, wordCount: 6, skipped: false }],
  })
  renderRoom()
  const answer = await screen.findByRole('textbox', { name: 'Answer transcript' })
  await waitFor(() => expect(answer).not.toHaveAttribute('readonly'))
  fireEvent.change(answer, { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }))
  expect(await screen.findByRole('heading', { name: 'Interview results' })).toBeVisible()
  expect(api).toHaveBeenCalledTimes(2)
})

it('only rechecks the report when another tab has deleted the interview', async () => {
  const record = report()
  const missing = new ApiError('This interview could not be found.', 404, 'interview_not_found')
  vi.mocked(api)
    .mockResolvedValueOnce(record)
    .mockRejectedValueOnce(missing)
    .mockRejectedValueOnce(missing)
    .mockRejectedValueOnce(missing)
  renderRoom()
  await screen.findByText(record.questions[0].text)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'A draft I can still copy.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('This interview could not be found.')
  expect(screen.getByRole('textbox')).toHaveValue('A draft I can still copy.')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(api).toHaveBeenCalledTimes(4))
  expect(api).toHaveBeenLastCalledWith(endpoint, expect.not.objectContaining({ method: 'POST' }))
  expect(vi.mocked(api).mock.calls.filter(([url]) => url.endsWith('/answer'))).toHaveLength(1)
})

it.each([
  ['measured voice', true, false, 10],
  ['missing speech boundary', false, false, undefined],
  ['edited transcript', true, true, undefined],
] as const)('reports speech duration independently of preparation time for %s', async (_case, hasEnd, edited, measured) => {
  mockAudio()
  vi.useFakeTimers()
  const record = report({ microphone: true })
  vi.mocked(api).mockResolvedValueOnce(record).mockResolvedValueOnce({
    ...record,
    session: { ...record.session, currentQuestionNumber: 2 },
    questions: [...record.questions, { ...record.questions[0], id: 'question-2', number: 2 }],
    answers: [{ id: 'answer-1', questionId: 'question-1', method: edited ? 'mixed' : 'voice', text: 'A complete spoken answer.', durationSeconds: 70, wordCount: 4, skipped: false }],
  })
  await act(async () => { renderRoom() })
  await act(async () => { await vi.advanceTimersByTimeAsync(50_000) })
  fireEvent.click(screen.getByRole('button', { name: 'Start microphone' }))
  await act(async () => { approveTranscription() })
  act(() => Recognition.active?.onspeechstart?.())
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
  if (hasEnd) act(() => Recognition.active?.onspeechend?.())
  act(() => voiceEvent([['A complete spoken answer.', true]]))
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
  if (edited) fireEvent.change(screen.getByRole('textbox'), { target: { value: 'A corrected spoken answer.' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Submit answer' })) })

  const body = vi.mocked(api).mock.calls[1][1]?.body
  expect(body).toMatchObject({ durationSeconds: 70, method: edited ? 'mixed' : 'voice' })
  if (measured === undefined) expect(body).not.toHaveProperty('speechDurationSeconds')
  else expect(body).toHaveProperty('speechDurationSeconds', measured)
})
