// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { interviewConfigSchema, type InterviewDetail } from '../../shared/contracts'
import { api } from '../lib/api'
import Results from './Results'

const session = vi.hoisted(() => ({ aiAvailable: true }))
vi.mock('../lib/api', () => ({ api: vi.fn() }))
vi.mock('../lib/session', () => ({ useSession: () => session }))
vi.mock('./Practice', () => ({
  useTimezone: () => 'Asia/Manila',
  Confirm: () => null,
}))

const report: InterviewDetail = {
  session: {
    id: 'practice-interview',
    careerField: 'Construction',
    jobPosition: 'Civil Engineer',
    competencies: ['Construction records'],
    config: interviewConfigSchema.parse({ customCareer: 'Construction', customPosition: 'Civil Engineer', mode: 'ai', consent: true }),
    plannedCategories: ['general', 'technical', 'behavioral', 'technical', 'situational'],
    currentQuestionNumber: 1,
    status: 'incomplete',
    startedAt: '2026-11-27T06:00:00Z',
    completedAt: '2026-11-27T06:05:00Z',
    durationSeconds: 300,
  },
  questions: [{
    id: 'question-1', number: 1, text: 'Which site records would you review first?', category: 'technical',
    competency: 'Construction records', difficulty: 'intermediate', acknowledgment: null, isFollowUp: false, source: 'bank',
  }],
  answers: [{
    id: 'answer-1', questionId: 'question-1', text: 'I would check the inspection reports and daily activity logs.',
    method: 'text', durationSeconds: 20, wordCount: 10, skipped: false,
  }],
  evaluation: {
    status: 'unavailable', source: 'basic', overallScore: null,
    categoryScores: { relevance: null, knowledge: null, communication: null, structure: null, completeness: null },
    summary: 'AI feedback could not be generated just now. Your answers are saved and you can retry.',
    professionalCompetencies: [], strengths: [], improvementAreas: [], recommendedStudyTopics: [], practicePlan: [],
    questionFeedback: [], statistics: { answered: 1, skipped: 0, total: 5, words: 10, answerSeconds: 20, estimatedWpm: null },
    coverage: [], scoringVersion: 'practice-v1',
  },
}
const endpoint = '/interviews/practice-interview'

function SetupDestination() {
  const { state } = useLocation()
  return <p>{state === null ? 'Setup link opened' : 'Setup link included navigation state'}</p>
}

function showReport() {
  return render(<MemoryRouter initialEntries={['/interview/practice-interview/results']}>
    <Routes>
      <Route path="/interview/:sessionId/results" element={<Results/>}/>
      <Route path="/interview/setup" element={<SetupDestination/>}/>
    </Routes>
  </MemoryRouter>)
}

beforeEach(() => {
  vi.resetAllMocks()
  session.aiAvailable = true
})
afterEach(cleanup)

it('keeps saved answers visible and links to an interview reference when AI is disabled', async () => {
  vi.mocked(api).mockResolvedValueOnce({ ...report, evaluationAvailability: { status: 'disabled' } })
  showReport()

  expect(await screen.findByRole('heading', { name: 'Practice summary' })).toBeVisible()
  expect(screen.getByText(/uses question-bank practice/i)).toBeVisible()
  expect(screen.queryByText(/you can retry/i)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Retry Evaluation' })).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Answer statistics' })).toBeVisible()
  fireEvent.click(screen.getByText(report.questions[0].text))
  expect(screen.getByText(report.answers[0].text)).toBeVisible()
  const practiceAgain = screen.getByRole('link', { name: 'Practice Again' })
  expect(practiceAgain).toHaveAttribute('href', '/interview/setup?from=practice-interview')
  fireEvent.click(practiceAgain)
  expect(await screen.findByText('Setup link opened')).toBeVisible()
  expect(api).toHaveBeenCalledTimes(1)
})

it('shows the daily reset in the profile time zone and lets users check without spending a request', async () => {
  vi.mocked(api)
    .mockResolvedValueOnce({ ...report, evaluationAvailability: { status: 'daily-limit', resetsAt: '2026-12-04T00:00:00.000Z' } })
    .mockResolvedValueOnce({ ...report, evaluationAvailability: { status: 'available' } })
  showReport()

  expect(await screen.findByText(/daily AI request limit/i)).toHaveTextContent(/8:00/)
  expect(screen.queryByRole('button', { name: 'Retry Evaluation' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Check Evaluation Availability' }))
  expect(await screen.findByRole('button', { name: 'Retry Evaluation' })).toBeEnabled()
  expect(api).toHaveBeenCalledTimes(2)
  expect(api).toHaveBeenLastCalledWith(endpoint, expect.objectContaining({ signal: expect.any(AbortSignal) }))
})

it('keeps the transcript usable if checking availability fails', async () => {
  vi.mocked(api)
    .mockResolvedValueOnce({ ...report, evaluationAvailability: { status: 'daily-limit', resetsAt: '2026-12-04T00:00:00.000Z' } })
    .mockRejectedValueOnce(new Error('The connection was interrupted.'))
  showReport()

  fireEvent.click(await screen.findByRole('button', { name: 'Check Evaluation Availability' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('The connection was interrupted.')
  fireEvent.click(screen.getByText(report.questions[0].text))
  expect(screen.getByText(report.answers[0].text)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Check Evaluation Availability' })).toBeEnabled()
})

it.each([
  ['session-limit', /lifetime evaluation request limit/i],
  ['insufficient-evidence', /too little detail/i],
] as const)('does not offer an AI request for %s', async (status, message) => {
  vi.mocked(api).mockResolvedValueOnce({ ...report, evaluationAvailability: { status } })
  showReport()

  expect(await screen.findByText(message)).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Retry Evaluation' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Check Evaluation Availability' })).not.toBeInTheDocument()
})

it('allows an explicit retry after a temporary provider failure and reloads the latest availability', async () => {
  vi.mocked(api)
    .mockResolvedValueOnce({ ...report, evaluationAvailability: { status: 'provider-retry' } })
    .mockResolvedValueOnce({ ...report, evaluationAvailability: { status: 'session-limit' } })
  showReport()

  expect(await screen.findByText(/AI feedback is temporarily unavailable/i)).toBeVisible()
  expect(api).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Retry Evaluation' }))
  expect(await screen.findByText(/lifetime evaluation request limit/i)).toBeVisible()
  expect(api).toHaveBeenLastCalledWith(`${endpoint}/evaluate`, expect.objectContaining({ method: 'POST' }))
  expect(screen.queryByRole('button', { name: 'Retry Evaluation' })).not.toBeInTheDocument()
})

it('preserves a completed evaluation when AI is now disabled', async () => {
  session.aiAvailable = false
  const evaluation = {
    ...report.evaluation!, status: 'completed', source: 'gemini',
    overallScore: 90, categoryScores: { ...report.evaluation!.categoryScores, knowledge: 90 },
    summary: 'You identified two appropriate sources of inspection records.', coverage: ['knowledge'],
    questionFeedback: [{
      questionId: 'question-1', score: 90, effective: 'Named appropriate source documents.', missing: '', improvement: '', example: '',
    }],
  } satisfies NonNullable<InterviewDetail['evaluation']>
  vi.mocked(api).mockResolvedValueOnce({ ...report, evaluation })
  showReport()

  expect(await screen.findByRole('heading', { name: 'Excellent' })).toBeVisible()
  expect(screen.getByText(evaluation.summary)).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Retry Evaluation' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByText(report.questions[0].text))
  expect(screen.getByText('Named appropriate source documents.')).toBeVisible()
  expect(screen.getByText(report.answers[0].text)).toBeVisible()
  const suggested = screen.getByRole('link', { name: 'Set Up This Practice' })
  expect(suggested).toHaveAttribute('href', '/interview/setup?from=practice-interview&suggested=1')
  fireEvent.click(suggested)
  await waitFor(() => expect(screen.getByText('Setup link opened')).toBeVisible())
})
