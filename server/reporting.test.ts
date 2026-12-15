import { describe, expect, it, vi } from 'vitest'
import { interviewConfigSchema, type InterviewSession } from '../shared/contracts.ts'
import { DemoRepository } from './demo.ts'
import { reportReadPeriod } from './firestoreRepository.ts'
import { encodeHistoryCursor, type HistoryEntry, type InterviewRepository } from './persistence.ts'
import { analytics, history } from './reporting.ts'

const start = '2026-11-27T16:30:00.000Z' // November 28 in Manila
const finish = '2026-11-28T16:30:00.000Z' // November 29 in Manila
const id = '54eb355b-0346-4f84-a2ce-8b7b7dcce6f3'
const config = interviewConfigSchema.parse({ customCareer: 'Conservation', customPosition: 'Collections assistant' })

function entry(completedAt: string | null): HistoryEntry {
  const session: InterviewSession = {
    id, careerField: 'Conservation', jobPosition: 'Collections assistant', competencies: [], config,
    plannedCategories: ['general', 'technical', 'behavioral', 'technical', 'situational'],
    currentQuestionNumber: 1, durationSeconds: 50, startedAt: start, completedAt,
    status: completedAt ? 'completed' : 'in-progress',
  }
  return { item: { session, score: completedAt ? 86 : null }, evaluation: completedAt ? {
    status: 'completed', overallScore: 86, categoryScores: { relevance: 86, knowledge: null, communication: null, structure: null, completeness: null },
    professionalCompetencies: [{ name: 'Collection records', score: 80, feedback: 'Cited relevant records', questionIds: ['sample'] }],
    recommendedStudyTopics: [], improvementAreas: [],
  } : null }
}

function dates(date: string) {
  return new URLSearchParams({ from: date, to: date, timezone: 'Asia/Manila' })
}

it.each([
  ['2026-03-08T07:59:59Z', '2026-03-07', '2026-03-08T08:00:00Z'],
  ['2026-03-08T08:00:00Z', '2026-03-08', '2026-03-09T07:00:00Z'],
  ['2026-11-01T06:59:59Z', '2026-10-31', '2026-11-01T07:00:00Z'],
  ['2026-11-01T07:00:00Z', '2026-11-01', '2026-11-02T08:00:00Z'],
])('resets report budgets at Pacific midnight from %s', (now, day, reset) => {
  expect(reportReadPeriod(Date.parse(now))).toEqual({ day, resetsAt: Date.parse(reset) })
})

describe('Interview date filters and history pagination', () => {
  it('uses completion day for analytics and start day for interview history across local midnight', async () => {
    const repo: InterviewRepository = new DemoRepository()
    vi.spyOn(repo, 'readHistory').mockResolvedValue({ entries: [entry(finish)], truncated: false })
    const startDay = dates('2026-11-28')
    const finishDay = dates('2026-11-29')
    const period = await analytics(repo, finishDay, 'UTC')
    expect(period).toMatchObject({ total: 1, completed: 1, trend: [{ date: '2026-11-29', score: 86 }],
      activity: [{ date: '2026-11-29', count: 1 }], competencies: [{ date: '2026-11-29', score: 80 }] })
    expect(await analytics(repo, startDay, 'UTC')).toMatchObject({ total: 0, completed: 0, trend: [], activity: [], competencies: [] })
    expect(await history(repo, startDay, 'UTC')).toMatchObject({ total: 1 })
    expect(await history(repo, finishDay, 'UTC')).toMatchObject({ total: 0 })
    expect(repo.readHistory).toHaveBeenCalledWith(500, { basis: 'completion', from: '2026-11-28T00:00:00.000Z', before: '2026-12-01T00:00:00.000Z' })
  })

  it('counts in-progress interviews using their start date and discloses a truncated data scan', async () => {
    const repo: InterviewRepository = new DemoRepository()
    vi.spyOn(repo, 'readHistory').mockResolvedValue({ entries: [entry(null)], truncated: true })
    expect(await analytics(repo, dates('2026-11-28'), 'UTC')).toMatchObject({ total: 1, completed: 0, coverage: { scanned: 1 } })
    expect(await history(repo, dates('2026-11-28'), 'UTC')).toMatchObject({ total: 1, coverage: { scanned: 1 } })
    expect(await analytics(repo, dates('2026-11-27'), 'UTC')).toMatchObject({ total: 0, coverage: { scanned: 1 } })
  })

  it('takes the native page path for ordinary history and validates its cursor sort', async () => {
    const repo: InterviewRepository = new DemoRepository()
    const page = { items: [entry(finish).item], total: 5, page: 2, pageSize: 1 }
    const readPage = vi.spyOn(repo, 'readHistoryPage').mockResolvedValue(page)
    const readScan = vi.spyOn(repo, 'readHistory')
    const cursor = encodeHistoryCursor({ id, startedAt: start }, 'newest')
    const query = new URLSearchParams({ page: '2', pageSize: '1', cursor })
    expect(await history(repo, query, 'UTC')).toEqual(page)
    expect(readPage).toHaveBeenCalledWith({ page: 2, pageSize: 1, sort: 'newest', cursor: { id, startedAt: start } })
    expect(readScan).not.toHaveBeenCalled()
    query.set('sort', 'oldest')
    await expect(history(repo, query, 'UTC')).rejects.toMatchObject({ status: 400, code: 'invalid_cursor' })
  })
})
