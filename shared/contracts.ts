import { z } from 'zod'

export const categories = ['general', 'hr', 'behavioral', 'technical', 'situational'] as const
export const interviewTypes = [...categories, 'mixed'] as const
export const difficulties = ['beginner', 'intermediate', 'advanced'] as const
export const experienceLevels = ['student', 'internship', 'fresh-graduate', 'entry-level', 'mid-level', 'senior-level', 'career-shifter'] as const
export const personalities = ['friendly', 'professional', 'strict'] as const
export const languages = ['en-PH', 'en-US', 'en-GB'] as const
export const interviewers = ['alex', 'sarah'] as const
export const scoreKeys = ['relevance', 'knowledge', 'communication', 'structure', 'completeness'] as const
export const statuses = ['in-progress', 'paused', 'completed', 'completed-without-evaluation', 'incomplete', 'abandoned'] as const
export const questionCounts = [5, 10, 15] as const
export const historyFilterLengths = { career: 100, position: 100, specialization: 120 } as const

export const devicesSchema = z.object({
  voice: z.boolean().default(true),
  subtitles: z.boolean().default(true),
  microphone: z.boolean().default(false),
  camera: z.boolean().default(false),
  autoSubmit: z.boolean().default(false),
  rate: z.number().finite().min(0.6).max(1.5).default(1),
  voiceURI: z.string().max(250).default(''),
  reducedMotion: z.boolean().default(false),
})

export const interviewConfigSchema = z.object({
  careerFieldId: z.uuid().optional(),
  jobPositionId: z.uuid().optional(),
  customCareer: z.string().trim().min(2).max(100).optional(),
  customPosition: z.string().trim().min(2).max(100).optional(),
  specialization: z.string().trim().max(120).default(''),
  description: z.string().trim().max(600).default(''),
  experience: z.enum(experienceLevels).default('fresh-graduate'),
  interviewType: z.enum(interviewTypes).default('mixed'),
  difficulty: z.enum(difficulties).default('intermediate'),
  questionCount: z.literal(questionCounts).default(5),
  interviewer: z.enum(interviewers).default('alex'),
  personality: z.enum(personalities).default('professional'),
  language: z.enum(languages).default('en-PH'),
  mode: z.enum(['ai', 'basic']).default('basic'),
  consent: z.boolean().default(false),
  devices: devicesSchema.prefault({}),
}).superRefine((input, context) => {
  if (Boolean(input.careerFieldId) === Boolean(input.customCareer)) {
    context.addIssue({ code: 'custom', path: ['careerFieldId'], message: 'Choose a career field or enter a custom field.' })
  }
  if (Boolean(input.jobPositionId) === Boolean(input.customPosition) || (input.jobPositionId && !input.careerFieldId)) {
    context.addIssue({ code: 'custom', path: ['jobPositionId'], message: 'Choose a position in this field or enter a custom position.' })
  }
  if (input.mode === 'ai' && !input.consent) {
    context.addIssue({ code: 'custom', path: ['consent'], message: 'Acknowledge the AI privacy notice to continue.' })
  }
})

export const answerSchema = z.object({
  questionId: z.uuid(),
  text: z.string().trim().min(1).max(5000),
  method: z.enum(['text', 'voice', 'mixed']),
  durationSeconds: z.number().int().min(0).max(7200).default(0),
  speechDurationSeconds: z.number().positive().max(7200).optional(),
})

export type Category = typeof categories[number]
export type Difficulty = typeof difficulties[number]
export type InterviewConfig = z.infer<typeof interviewConfigSchema>
export type DeviceSettings = z.infer<typeof devicesSchema>
export type AnswerInput = z.infer<typeof answerSchema>
export type ScoreKey = typeof scoreKeys[number]
export type InterviewStatus = typeof statuses[number]

export interface CareerField {
  id: string
  slug: string
  name: string
  description: string
  icon: string
  displayOrder: number
}

export interface JobPosition {
  id: string
  careerFieldId: string
  slug: string
  name: string
  description: string
  relevantCompetencies: string[]
  suggestedSpecializations: string[]
}

export interface BankQuestion {
  id: string
  careerFieldId: string | null
  jobPositionId: string | null
  category: Category
  competency: string | null
  difficulty: Difficulty
  experienceLevel: string | null
  text: string
  expectedAnswerPoints?: string[] | null
}

export interface Question {
  id: string
  number: number
  text: string
  category: Category
  competency: string | null
  difficulty: Difficulty
  acknowledgment: string | null
  isFollowUp: boolean
  source: 'gemini' | 'bank'
}

export interface Answer {
  id: string
  questionId: string
  text: string
  method: AnswerInput['method'] | 'skipped'
  durationSeconds: number
  speechDurationSeconds?: number
  wordCount: number
  skipped: boolean
}

export interface InterviewSession {
  id: string
  careerField: string
  jobPosition: string
  competencies: string[]
  config: InterviewConfig
  plannedCategories: Category[]
  currentQuestionNumber: number
  status: InterviewStatus
  startedAt: string
  completedAt: string | null
  durationSeconds: number
}

export interface Evaluation {
  status: 'pending' | 'completed' | 'unavailable' | 'failed'
  source: 'gemini' | 'basic'
  overallScore: number | null
  categoryScores: Record<ScoreKey, number | null>
  summary: string
  professionalCompetencies: { name: string; score: number; feedback: string; questionIds: string[] }[]
  strengths: string[]
  improvementAreas: string[]
  recommendedStudyTopics: string[]
  practicePlan: string[]
  questionFeedback: { questionId: string; score: number | null; effective: string; missing: string; improvement: string; example: string }[]
  statistics: { answered: number; skipped: number; total: number; words: number; answerSeconds: number; estimatedWpm: number | null; estimatedFillers?: number }
  coverage: ScoreKey[]
  scoringVersion: string
}

export type EvaluationAvailability =
  | { status: 'daily-limit'; resetsAt: string }
  | { status: 'available' | 'disabled' | 'session-limit' | 'provider-retry' | 'insufficient-evidence'; resetsAt?: never }

export interface InterviewDetail {
  session: InterviewSession
  questions: Question[]
  answers: Answer[]
  evaluation: Evaluation | null
  evaluationAvailability?: EvaluationAvailability
  activeSecondsRemaining?: number
  notice?: string
}

export interface HistoryItem {
  session: InterviewSession
  score: number | null
}

export interface HistoryPage {
  nextCursor?: string
  coverage?: { scanned: number }
  items: HistoryItem[]
  total: number
  page: number
  pageSize: number
}

export interface Analytics {
  coverage?: { scanned: number }
  total: number
  completed: number
  averageScore: number | null
  highestScore: number | null
  practiceSeconds: number
  streak: number
  weeklyActivity: number
  monthlyActivity: number
  trend: { date: string; score: number; skills: Record<ScoreKey, number | null> }[]
  activity: { date: string; count: number }[]
  careers: { name: string; count: number }[]
  types: { name: string; count: number }[]
  competencies: { career: string; position: string; name: string; date: string; score: number }[]
  recommendations: string[]
  improvementAreas?: string[]
}

export interface Usage {
  aiAvailable: boolean
  interviewsUsed: number
  interviewLimit: number
  requestsUsed: number
  requestLimit: number
  resetsAt: string
}
