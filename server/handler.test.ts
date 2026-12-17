import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultProfile, defaultSettings } from '../shared/account.ts'
import { careerFields, jobPositions } from '../shared/catalog.ts'
import type { Analytics, HistoryPage, InterviewDetail } from '../shared/contracts.ts'
import { DemoRepository } from './demo.ts'
import { fetchHandler, handler } from './handler.ts'
import { ApiError } from './http.ts'
import type { InterviewRepository } from './persistence.ts'
import { practiceIdleLimitSeconds } from './practiceTime.ts'
import { basicEvaluation } from './scoring.ts'

const firebase = vi.hoisted(() => ({ services: vi.fn(), repository: vi.fn(), gemini: null as { key: string; model: string } | null }))
vi.mock('./config.ts', async (load) => {
  const actual = await load<typeof import('./config.ts')>()
  return { ...actual, config: () => ({ ...actual.config(), gemini: firebase.gemini }), firebaseServices: firebase.services }
})
vi.mock('./firestoreRepository.ts', () => ({
  FirestoreRepository: class {
    constructor(db: unknown, uid: string) { return firebase.repository(db, uid) }
  },
}))

const field = careerFields.find(({ name }) => name === 'Healthcare and Medical Sciences')!
const position = jobPositions.find(({ name }) => name === 'Medical Technologist')!

function authenticated(repo: Partial<InterviewRepository>, claims: Record<string, unknown> = {}) {
  vi.stubEnv('PIXELHIRE_DEMO', '')
  const userId = randomUUID()
  const token = 'firebase-test-token-' + randomUUID()
  const auth = { verifyIdToken: vi.fn().mockResolvedValue({
    uid: userId, email_verified: true, email: 'test@example.test', name: 'Firebase Test', auth_time: Math.floor(Date.now() / 1000), ...claims,
  }), deleteUser: vi.fn().mockResolvedValue(undefined) }
  const db = {}
  firebase.services.mockReturnValue({ auth, db })
  firebase.repository.mockReturnValue({ rateLimit: vi.fn().mockResolvedValue(true), assertActive: vi.fn().mockResolvedValue(undefined), ...repo })
  const headers = { Authorization: 'Bearer ' + token }
  return { userId, token, auth, db, headers }
}

function api(path: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}) {
  return fetchHandler(new Request(`http://127.0.0.1/api/${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  }))
}

async function start(config = {}, key = randomUUID()) {
  const response = await api('interviews/start', 'POST', { careerFieldId: field.id, jobPositionId: position.id, ...config }, { 'Idempotency-Key': key })
  expect(response.status).toBe(201)
  return await response.json() as InterviewDetail
}

async function nodeRequest(path: string, body?: unknown) {
  const source = body === undefined ? '' : JSON.stringify(body)
  const input = Object.assign(Readable.from(source ? [Buffer.from(source)] : []), {
    method: 'POST', url: `/api/${path}`, headers: {
      host: '127.0.0.1', 'content-length': String(Buffer.byteLength(source)), ...(source ? { 'content-type': 'application/json' } : {}),
    },
  })
  let output = ''
  const response = { statusCode: 0, setHeader() {}, end(buffer: Buffer) { output = buffer.toString('utf-8') } }
  await handler(input as unknown as IncomingMessage, response as unknown as ServerResponse)
  return { status: response.statusCode, body: JSON.parse(output) }
}

beforeEach(async () => {
  vi.resetAllMocks()
  firebase.gemini = null
  vi.stubEnv('PIXELHIRE_DEMO', 'true')
  vi.stubEnv('VERCEL', '')
  vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', '')
  vi.stubEnv('FIRESTORE_EMULATOR_HOST', '')
  vi.stubEnv('APP_URL', '')
  vi.stubEnv('MAX_DAILY_INTERVIEWS_PER_USER', '3')
  await api('account', 'DELETE', { confirmation: 'DELETE' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('PixelHire HTTP API', () => {
  it('serves health through both direct and rewritten paths and rejects nonlocal demo requests', async () => {
    expect(await (await api('health')).json()).toEqual({ demo: true, aiAvailable: false })
    expect(await (await api('index?__pixelhire_route=health')).json()).toEqual({ demo: true, aiAvailable: false })
    expect((await fetchHandler(new Request('http://example.org/api/health'))).status).toBe(403)
  })

  it('handles raw Node request streams and a bodyless resume with content length zero', async () => {
    const begun = await nodeRequest('interviews/start', { careerFieldId: field.id, jobPositionId: position.id })
    expect(begun.status).toBe(201)
    const id = begun.body.session.id
    expect((await nodeRequest(`interviews/${id}/pause`)).body.session.status).toBe('paused')
    expect((await nodeRequest(`interviews/${id}/resume`)).body.session.status).toBe('in-progress')
  })

  it('pauses an interview after more than one idle day using the capped server clock', async () => {
    const detail = await start()
    const id = detail.session.id
    const repository = new DemoRepository()
    await repository.update(detail.session, new Date(Date.now() - 86_500_000).toISOString())

    const response = await api(`interviews/${id}/pause`, 'POST', { durationSeconds: 86_501 })
    expect(response.status).toBe(200)
    const paused = await response.json() as InterviewDetail
    expect(paused.session.status).toBe('paused')
    expect(paused.session.durationSeconds).toBe(practiceIdleLimitSeconds)
  })

  it('requires verified auth even when demo was requested in a Vercel environment', async () => {
    vi.stubEnv('VERCEL', '1')
    expect((await (await api('health')).json()).demo).toBe(false)
    expect((await api('interviews')).status).toBe(401)
  })

  it('rate limits reads in memory and keeps mutation limits in the repository', async () => {
    const assertActive = vi.fn().mockResolvedValue(undefined)
    const rateLimit = vi.fn().mockResolvedValue(true)
    const careers = vi.fn().mockResolvedValue([])
    const { headers } = authenticated({ assertActive, rateLimit, careers })
    const now = vi.spyOn(Date, 'now').mockReturnValue(Math.floor(Date.now() / 60_000) * 60_000)
    try {
      const reads = await Promise.all(Array.from({ length: 160 }, () => api('careers', 'GET', undefined, headers)))
      expect(reads.every(({ status }) => status === 200)).toBe(true)
      expect((await api('careers', 'GET', undefined, headers)).status).toBe(429)
      expect(careers).toHaveBeenCalledTimes(160)
      expect(assertActive).toHaveBeenCalledTimes(160)
      expect(rateLimit).not.toHaveBeenCalled()
      expect((await api('interviews/start', 'POST', {}, headers)).status).toBe(400)
      expect(rateLimit).toHaveBeenCalledWith('write', 70, 60)
      now.mockReturnValue(Date.now() + 60_000)
      assertActive.mockRejectedValueOnce(new ApiError(410, 'account_deleted', 'This PixelHire account is being deleted.'))
      expect((await api('careers', 'GET', undefined, headers)).status).toBe(410)
      expect((await api('careers', 'GET', undefined, headers)).status).toBe(200)
    } finally {
      now.mockRestore()
    }
  })

  it('pages equal-timestamp histories with stable cursors and validates their direction', async () => {
    const now = vi.spyOn(Date.prototype, 'toISOString').mockReturnValue('2026-12-04T10:15:00.000Z')
    try {
      const first = await start()
      const second = await start()
      const newest = [first, second].map(({ session }) => session.id).sort().reverse()
      const page = await (await api('interviews?pageSize=1')).json() as HistoryPage
      expect(page).toMatchObject({ total: 2, page: 1, pageSize: 1, nextCursor: expect.any(String) })
      expect(page.items.map(({ session }) => session.id)).toEqual(newest.slice(0, 1))
      const next = await (await api('interviews?pageSize=1&page=2&cursor=' + page.nextCursor)).json() as HistoryPage
      expect(next.items.map(({ session }) => session.id)).toEqual(newest.slice(1))
      expect(next.nextCursor).toBeUndefined()
      const legacy = await (await api('interviews?pageSize=1&page=2')).json() as HistoryPage
      expect(legacy.items.map(({ session }) => session.id)).toEqual(newest.slice(1))
      expect((await api('interviews?sort=oldest&cursor=' + page.nextCursor)).status).toBe(400)
      expect((await api('interviews?cursor=bad-cursor')).status).toBe(400)
      expect((await api('interviews?career=Healthcare&cursor=' + page.nextCursor)).status).toBe(400)
    } finally {
      now.mockRestore()
    }
  })

  it('uses the verified UID for both reads and deletion, with revocation checks enabled', async () => {
    const sessionId = randomUUID()
    const repo = { session: vi.fn().mockResolvedValue(null), owns: vi.fn().mockResolvedValue(false), remove: vi.fn() }
    const { auth, db, headers, token, userId } = authenticated(repo)
    expect((await api(`interviews/${sessionId}?uid=forged-owner`, 'GET', undefined, headers)).status).toBe(404)
    expect((await api(`interviews/${sessionId}`, 'DELETE', undefined, headers)).status).toBe(404)
    expect(auth.verifyIdToken.mock.calls).toEqual([[token, true], [token, true]])
    expect(firebase.repository.mock.calls).toEqual([[db, userId], [db, userId]])
    expect(repo.session).toHaveBeenCalledWith(sessionId)
    expect(repo.owns).toHaveBeenCalledWith(sessionId)
    expect(repo.remove).not.toHaveBeenCalled()
  })

  it.each(['auth/id-token-revoked', 'auth/id-token-expired', 'auth/argument-error', 'auth/user-disabled'])('rejects %s without touching account storage', async (code) => {
    const { auth, headers } = authenticated({})
    auth.verifyIdToken.mockRejectedValue(Object.assign(new Error('private upstream details'), { code }))
    const response = await api('account', 'GET', undefined, headers)
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: { code: 'invalid_session', message: 'Your session has expired. Sign in again.' } })
    expect(firebase.repository).not.toHaveBeenCalled()
  })

  it('requires verified email and distinguishes a Firebase outage from an invalid login', async () => {
    const { auth, headers } = authenticated({}, { email_verified: false })
    const unverified = await api('account', 'GET', undefined, headers)
    expect(unverified.status).toBe(403)
    expect(await unverified.json()).toMatchObject({ error: { code: 'unverified_email' } })
    auth.verifyIdToken.mockRejectedValue(Object.assign(new Error('private upstream details'), { code: 'auth/internal-error' }))
    const unavailable = await api('account', 'GET', undefined, headers)
    expect(unavailable.status).toBe(503)
    expect(await unavailable.json()).toMatchObject({ error: { code: 'authentication_unavailable' } })
    expect(firebase.repository).not.toHaveBeenCalled()
  })

  it('reads and updates the current profile and settings without accepting identity fields', async () => {
    const profile = { ...defaultProfile('Updated Name'), preferred_career_field_id: field.id, preferred_job_position_id: position.id }
    const settings = { ...defaultSettings, theme: 'dark' as const }
    const repo = {
      loadAccount: vi.fn().mockResolvedValue({ profile, settings }),
      saveProfile: vi.fn().mockResolvedValue(profile), saveSettings: vi.fn().mockResolvedValue(settings),
      careers: vi.fn().mockResolvedValue([field]), positions: vi.fn().mockResolvedValue([position]),
    }
    const { headers } = authenticated(repo)
    expect(await (await api('account', 'GET', undefined, headers)).json()).toEqual({ profile, settings })
    expect(repo.loadAccount).toHaveBeenCalledWith('Firebase Test')
    expect((await api('account/profile', 'PATCH', { ...profile, uid: 'external-user', email: 'other@example.test' }, headers)).status).toBe(400)
    expect((await api('account/profile', 'PATCH', { ...profile, preferred_job_position_id: randomUUID() }, headers)).status).toBe(400)
    expect(repo.saveProfile).not.toHaveBeenCalled()
    expect((await api('account/profile', 'PATCH', profile, headers)).status).toBe(200)
    expect(repo.saveProfile).toHaveBeenCalledWith(profile)
    expect((await api('account/settings', 'PATCH', { ...settings, uid: 'external-user' }, headers)).status).toBe(400)
    expect((await api('account/settings', 'PATCH', settings, headers)).status).toBe(200)
    expect(repo.saveSettings).toHaveBeenCalledExactlyOnceWith(settings)
  })

  it('requires recent authentication and removes Firestore data before deleting the verified Auth user', async () => {
    const steps: string[] = []
    const deleteAccount = vi.fn(async () => { steps.push('data') })
    const { auth, headers } = authenticated({ deleteAccount }, { auth_time: Math.floor(Date.now() / 1000) - 600 })
    const stale = await api('account', 'DELETE', { confirmation: 'DELETE' }, headers)
    expect(stale.status).toBe(403)
    expect(await stale.json()).toMatchObject({ error: { code: 'account_reauthentication_required' } })
    expect(deleteAccount).not.toHaveBeenCalled()
    expect(auth.deleteUser).not.toHaveBeenCalled()
    const recent = authenticated({ deleteAccount })
    recent.auth.deleteUser.mockImplementation(async () => { steps.push('auth') })
    expect((await api('account', 'DELETE', { confirmation: 'DELETE' }, recent.headers)).status).toBe(200)
    expect(recent.auth.deleteUser).toHaveBeenCalledExactlyOnceWith(recent.userId)
    expect(steps).toEqual(['data', 'auth'])
  })

  it('reports Auth deletion failure and lets the owner retry the same operation', async () => {
    const deleteAccount = vi.fn().mockResolvedValue(undefined)
    const { auth, headers, userId } = authenticated({ deleteAccount })
    auth.deleteUser.mockRejectedValueOnce(Object.assign(new Error('private upstream details'), { code: 'auth/internal-error' }))
    const first = await api('account', 'DELETE', { confirmation: 'DELETE' }, headers)
    expect(first.status).toBe(503)
    expect(await first.json()).toEqual({ error: { code: 'account_delete_failed', message: 'Account deletion could not finish. Try again.' } })
    expect((await api('account', 'DELETE', { confirmation: 'DELETE' }, headers)).status).toBe(200)
    expect(deleteAccount).toHaveBeenCalledTimes(2)
    expect(auth.deleteUser.mock.calls).toEqual([[userId], [userId]])
  })

  it('validates field-position relationships, malformed content, and cross-origin writes', async () => {
    const mismatched = jobPositions.find((item) => item.careerFieldId !== field.id)!
    expect((await api('interviews/start', 'POST', { careerFieldId: field.id, jobPositionId: mismatched.id })).status).toBe(400)
    expect((await api('interviews/start', 'POST', { careerFieldId: field.id, jobPositionId: position.id, mode: 'ai' })).status).toBe(400)
    expect((await api('interviews/start', 'POST', {}, { Origin: 'https://example.org' })).status).toBe(403)
    expect((await api('account', 'DELETE', { confirmation: 'wrong' })).status).toBe(400)
    const malformed = new Request('http://127.0.0.1/api/interviews/start', { method: 'POST', body: '{', headers: { 'Content-Type': 'application/json' } })
    expect((await fetchHandler(malformed)).status).toBe(400)
    const oversized = new Request('http://127.0.0.1/api/interviews/start', {
      method: 'POST', body: JSON.stringify({ description: 'a'.repeat(50 * 1024) }), headers: { 'Content-Type': 'application/json' },
    })
    expect((await fetchHandler(oversized)).status).toBe(413)
  })

  it('creates one session for a repeated start, rejects incompatible replay, and deduplicates concurrent answers', async () => {
    const key = randomUUID()
    const initial = await start({}, key)
    expect((await start({}, key)).session.id).toBe(initial.session.id)
    expect((await api('interviews/start', 'POST', {
      careerFieldId: field.id, jobPositionId: position.id, questionCount: 10,
    }, { 'Idempotency-Key': key })).status).toBe(409)
    const id = initial.session.id
    const path = `interviews/${id}/answer`
    const answer = { questionId: initial.questions[0].id, text: 'I value careful checks and clear documentation.', method: 'text' }
    const results = await Promise.all([api(path, 'POST', answer), api(path, 'POST', answer)])
    expect(results.map((item) => item.status).sort()).toEqual([200, 409])
    const replay = await api(path, 'POST', answer)
    expect(replay.status).toBe(200)
    expect((await replay.json()).answers).toHaveLength(1)
    expect((await api(path, 'POST', { ...answer, text: 'Different answer' })).status).toBe(409)
    expect((await api(`interviews/${id}`, 'DELETE')).status).toBe(200)
    expect((await api('interviews/start', 'POST', {
      careerFieldId: field.id, jobPositionId: position.id,
    }, { 'Idempotency-Key': key })).status).toBe(404)
  })

  it('recovers an answer that has been saved before generation was interrupted', async () => {
    const started = await start()
    const questionId = started.questions[0].id
    await new DemoRepository().saveAnswer(started.session.id, {
      id: randomUUID(), questionId, text: 'Saved once and ready to continue.', method: 'voice', durationSeconds: 25, wordCount: 6, skipped: false,
    })
    const resumed = await (await api(`interviews/${started.session.id}/resume`, 'POST')).json() as InterviewDetail
    expect(resumed.session.currentQuestionNumber).toBe(2)
    expect(resumed.questions.map((question) => question.number)).toEqual([1, 2])
    expect(resumed.answers.map((answer) => answer.questionId)).toEqual([questionId])
  })

  it.each(['resume', 'answer'] as const)('recovers a legacy saved next question with a stale pointer on %s', async (action) => {
    const started = await start()
    const path = `interviews/${started.session.id}`
    const firstId = started.questions[0].id
    const next = await (await api(`${path}/answer`, 'POST', { questionId: firstId, text: 'I documented the result.', method: 'text' })).json() as InterviewDetail
    const secondId = next.questions[1].id
    expect(next.session.currentQuestionNumber).toBe(2)
    // Emulate a record written before question insertion and pointer advancement were atomic.
    await new DemoRepository().update({ ...next.session, currentQuestionNumber: 1 }, next.session.startedAt)
    const stale = await (await api(path)).json() as InterviewDetail
    expect(stale.session.currentQuestionNumber).toBe(1)
    expect(stale.questions[1].id).toBe(secondId)

    const response = await api(`${path}/${action}`, 'POST', action === 'answer'
      ? { questionId: secondId, method: 'text', text: 'I shared the findings during the handoff.' } : {})
    expect(response.status).toBe(200)
    const recovered = await response.json() as InterviewDetail
    expect(recovered.questions[1].id).toBe(secondId)
    expect(recovered.session.currentQuestionNumber).toBe(action === 'answer' ? 3 : 2)
    expect(recovered.answers.map((answer) => answer.questionId)).toEqual(action === 'answer' ? [firstId, secondId] : [firstId])
    expect(await (await api(path)).json()).toMatchObject({ session: { currentQuestionNumber: recovered.session.currentQuestionNumber } })
  })

  it('rejects an AI interview when the durable quota denies the reservation', async () => {
    firebase.gemini = { key: 'test-only', model: 'test-model' }
    const repo = {
      claim: vi.fn().mockResolvedValue({ status: 'claimed', lease: randomUUID() }),
      session: vi.fn().mockResolvedValue(null), reserveInterview: vi.fn().mockResolvedValue(false),
      finish: vi.fn().mockResolvedValue(undefined), create: vi.fn(),
    }
    const { headers } = authenticated(repo)
    const response = await api('interviews/start', 'POST', {
      customCareer: 'Conservation', customPosition: 'Textile Conservator', mode: 'ai', consent: true,
    }, headers)
    expect(response.status).toBe(429)
    expect(await response.json()).toMatchObject({ error: { code: 'daily_interview_limit' } })
    expect(repo.reserveInterview).toHaveBeenCalledWith(expect.any(String), 3, expect.objectContaining({ token: expect.any(String) }))
    expect(repo.create).not.toHaveBeenCalled()
  })

  it('runs a complete bank session through pause, resume, submit, skip, statistics, history, and deletion', async () => {
    let detail = await start({ interviewType: 'technical' })
    const id = detail.session.id
    const mutate = async (action: string, body = {}) => {
      const response = await api(`interviews/${id}/${action}`, 'POST', body)
      expect(response.status).toBe(200)
      return await response.json() as InterviewDetail
    }
    expect((await mutate('pause')).session.status).toBe('paused')
    expect((await mutate('resume')).questions[0].id).toBe(detail.questions[0].id)
    expect((await api(`interviews/${id}/complete`, 'POST', {})).status).toBe(409)
    for (let index = 0; index < 5; index += 1) {
      const questionId = detail.questions[index].id
      detail = index === 1 ? await mutate('skip', { questionId }) : await mutate('answer', {
        questionId, text: 'I would verify the records and ask a supervisor before continuing.', method: 'text', durationSeconds: 20,
      })
    }
    expect(new Set(detail.questions.map((question) => question.text)).size).toBe(5)
    detail = await mutate('complete')
    expect(detail.session.status).toBe('completed-without-evaluation')
    expect(detail.evaluation?.overallScore).toBeNull()
    expect(detail.evaluation?.statistics).toMatchObject({ answered: 4, skipped: 1, total: 5, estimatedWpm: null })
    const history = await (await api(`interviews?career=${encodeURIComponent(field.name)}&pageSize=1`)).json() as HistoryPage
    expect(history).toMatchObject({ total: 1, page: 1, pageSize: 1 })
    expect(history.items[0].session.id).toBe(id)
    const analytics = await (await api('analytics?timezone=Asia%2FManila')).json() as Analytics
    expect(analytics).toMatchObject({ total: 1, completed: 1, averageScore: null, highestScore: null, streak: 1 })
    expect((await api(`interviews/${id}`, 'DELETE')).status).toBe(200)
    expect((await api(`interviews/${id}`)).status).toBe(404)
  })

  it('labels custom and unavailable AI fallback and preserves unanswered questions when ending early', async () => {
    const response = await api('interviews/start', 'POST', {
      customCareer: 'Conservation', customPosition: 'Textile Conservator', mode: 'ai', consent: true,
    })
    expect(response.status).toBe(201)
    const started = await response.json() as InterviewDetail
    expect(started.session.config).toMatchObject({ mode: 'basic', consent: false })
    expect(started.notice).toContain('general practice questions')
    const ended = await (await api(`interviews/${started.session.id}/complete`, 'POST', { early: true })).json() as InterviewDetail
    expect(ended.session.status).toBe('incomplete')
    expect(ended.answers).toEqual([])
    expect(ended.questions).toHaveLength(1)
    expect(ended.evaluation?.statistics).toMatchObject({ answered: 0, skipped: 0, total: 5 })
    expect(ended.evaluation?.overallScore).toBeNull()
    expect(ended.evaluationAvailability).toBeUndefined()
  })

  it('returns disabled for unfinished historical AI evaluations and preserves existing scored reports', async () => {
    const repository = new DemoRepository()
    const started = await start()
    const session = {
      ...started.session, status: 'completed-without-evaluation' as const, completedAt: new Date().toISOString(),
      config: { ...started.session.config, mode: 'ai' as const, consent: true },
    }
    await repository.update(session, null)
    const path = `interviews/${session.id}`
    expect(await (await api(path)).json()).toMatchObject({ evaluation: null, evaluationAvailability: { status: 'disabled' } })
    const retry = await api(`${path}/evaluate`, 'POST', {})
    expect(retry.status).toBe(200)
    expect(await retry.json()).toMatchObject({ evaluation: null, evaluationAvailability: { status: 'disabled' } })

    const historical = { ...basicEvaluation(started, 'unavailable', ''), source: 'gemini' as const, status: 'completed' as const, overallScore: 82 }
    await repository.saveEvaluation(session.id, historical)
    const report = await (await api(path)).json() as InterviewDetail
    expect(report.evaluation).toEqual(historical)
    expect(report.evaluationAvailability).toBeUndefined()
  })

  it('filters history and analytics by partial names or UUIDs and counts stored improvement areas', async () => {
    const repo = new DemoRepository()
    const first = await start({ specialization: 'Clinical Laboratory' })
    const second = await start({ specialization: 'Clinical Laboratory' })
    const unavailable = await start({ specialization: 'Clinical Laboratory' })
    await repo.saveEvaluation(first.session.id, {
      ...basicEvaluation(first, 'unavailable', ''), source: 'gemini', status: 'completed',
      improvementAreas: ['Use stronger examples', 'Clarify the ordering', 'Use stronger examples'],
    })
    await repo.saveEvaluation(second.session.id, {
      ...basicEvaluation(second, 'unavailable', ''), source: 'gemini', status: 'completed',
      improvementAreas: ['use  stronger examples', 'Build a practice outline'],
    })
    await repo.saveEvaluation(unavailable.session.id, {
      ...basicEvaluation(unavailable, 'unavailable', ''), improvementAreas: ['Ignore this unavailable evaluation'],
    })
    const partial = 'career=healthCARE&position=technOlog&specialization=laborat'
    const history = await (await api(`interviews?${partial}`)).json() as HistoryPage
    expect(history.total).toBe(3)
    const stored = await (await api(`analytics?${partial}`)).json() as Analytics
    expect(stored.improvementAreas?.map((area) => area.toLowerCase())).toEqual(['use stronger examples', 'build a practice outline', 'clarify the ordering'])
    const idFilter = new URLSearchParams({ career: field.id.toUpperCase(), position: position.id.toUpperCase() })
    const exact = await (await api(`interviews?${idFilter}`)).json() as HistoryPage
    expect(exact.total).toBe(3)
    expect((await (await api('interviews?position=not-a-match')).json() as HistoryPage).total).toBe(0)
  })
})
