import { createHash, randomUUID } from 'node:crypto'
import type { AnswerInput, EvaluationAvailability, InterviewConfig, InterviewDetail, InterviewSession, Usage } from '../shared/contracts.ts'
import type { ServerConfig } from './config.ts'
import { generateEvaluation, generateQuestion, hasEvaluationEvidence } from './gemini.ts'
import { ApiError } from './http.ts'
import type { InterviewRepository, OperationLease, StoredDetail } from './persistence.ts'
import { activePracticeTime } from './practiceTime.ts'
import { fallbackQuestion, planQuestions } from './questions.ts'
import { basicEvaluation, countWords, speechStatistics } from './scoring.ts'

const now = () => new Date().toISOString()
const open = (session: InterviewSession) => session.status === 'in-progress' || session.status === 'paused'
const hash = (input: string) => createHash('sha256').update(input).digest('hex')

function missingBasicReport(detail: InterviewDetail) {
  const { session, evaluation } = detail
  if (session.config.mode === 'basic' && !open(session) && session.status !== 'abandoned' && !evaluation) {
    return basicEvaluation(detail, 'unavailable', 'Basic practice includes a transcript and practice statistics.')
  }
}

function stableId(input: string) {
  const bytes = hash(input)
  return `${bytes.slice(0, 8)}-${bytes.slice(8, 12)}-5${bytes.slice(13, 16)}-a${bytes.slice(17, 20)}-${bytes.slice(20, 32)}`
}

export class Interviews {
  private readonly repo: InterviewRepository
  private readonly settings: ServerConfig
  private readonly userId: string

  constructor(repo: InterviewRepository, settings: ServerConfig, userId: string) {
    this.repo = repo
    this.settings = settings
    this.userId = userId
  }

  private async stored(id: string): Promise<StoredDetail> {
    const detail = await this.repo.session(id)
    if (!detail) throw new ApiError(404, 'interview_not_found', 'This interview could not be found.')
    return detail
  }

  async detail(id: string): Promise<InterviewDetail> {
    const { activeSince, ...detail } = await this.stored(id)
    const question = detail.questions.find((item) => item.number === detail.session.currentQuestionNumber)
    const config = detail.session.config
    if (open(detail.session) && config.mode === 'ai' && !this.settings.gemini) {
      detail.notice = 'AI is unavailable right now. You can continue with question-bank practice.'
    } else if (open(detail.session) && config.mode === 'ai' && question?.source === 'bank' && question.category !== 'general') {
      detail.notice = 'This question comes from the question bank because an AI question was unavailable.'
    }
    if (open(detail.session) && config.customPosition && question?.source === 'bank') {
      detail.notice = 'The question bank uses general practice questions for custom positions.'
    }
    if (detail.session.status === 'in-progress') {
      const { elapsedSeconds, remainingSeconds } = activePracticeTime(activeSince)
      detail.session.durationSeconds += elapsedSeconds
      if (remainingSeconds > 0) detail.activeSecondsRemaining = remainingSeconds
      else {
        detail.session.status = 'paused'
        detail.notice = 'Practice time paused due to inactivity. Resume to continue.'
      }
    }
    detail.evaluation = detail.evaluation
      ? { ...detail.evaluation, statistics: speechStatistics(detail.answers, config.questionCount) }
      : missingBasicReport(detail) ?? null
    const evaluationAvailability = await this.evaluationAvailability(detail)
    if (evaluationAvailability) detail.evaluationAvailability = evaluationAvailability
    return detail
  }

  private get quotaLimits() {
    return { questions: this.settings.aiPerSession, evaluation: this.settings.aiEvaluationPerSession, user: this.settings.aiPerUser, project: this.settings.aiPerProject }
  }

  private quota(id: string, lease: OperationLease) {
    return this.repo.reserveAI(id, this.quotaLimits, lease)
  }

  private async evaluationAvailability(detail: InterviewDetail): Promise<EvaluationAvailability | undefined> {
    const { session, evaluation } = detail
    if (open(session) || session.status === 'abandoned' || session.config.mode !== 'ai' || evaluation?.status === 'completed') return
    if (!this.settings.gemini) return { status: 'disabled' }
    if (!hasEvaluationEvidence(detail)) return { status: 'insufficient-evidence' }
    const balance = await this.repo.evaluationQuota(session.id, this.quotaLimits)
    if (balance.status === 'available' && evaluation?.status === 'failed') return { status: 'provider-retry' }
    return balance
  }

  private async prepare(detail: StoredDetail, lease: OperationLease) {
    const { session, questions, answers } = detail
    const next = Math.min(answers.length + 1, session.config.questionCount)
    if (answers.length < session.config.questionCount && !questions.some((question) => question.number === next)) {
      const category = session.plannedCategories[next - 1]
      const ai = session.config.mode === 'ai' && (category !== 'general' || Boolean(session.config.customPosition))
        ? await generateQuestion(detail, next, this.settings, this.quota(session.id, lease)) : null
      const question = ai || fallbackQuestion(detail, await this.repo.bank(session.config), next)
      const parent = [...answers].reverse().find((answer) => !answer.skipped)?.questionId || null
      await this.repo.saveQuestion(session.id, question, parent, lease)
    } else if (next !== session.currentQuestionNumber) {
      await this.repo.update({ ...session, currentQuestionNumber: next }, detail.activeSince, lease)
    }
  }

  private async locked<T>(id: string, work: (lease: OperationLease) => Promise<T>): Promise<T> {
    if (!await this.repo.owns(id)) throw new ApiError(404, 'interview_not_found', 'This interview could not be found.')
    const key = `session:${id}`
    const lock = await this.repo.claim(key, id, 'session_mutex', hash(id))
    if (lock.status !== 'claimed') {
      throw new ApiError(409, 'interview_busy', 'An interview change is already in progress. Try again in a moment.')
    }
    try {
      return await work({ key, token: lock.lease })
    } finally {
      await this.repo.finish(key, lock.lease, false)
    }
  }

  async start(input: InterviewConfig, requestKey: string) {
    if (input.questionCount > this.settings.maxQuestions) {
      throw new ApiError(400, 'question_limit', `Choose ${this.settings.maxQuestions} questions or fewer.`)
    }
    const id = stableId(`${this.userId}:${requestKey}`)
    const key = `start:${requestKey}`
    const claim = await this.repo.claim(key, id, 'start', hash(JSON.stringify(input)))
    if (claim.status === 'finished') return this.detail(id)
    if (claim.status === 'conflict') throw new ApiError(409, 'idempotency_conflict', 'Start a new interview when changing the configuration.')
    if (claim.status !== 'claimed') throw new ApiError(409, 'interview_busy', 'The interview is already starting. Try again in a moment.')
    const lease = { key, token: claim.lease }
    let complete = false
    try {
      let detail = await this.repo.session(id)
      if (!detail) {
        const [fields, positions] = await Promise.all([
          input.careerFieldId ? this.repo.careers() : Promise.resolve([]),
          input.careerFieldId && input.jobPositionId ? this.repo.positions(input.careerFieldId) : Promise.resolve([]),
        ])
        const field = fields.find((item) => item.id === input.careerFieldId)
        const position = positions.find((item) => item.id === input.jobPositionId)
        if ((input.careerFieldId && !field) || (input.jobPositionId && !position)) {
          throw new ApiError(400, 'invalid_career', 'Choose an active position in the selected career field.')
        }
        if (input.mode === 'ai' && this.settings.gemini && !await this.repo.reserveInterview(id, this.settings.interviewsPerDay, lease)) {
          throw new ApiError(429, 'daily_interview_limit', 'Your daily AI interview limit has been reached. Choose basic practice or try again after midnight UTC.')
        }
        const config = !this.settings.gemini && input.mode === 'ai' ? { ...input, mode: 'basic' as const, consent: false } : input
        await this.repo.create({
          id, careerField: field?.name || input.customCareer || '', jobPosition: position?.name || input.customPosition || '',
          competencies: position?.relevantCompetencies || [], config, plannedCategories: planQuestions(config),
          currentQuestionNumber: 1, status: 'in-progress', startedAt: now(), completedAt: null, durationSeconds: 0,
        }, lease)
        detail = await this.stored(id)
      }
      if (open(detail.session)) await this.locked(id, async (currentLease) => this.prepare(await this.stored(id), currentLease))
      const result = await this.detail(id)
      complete = true
      return result
    } finally {
      await this.repo.finish(key, claim.lease, complete)
    }
  }

  async answer(id: string, input: AnswerInput | (Omit<AnswerInput, 'method'> & { method: 'skipped' })) {
    if (input.text.length > this.settings.maxAnswerCharacters) {
      throw new ApiError(400, 'answer_length', `Keep your answer to ${this.settings.maxAnswerCharacters} characters or fewer.`)
    }
    return this.locked(id, async (lease) => {
      let record = await this.stored(id)
      const before = record.answers.find((answer) => answer.questionId === input.questionId)
      if (before) {
        if (before.text !== input.text || before.method !== input.method) {
          throw new ApiError(409, 'already_answered', 'This question already has a saved answer.')
        }
        if (record.session.status === 'in-progress') await this.prepare(record, lease)
        return this.detail(id)
      }
      if (record.session.status !== 'in-progress') throw new ApiError(409, 'interview_inactive', 'Resume the interview before submitting an answer.')
      // Older records can have saved the next question before its number was updated.
      const current = record.questions.find((question) => question.number === record.answers.length + 1)
      if (current?.id !== input.questionId) throw new ApiError(409, 'question_changed', 'The current question changed. Reload your interview to continue.')
      const speechDurationSeconds = input.method === 'voice' && input.speechDurationSeconds !== undefined && input.speechDurationSeconds <= input.durationSeconds
        ? input.speechDurationSeconds : undefined
      await this.repo.saveAnswer(id, {
        id: randomUUID(), questionId: input.questionId, text: input.text, method: input.method,
        durationSeconds: input.durationSeconds, wordCount: countWords(input.text), skipped: input.method === 'skipped',
        ...(speechDurationSeconds === undefined ? {} : { speechDurationSeconds }),
      }, lease)
      record = await this.stored(id)
      await this.prepare(record, lease)
      return this.detail(id)
    })
  }

  async pause(id: string) {
    return this.locked(id, async (lease) => {
      const detail = await this.stored(id)
      if (detail.session.status === 'in-progress') {
        await this.repo.update({
          ...detail.session, status: 'paused', durationSeconds: detail.session.durationSeconds + activePracticeTime(detail.activeSince).elapsedSeconds,
        }, null, lease)
      }
      return this.detail(id)
    })
  }

  async resume(id: string) {
    return this.locked(id, async (lease) => {
      let detail = await this.stored(id)
      const { session } = detail
      const resumedAt = Date.now()
      const active = activePracticeTime(detail.activeSince, resumedAt)
      if (session.status === 'paused' || (session.status === 'in-progress' && active.remainingSeconds === 0)) {
        const durationSeconds = session.durationSeconds + (session.status === 'in-progress' ? active.elapsedSeconds : 0)
        await this.repo.update({ ...session, status: 'in-progress', durationSeconds }, new Date(resumedAt).toISOString(), lease)
        detail = await this.stored(id)
      }
      if (detail.session.status === 'in-progress') await this.prepare(detail, lease)
      return this.detail(id)
    })
  }

  async complete(id: string, early: boolean, retry: boolean) {
    return this.locked(id, async (lease) => {
      let detail = await this.stored(id)
      if (open(detail.session)) {
        if (retry || (!early && detail.answers.length < detail.session.config.questionCount)) {
          throw new ApiError(409, 'interview_not_finished', 'Answer or skip the remaining questions, or end the interview early.')
        }
        const completedAt = Date.now()
        const elapsedSeconds = detail.session.status === 'in-progress' ? activePracticeTime(detail.activeSince, completedAt).elapsedSeconds : 0
        const session: InterviewSession = {
          ...detail.session, status: early ? 'incomplete' : 'completed-without-evaluation', completedAt: new Date(completedAt).toISOString(),
          durationSeconds: detail.session.durationSeconds + elapsedSeconds,
        }
        await this.repo.update(session, null, lease, missingBasicReport({ ...detail, session }))
        detail = await this.stored(id)
      }
      if (detail.session.status === 'abandoned') throw new ApiError(409, 'interview_inactive', 'This interview is no longer active.')
      if (retry && detail.evaluation?.status !== 'completed') {
        const availability = await this.evaluationAvailability(detail)
        if (availability?.status !== 'available' && availability?.status !== 'provider-retry') return this.detail(id)
      }
      if (!detail.evaluation || (retry && detail.evaluation.status !== 'completed')) {
        const evaluation = await generateEvaluation(detail, this.settings, this.quota(id, lease))
        await this.repo.saveEvaluation(id, evaluation, evaluation.source === 'gemini' ? this.settings.gemini?.model || null : null, lease)
        detail.evaluation = evaluation
      }
      if (detail.session.status === 'completed-without-evaluation' && detail.evaluation?.status === 'completed') {
        await this.repo.update({ ...detail.session, status: 'completed' }, null, lease)
      }
      return this.detail(id)
    })
  }

  async remove(id: string) {
    return this.locked(id, async (lease) => {
      if (!await this.repo.remove(id, lease)) throw new ApiError(404, 'interview_not_found', 'This interview could not be found.')
      return { deleted: true }
    })
  }

  async usage(): Promise<Usage> {
    const resetsAt = new Date()
    resetsAt.setUTCHours(24, 0, 0, 0)
    return {
      ...await this.repo.getUsage(), aiAvailable: Boolean(this.settings.gemini), resetsAt: resetsAt.toISOString(),
      interviewLimit: this.settings.interviewsPerDay, requestLimit: this.settings.aiPerUser,
    }
  }
}
