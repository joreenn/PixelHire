import type { Profile, Settings } from '../shared/account.ts'
import type {
  Analytics, Answer, BankQuestion, CareerField, Evaluation, HistoryItem, HistoryPage, InterviewConfig,
  InterviewDetail, InterviewSession, JobPosition, Question,
} from '../shared/contracts.ts'
import type { AIQuota, AIQuotaDecision, AIQuotaLimits } from './gemini.ts'

export interface StoredDetail extends InterviewDetail {
  activeSince: string | null
}

export type OperationClaim = { status: 'claimed'; lease: string } | { status: 'busy' | 'finished' | 'conflict' }
export type OperationLease = { key: string; token: string }

export type EvaluationSummary = Pick<Evaluation, 'status' | 'overallScore' | 'categoryScores' | 'professionalCompetencies' | 'recommendedStudyTopics' | 'improvementAreas'>

export interface HistoryEntry {
  item: HistoryItem
  evaluation: EvaluationSummary | null
}

type HistoryOrder = 'newest' | 'oldest'
type HistoryCursor = { startedAt: string; id: string }

export interface HistoryPageOptions {
  page: number
  pageSize: number
  sort: HistoryOrder
  cursor?: HistoryCursor
}

export interface HistoryReadWindow {
  from?: string
  before?: string
  basis: 'startedAt' | 'completion'
}

export const historyScanLimit = 500
export const historyOffsetLimit = 1_000

export function encodeHistoryCursor({ startedAt, id }: HistoryCursor, sort: HistoryOrder) {
  return Buffer.from(JSON.stringify({ startedAt, id, sort }), 'utf8').toString('base64url')
}

export function decodeHistoryCursor(cursor: string, sort: HistoryOrder): HistoryCursor | null {
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(cursor)) return null
  try {
    const decoded: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
    if (typeof decoded !== 'object' || decoded === null || !('sort' in decoded) || decoded.sort !== sort ||
        !('startedAt' in decoded) || typeof decoded.startedAt !== 'string' ||
        !('id' in decoded) || typeof decoded.id !== 'string') return null
    const date = new Date(decoded.startedAt)
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== decoded.startedAt ||
        !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(decoded.id)) return null
    return { startedAt: decoded.startedAt, id: decoded.id }
  } catch {
    return null
  }
}

export function historyTimestamp(item: HistoryItem, basis: HistoryReadWindow['basis']) {
  return (basis === 'completion' && item.session.completedAt) || item.session.startedAt
}

export function compareHistory(a: HistoryItem, b: HistoryItem, basis: HistoryReadWindow['basis'] = 'startedAt') {
  return historyTimestamp(b, basis).localeCompare(historyTimestamp(a, basis)) || b.session.id.localeCompare(a.session.id)
}

export interface InterviewRepository {
  careers(): Promise<CareerField[]>
  positions(id: string): Promise<JobPosition[]>
  bank(config: InterviewConfig): Promise<BankQuestion[]>
  owns(id: string): Promise<boolean>
  session(id: string): Promise<StoredDetail | null>
  create(session: InterviewSession, lease: OperationLease): Promise<void>
  update(session: InterviewSession, activeSince: string | null, lease: OperationLease, evaluation?: Evaluation): Promise<void>
  /** Save the new question and advance the current question number in the same write. */
  saveQuestion(id: string, question: Question, previousId: string | null, lease: OperationLease): Promise<void>
  saveAnswer(id: string, answer: Answer, lease: OperationLease): Promise<void>
  saveEvaluation(id: string, evaluation: Evaluation, model: string | null, lease: OperationLease): Promise<void>
  remove(id: string, lease: OperationLease): Promise<boolean>
  readHistoryPage(options: HistoryPageOptions): Promise<HistoryPage>
  readHistory(limit: number, window?: HistoryReadWindow): Promise<{ entries: HistoryEntry[]; truncated: boolean }>
  cachedAnalytics?(revision: string, key: string, load: () => Promise<Analytics>): Promise<Analytics>
  reserveInterview(id: string, limit: number, lease: OperationLease): Promise<boolean>
  reserveAI(id: string, limits: AIQuotaLimits, lease: OperationLease): AIQuota
  evaluationQuota(id: string, limits: AIQuotaLimits): Promise<AIQuotaDecision>
  getUsage(): Promise<{ interviewsUsed: number; requestsUsed: number }>
  assertActive(): Promise<string | void>
  rateLimit(bucket: string, limit: number, seconds: number): Promise<boolean>
  claim(key: string, id: string | null, type: string, fingerprint: string): Promise<OperationClaim>
  finish(key: string, lease: string, completed: boolean): Promise<void>
  loadAccount(defaultName: string): Promise<{ profile: Profile; settings: Settings }>
  saveProfile(profile: Profile): Promise<Profile>
  saveSettings(settings: Settings): Promise<Settings>
  deleteAccount(): Promise<void>
}
