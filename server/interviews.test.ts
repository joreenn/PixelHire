import { beforeEach, describe, expect, it, vi } from 'vitest'
import { interviewConfigSchema, type InterviewDetail } from '../shared/contracts.ts'
import { config } from './config.ts'
import { DemoRepository } from './demo.ts'
import { Interviews } from './interviews.ts'
import { practiceIdleLimitSeconds } from './practiceTime.ts'
import { basicEvaluation } from './scoring.ts'

const input = interviewConfigSchema.parse({ customCareer: 'Conservation', customPosition: 'Collections assistant' })
const repository = new DemoRepository()
const service = new Interviews(repository, { ...config(), gemini: null }, 'report-test')

async function answer(started: InterviewDetail, method: 'voice' | 'mixed' | 'text', speechDurationSeconds?: number) {
  const question = started.questions[started.session.currentQuestionNumber - 1]
  return service.answer(started.session.id, {
    questionId: question.id, text: 'I would check the collection record and ask my teammate to confirm.',
    durationSeconds: 60, method, speechDurationSeconds,
  })
}

beforeEach(async () => {
  await repository.deleteAccount()
  vi.restoreAllMocks()
})

it('preserves active time across answers and caps an inactive interval before resuming', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const startedAt = Date.parse('2026-12-18T02:00:00Z')
    vi.setSystemTime(startedAt)
    const started = await service.start(input, crypto.randomUUID())
    const id = started.session.id

    vi.setSystemTime(startedAt + 45_000)
    expect((await answer(started, 'text')).session.durationSeconds).toBe(45)

    const resumedAt = Date.now() + 12 * 3_600_000
    vi.setSystemTime(resumedAt)
    const cappedDuration = 45 + practiceIdleLimitSeconds
    expect((await service.detail(id)).session).toMatchObject({ status: 'paused', durationSeconds: cappedDuration })
    expect((await repository.session(id))?.session.durationSeconds).toBe(45)
    expect(await service.resume(id)).toMatchObject({
      session: { status: 'in-progress', durationSeconds: cappedDuration },
      activeSecondsRemaining: practiceIdleLimitSeconds,
    })

    // A duplicate submission acknowledges the stored answer without restarting the clock.
    vi.setSystemTime(resumedAt + 20_000)
    expect((await answer(started, 'text')).session.durationSeconds).toBe(cappedDuration + 20)
    expect((await repository.session(id))?.session.durationSeconds).toBe(cappedDuration)
    vi.setSystemTime(resumedAt + 35_000)
    expect((await service.pause(id)).session.durationSeconds).toBe(cappedDuration + 35)
    vi.setSystemTime(Date.now() + 12 * 3_600_000)
    expect((await service.complete(id, true, false)).session.durationSeconds).toBe(cappedDuration + 35)
  } finally {
    vi.useRealTimers()
  }
})

describe('Saved interview reports', () => {
  it('commits the basic report and terminal transition in the same repository call', async () => {
    const started = await service.start(input, crypto.randomUUID())
    await answer(started, 'text')
    const saveEvaluation = vi.spyOn(repository, 'saveEvaluation').mockRejectedValue(new Error('Separate report write failed'))
    const update = vi.spyOn(repository, 'update')
    const result = await service.complete(started.session.id, true, false)
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: 'incomplete' }), null, expect.anything(),
      expect.objectContaining({ source: 'basic', statistics: expect.objectContaining({ answered: 1 }) }))
    expect(saveEvaluation).not.toHaveBeenCalled()
    expect((await repository.session(started.session.id))?.evaluation).toEqual(result.evaluation)
  })

  it('leaves an active interview retryable if the atomic completion fails', async () => {
    const started = await service.start(input, crypto.randomUUID())
    const ready = await answer(started, 'text')
    vi.spyOn(repository, 'update').mockRejectedValueOnce(new Error('Completion write failed'))
    await expect(service.complete(started.session.id, true, false)).rejects.toThrow('Completion write failed')
    const stored = await service.detail(started.session.id)
    expect(stored.session.status).toBe('in-progress')
    expect(stored.answers).toEqual(ready.answers)
    expect(stored.evaluation).toBeNull()
    expect((await service.complete(started.session.id, true, false)).evaluation?.statistics.answered).toBe(1)
  })

  it('reconstructs missing reports for older finished basic sessions', async () => {
    const session = await service.start(input, crypto.randomUUID())
    const answered = await answer(session, 'text')
    const id = session.session.id
    await repository.update({ ...answered.session, status: 'incomplete', completedAt: new Date().toISOString() }, null)
    expect((await repository.session(id))?.evaluation).toBeNull()
    const report = await service.detail(id)
    expect(report.evaluation).toMatchObject({ source: 'basic', overallScore: null, statistics: { answered: 1, skipped: 0, total: 5 } })
  })

  it('ignores stored speech estimates based on response waiting time while preserving the report score', async () => {
    const started = await service.start(input, crypto.randomUUID())
    const answered = await answer(started, 'voice')
    await repository.update({ ...answered.session, status: 'completed', completedAt: new Date().toISOString() }, null)
    const saved = basicEvaluation(answered, 'unavailable', 'A saved report')
    await repository.saveEvaluation(started.session.id, { ...saved, status: 'completed', source: 'gemini', overallScore: 85,
      statistics: { ...saved.statistics, estimatedWpm: 65 } })
    const view = await service.detail(started.session.id)
    expect(view.evaluation).toMatchObject({ source: 'gemini', overallScore: 85, summary: saved.summary, statistics: { estimatedWpm: null } })
  })

  it('persists independently measured speech time only for an unedited voice answer', async () => {
    const started = await service.start(input, crypto.randomUUID())
    const voice = await answer(started, 'voice', 17.5)
    const mixed = await answer(voice, 'mixed', 20)
    const typed = await answer(mixed, 'text', 24)
    const inconsistent = await answer(typed, 'voice', 61)
    const response = await service.complete(inconsistent.session.id, true, false)
    expect(response.answers[0]).toMatchObject({ speechDurationSeconds: 17.5, durationSeconds: 60 })
    expect(response.answers[1]).not.toHaveProperty('speechDurationSeconds')
    expect(response.answers[2]).not.toHaveProperty('speechDurationSeconds')
    expect(response.answers[3]).not.toHaveProperty('speechDurationSeconds')
  })
})
