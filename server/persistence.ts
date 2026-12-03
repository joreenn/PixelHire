import type { Profile, Settings } from '../shared/account.ts'
import type {
  Answer, BankQuestion, CareerField, Evaluation, HistoryItem, InterviewConfig,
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

export interface InterviewRepository {
  careers(): Promise<CareerField[]>
  positions(id: string): Promise<JobPosition[]>
  bank(config: InterviewConfig): Promise<BankQuestion[]>
  owns(id: string): Promise<boolean>
  session(id: string): Promise<StoredDetail | null>
  create(session: InterviewSession, lease: OperationLease): Promise<void>
  update(session: InterviewSession, activeSince: string | null, lease: OperationLease): Promise<void>
  /** Save the new question and advance the current question number in the same write. */
  saveQuestion(id: string, question: Question, previousId: string | null, lease: OperationLease): Promise<void>
  saveAnswer(id: string, answer: Answer, lease: OperationLease): Promise<void>
  saveEvaluation(id: string, evaluation: Evaluation, model: string | null, lease: OperationLease): Promise<void>
  remove(id: string, lease: OperationLease): Promise<boolean>
  readHistory(): Promise<HistoryEntry[]>
  reserveInterview(id: string, limit: number, lease: OperationLease): Promise<boolean>
  reserveAI(id: string, limits: AIQuotaLimits, lease: OperationLease): AIQuota
  evaluationQuota(id: string, limits: AIQuotaLimits): Promise<AIQuotaDecision>
  getUsage(): Promise<{ interviewsUsed: number; requestsUsed: number }>
  rateLimit(bucket: string, limit: number, seconds: number): Promise<boolean>
  claim(key: string, id: string | null, type: string, fingerprint: string): Promise<OperationClaim>
  finish(key: string, lease: string, completed: boolean): Promise<void>
  loadAccount(defaultName: string): Promise<{ profile: Profile; settings: Settings }>
  saveProfile(profile: Profile): Promise<Profile>
  saveSettings(settings: Settings): Promise<Settings>
  deleteAccount(): Promise<void>
}
