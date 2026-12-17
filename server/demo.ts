import { randomUUID } from 'node:crypto'
import { defaultProfile, defaultSettings, type Profile, type Settings } from '../shared/account.ts'
import { careerFields, jobPositions } from '../shared/catalog.ts'
import { questionBank } from '../shared/questionBank.ts'
import type { Answer, Evaluation, InterviewSession, Question } from '../shared/contracts.ts'
import type { AIQuota, AIQuotaDecision } from './gemini.ts'
import {
  compareHistory, encodeHistoryCursor, historyOffsetLimit, historyTimestamp, type HistoryPageOptions,
  type HistoryReadWindow, type InterviewRepository, type OperationClaim, type OperationLease, type StoredDetail,
} from './persistence.ts'
import { ApiError } from './http.ts'
import { activePracticeTime } from './practiceTime.ts'

const sessions = new Map<string, StoredDetail>()
const operations = new Map<string, { fingerprint: string; status: 'pending' | 'finished' | 'claimed'; lease: string; expires: number }>()
const limits = new Map<string, { count: number; reset: number }>()
let profile: Profile | null = null
let settings: Settings | null = null

export class DemoRepository implements InterviewRepository {
  async careers() { return structuredClone(careerFields) }
  async positions(id: string) { return structuredClone(jobPositions.filter((item) => item.careerFieldId === id)) }
  async bank() { return structuredClone(questionBank) }
  async session(id: string) { return structuredClone(sessions.get(id) ?? null) }
  async owns(id: string) { return sessions.has(id) }

  async create(session: InterviewSession) {
    if (!sessions.has(session.id)) {
      sessions.set(session.id, { session: structuredClone(session), questions: [], answers: [], evaluation: null, activeSince: session.startedAt })
    }
  }

  async update(session: InterviewSession, activeSince: string | null, _lease?: OperationLease, evaluation?: Evaluation) {
    const record = sessions.get(session.id)
    if (record) Object.assign(record, { session: structuredClone(session), activeSince, ...(evaluation ? { evaluation: structuredClone(evaluation) } : {}) })
  }

  async saveQuestion(id: string, question: Question) {
    const record = sessions.get(id)
    if (!record || record.questions.some((item) => item.number === question.number)) return
    record.questions.push(structuredClone(question))
    record.session.currentQuestionNumber = question.number
  }

  async saveAnswer(id: string, answer: Answer) {
    const record = sessions.get(id)
    if (!record || record.answers.some((item) => item.questionId === answer.questionId)) return
    const currentQuestionNumber = record.answers.length + 1
    const acceptedAt = Date.now()
    record.answers.push(structuredClone(answer))
    record.session.currentQuestionNumber = currentQuestionNumber
    record.session.durationSeconds += activePracticeTime(record.activeSince, acceptedAt).elapsedSeconds
    record.activeSince = new Date(acceptedAt).toISOString()
  }

  async saveEvaluation(id: string, evaluation: Evaluation) {
    const record = sessions.get(id)
    if (record) record.evaluation = structuredClone(evaluation)
  }

  async remove(id: string) { return sessions.delete(id) }

  private historyEntries() {
    return [...sessions.values()].map(({ session, evaluation }) => ({
      item: { session, score: evaluation?.status === 'completed' ? evaluation.overallScore : null }, evaluation,
    }))
  }

  async readHistoryPage({ page, pageSize, sort, cursor }: HistoryPageOptions) {
    const direction = sort === 'newest' ? 1 : -1
    const items = this.historyEntries().map(({ item }) => item).sort((a, b) => direction * compareHistory(a, b))
    const total = items.length
    const offset = (page - 1) * pageSize
    if (!cursor && offset > historyOffsetLimit && offset < total) {
      throw new ApiError(400, 'history_cursor_required', 'Use the previous page’s continuation to open this part of interview history.')
    }
    const remaining = cursor ? items.filter(({ session }) => direction * (
      cursor.startedAt.localeCompare(session.startedAt) || cursor.id.localeCompare(session.id)
    ) > 0) : items.slice(offset)
    const visible = remaining.slice(0, pageSize)
    const last = visible.at(-1)?.session
    const nextCursor = remaining.length > pageSize && last ? encodeHistoryCursor(last, sort) : undefined
    return { items: structuredClone(visible), total, page, pageSize, nextCursor }
  }

  async readHistory(limit: number, window?: HistoryReadWindow) {
    const basis = window?.basis ?? 'startedAt'
    const entries = this.historyEntries().filter(({ item }) => {
      const date = historyTimestamp(item, basis)
      return (!window?.from || date >= window.from) && (!window?.before || date < window.before)
    }).sort((a, b) => compareHistory(a.item, b.item, basis))
    return { entries: structuredClone(entries.slice(0, limit)), truncated: entries.length > limit }
  }

  async reserveInterview() { return false }
  reserveAI(): AIQuota { return { reserve: async () => ({ status: 'session-limit' }), finish: async () => undefined } }
  async evaluationQuota(): Promise<AIQuotaDecision> { return { status: 'session-limit' } }
  async getUsage() { return { interviewsUsed: 0, requestsUsed: 0 } }
  async assertActive() {}

  async rateLimit(key: string, max: number, seconds: number) {
    const current = limits.get(key)
    if (!current || current.reset <= Date.now()) {
      limits.set(key, { count: 1, reset: Date.now() + seconds * 1000 })
      return true
    }
    if (current.count >= max) return false
    current.count += 1
    return true
  }

  async claim(key: string, _id: string | null, _type: string, fingerprint: string): Promise<OperationClaim> {
    const current = operations.get(key)
    if (current) {
      if (current.fingerprint !== fingerprint) return { status: 'conflict' }
      if (current.status === 'finished') return { status: 'finished' }
      if (current.status === 'claimed' && current.expires > Date.now()) return { status: 'busy' }
    }
    const lease = randomUUID()
    operations.set(key, { fingerprint, status: 'claimed', lease, expires: Date.now() + 150_000 })
    return { status: 'claimed', lease }
  }

  async finish(key: string, lease: string, completed: boolean) {
    const current = operations.get(key)
    if (current?.lease === lease) current.status = completed ? 'finished' : 'pending'
  }

  async loadAccount(defaultName: string) {
    return { profile: structuredClone(profile ?? defaultProfile(defaultName)), settings: structuredClone(settings ?? defaultSettings) }
  }

  async saveProfile(value: Profile) {
    profile = structuredClone(value)
    return value
  }

  async saveSettings(value: Settings) {
    settings = structuredClone(value)
    return value
  }

  async deleteAccount() {
    sessions.clear()
    operations.clear()
    limits.clear()
    profile = null
    settings = null
  }
}
