import { createHash, randomUUID } from 'node:crypto'
import { FieldPath, type DocumentReference, type DocumentSnapshot, type Firestore, type QueryDocumentSnapshot, type Transaction } from 'firebase-admin/firestore'
import { defaultProfile, defaultSettings, profileSchema, settingsSchema, type Profile, type Settings } from '../shared/account.ts'
import type { Analytics, Answer, BankQuestion, CareerField, Evaluation, InterviewConfig, InterviewSession, JobPosition, Question } from '../shared/contracts.ts'
import type { AIQuota, AIQuotaDecision, AIQuotaLimits, Purpose } from './gemini.ts'
import { ApiError } from './http.ts'
import {
  compareHistory, encodeHistoryCursor, historyOffsetLimit, historyTimestamp, type EvaluationSummary,
  type HistoryEntry, type HistoryPageOptions, type HistoryReadWindow, type InterviewRepository, type OperationClaim,
  type OperationLease, type StoredDetail,
} from './persistence.ts'
import { activePracticeTime } from './practiceTime.ts'

const leaseMs = 150_000
const projectUsageCollection = 'projectDailyUsage'
const referenceTtl = 60_000
const referenceCache = new WeakMap<Firestore, Map<string, { expires: number; value: Promise<unknown> }>>()
const analyticsCache = new WeakMap<Firestore, Map<string, { expires: number; value: Promise<Analytics> }>>()
const budgetCache = new WeakMap<Firestore, Map<string, { day: string; remaining: number }>>()
const pacificDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
})
const reportReadBudgetId = 'report-reads'
// Leave most of Spark's daily allowance available for live practice and other reads.
export const reportReadLimits = { account: 6_000, project: 18_000 } as const

const childCollections = ['interviews', 'operations', 'dailyUsage', 'aiInterviews', 'aiRequests', 'rateLimits'] as const
type ChildCollection = (typeof childCollections)[number]
type UserRecord = { deleting?: boolean; profile?: Profile; settings?: Settings; interviewCount?: number; reportRevision?: string }
type OperationRecord = {
  status: 'claimed' | 'pending' | 'finished'
  sessionId: string | null
  type: string
  fingerprint: string
  token: string | null
  expires: number
}
type UsageRecord = { interviews: number; requests: number }
type CatalogRecord = { careerFields: CareerField[]; jobPositions: JobPosition[] }
type StoredQuestion = Question & { parentQuestionId: string | null }
type SessionRecord = {
  session: InterviewSession
  questions: StoredQuestion[]
  answers: Answer[]
  evaluation: Evaluation | null
  activeSince: string | null
  startKey: string
  aiRequestCount?: number
  aiQuestionRequestCount?: number
  aiEvaluationRequestCount?: number
  model: string | null
}

const fields = ['session', 'evaluation.status', 'evaluation.overallScore', 'evaluation.categoryScores',
  'evaluation.professionalCompetencies', 'evaluation.recommendedStudyTopics', 'evaluation.improvementAreas']
const historyPageFields = ['session', 'evaluation.status', 'evaluation.overallScore']
const utcDay = () => new Date().toISOString().slice(0, 10)
const keyHash = (key: string) => createHash('sha256').update(key).digest('hex')
const quotaCount = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0

function savedCount(record?: UserRecord) {
  const count = record?.interviewCount
  return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : undefined
}

export function reportReadPeriod(now = Date.now()) {
  const parts = Object.fromEntries(pacificDay.formatToParts(now).map(({ type, value }) => [type, value]))
  const day = `${parts.year}-${parts.month}-${parts.day}`
  // At 07:00 UTC it is either midnight or 11 PM in California, depending on daylight saving time.
  const nextAtSeven = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + 1, 7)
  const resetsAt = pacificDay.format(nextAtSeven) === pacificDay.format(now) ? nextAtSeven + 3_600_000 : nextAtSeven
  return { day, resetsAt }
}

function reportReadLimit(resetsAt: number) {
  const retryAfter = Math.max(1, Math.ceil((resetsAt - Date.now()) / 1000))
  return new ApiError(429, 'report_read_limit', 'The daily reporting limit has been reached. Try again after midnight Pacific time.', retryAfter)
}

function quotaDecision(
  day: string, sessionCount: number, sessionLimit: number, limits: AIQuotaLimits,
  user: DocumentSnapshot, project: DocumentSnapshot,
): AIQuotaDecision {
  if (sessionCount >= sessionLimit) return { status: 'session-limit' }
  if (quotaCount(user.get('requests')) >= limits.user || quotaCount(project.get('requests')) >= limits.project) {
    const resetsAt = new Date(`${day}T00:00:00Z`)
    resetsAt.setUTCDate(resetsAt.getUTCDate() + 1)
    return { status: 'daily-limit', resetsAt: resetsAt.toISOString() }
  }
  return { status: 'available' }
}

function cleanSession(session: InterviewSession): InterviewSession {
  const { config } = session
  return { ...session, config: Object.fromEntries(Object.entries(config).filter(([, value]) => value !== undefined)) as InterviewConfig }
}

function historyEntry(doc: QueryDocumentSnapshot): HistoryEntry {
  const session = doc.get('session') as InterviewSession
  const evaluation = (doc.get('evaluation') as EvaluationSummary | null | undefined) ?? null
  return { item: { session, score: evaluation?.status === 'completed' ? evaluation.overallScore : null }, evaluation }
}

function activeUser(user?: UserRecord) {
  if (user?.deleting) throw new ApiError(410, 'account_deleted', 'This PixelHire account is being deleted.')
}

function missingInterview(): never {
  throw new ApiError(404, 'interview_not_found', 'This interview could not be found.')
}

function unseeded(): never {
  throw new ApiError(503, 'reference_data_unavailable', 'Career reference data is unavailable. Seed the Firestore catalog and question bank.')
}

async function storage<T>(call: () => Promise<T>) {
  try {
    return await call()
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(503, 'database_error', 'Your practice data is temporarily unavailable. Try again.')
  }
}

export class FirestoreRepository implements InterviewRepository {
  private readonly db: Firestore
  private readonly user: DocumentReference

  constructor(db: Firestore, userId: string) {
    if (!userId || userId.includes('/') || userId === '.' || userId === '..' || /^__.*__$/.test(userId)) {
      throw new ApiError(403, 'invalid_identity', 'This account cannot access PixelHire.')
    }
    this.db = db
    this.user = db.collection('users').doc(userId)
  }

  private document(collection: ChildCollection, id: string) {
    return this.user.collection(collection).doc(id)
  }

  private sessionRef(id: string) {
    return this.document('interviews', id)
  }

  private operation(key: string) {
    return this.document('operations', keyHash(key))
  }

  private transaction<T>(work: (tx: Transaction) => Promise<T>) {
    return storage(() => this.db.runTransaction(work))
  }

  private touchReports(tx: Transaction, interviewCount?: number) {
    tx.set(this.user, { reportRevision: randomUUID(), ...(interviewCount === undefined ? {} : { interviewCount }) }, { merge: true })
  }

  private async reserveReportReads(documentReads: number) {
    // Include the account checks and the budget transaction in the reservation.
    const cost = documentReads + 5
    const account = this.document('rateLimits', reportReadBudgetId)
    const project = this.db.collection(projectUsageCollection).doc(reportReadBudgetId)
    let cache = budgetCache.get(this.db)
    if (!cache) {
      cache = new Map()
      budgetCache.set(this.db, cache)
    }

    const { day, resetsAt } = reportReadPeriod()
    if ([account.path, project.path].some(path => {
      const known = cache.get(path)
      return known?.day === day && known.remaining < cost
    })) throw reportReadLimit(resetsAt)

    const result = await this.transaction(async (tx) => {
      const [user, used, shared] = await tx.getAll(this.user, account, project)
      activeUser(user.data())
      const period = reportReadPeriod()
      const usedToday = (snapshot: DocumentSnapshot) => snapshot.get('day') === period.day ? quotaCount(snapshot.get('reads')) : 0
      const accountRemaining = reportReadLimits.account - usedToday(used)
      const projectRemaining = reportReadLimits.project - usedToday(shared)
      const allowed = Math.min(accountRemaining, projectRemaining) >= cost
      if (allowed) {
        tx.set(account, { day: period.day, reads: reportReadLimits.account - accountRemaining + cost })
        tx.set(project, { day: period.day, reads: reportReadLimits.project - projectRemaining + cost })
      }
      const charged = allowed ? cost : 0
      return { ...period, allowed, accountRemaining: accountRemaining - charged, projectRemaining: projectRemaining - charged }
    })

    cache.set(project.path, { day: result.day, remaining: result.projectRemaining })
    cache.set(account.path, { day: result.day, remaining: result.accountRemaining })
    while (cache.size > 4_096) {
      const oldest = cache.keys().next().value
      if (oldest === undefined) break
      cache.delete(oldest)
    }
    if (!result.allowed) throw reportReadLimit(result.resetsAt)
  }

  private async readReport<T extends object>(work: (tx: Transaction, count: number) => Promise<T>): Promise<T> {
    const read = () => storage(() => this.db.runTransaction(async (tx) => {
      const record = (await tx.get(this.user)).data() as UserRecord | undefined
      activeUser(record)
      const count = savedCount(record)
      return count === undefined ? null : work(tx, count)
    }, { readOnly: true }))

    const current = await read()
    if (current) return current

    // Existing accounts get an exact count once. Starts and deletions maintain it in their own transactions.
    await this.transaction(async (tx) => {
      const record = (await tx.get(this.user)).data() as UserRecord | undefined
      activeUser(record)
      if (savedCount(record) !== undefined) return
      const { count } = (await tx.get(this.user.collection('interviews').count())).data()
      tx.set(this.user, { interviewCount: count }, { merge: true })
    })
    const initialized = await read()
    if (!initialized) throw new ApiError(503, 'database_error', 'Your practice data is temporarily unavailable. Try again.')
    return initialized
  }

  private assertLease(state: OperationRecord | undefined, id: string, lease: OperationLease, type = 'session_mutex') {
    if (state?.status !== 'claimed' || state.sessionId !== id || state.type !== type || state.token !== lease.token || state.expires <= Date.now()) {
      throw new ApiError(409, 'operation_expired', 'Another action changed this interview. Retry to load the saved progress.')
    }
  }

  private async mutateSession<T>(id: string, lease: OperationLease, write: (tx: Transaction, ref: DocumentReference, current: SessionRecord) => T) {
    return this.transaction(async (tx) => {
      const ref = this.sessionRef(id)
      const [user, operation, saved] = await tx.getAll(this.user, this.operation(lease.key), ref)
      activeUser(user.data())
      const current = saved.data() as SessionRecord | undefined
      if (!current) missingInterview()
      this.assertLease(operation.data() as OperationRecord | undefined, id, lease)
      return write(tx, ref, current)
    })
  }

  private reference<T>(id: string, valid: (record: Partial<T>) => boolean): Promise<T> {
    let cache = referenceCache.get(this.db)
    if (!cache) {
      cache = new Map()
      referenceCache.set(this.db, cache)
    }
    const existing = cache.get(id)
    if (existing && existing.expires > Date.now()) return existing.value as Promise<T>
    const value = storage(async () => {
      const snapshot = await this.db.collection('referenceData').doc(id).get()
      const data = snapshot.data() as T | undefined
      if (!data || !valid(data)) unseeded()
      return data
    })
    cache.set(id, { expires: Date.now() + referenceTtl, value })
    void value.catch(() => {
      if (cache.get(id)?.value === value) cache.delete(id)
    })
    return value
  }

  private catalog() {
    return this.reference<CatalogRecord>('catalog', (record) => Array.isArray(record.careerFields) && Array.isArray(record.jobPositions))
  }

  async careers() { return (await this.catalog()).careerFields }
  async positions(id: string) { return (await this.catalog()).jobPositions.filter((position) => position.careerFieldId === id) }

  async bank(config: InterviewConfig) {
    const ids = config.careerFieldId ? ['bank-general', `bank-${config.careerFieldId}`] : ['bank-general']
    const groups = await Promise.all(ids.map((id) => this.reference<{ questions: BankQuestion[] }>(id, (record) => Array.isArray(record.questions))))
    return groups.flatMap(({ questions }) => questions)
  }

  async owns(id: string) {
    return storage(async () => (await this.sessionRef(id).get()).exists)
  }

  async session(id: string): Promise<StoredDetail | null> {
    const record = await storage(async () => (await this.sessionRef(id).get()).data() as SessionRecord | undefined)
    if (!record) return null
    const questions = record.questions.map((stored) => {
      const question: Question & { parentQuestionId?: string | null } = { ...stored }
      delete question.parentQuestionId
      return question
    })
    return { session: record.session, questions, answers: record.answers, evaluation: record.evaluation, activeSince: record.activeSince }
  }

  async create(session: InterviewSession, lease: OperationLease) {
    const ref = this.sessionRef(session.id)
    await this.transaction(async (tx) => {
      const [user, operation, saved] = await tx.getAll(this.user, this.operation(lease.key), ref)
      activeUser(user.data())
      this.assertLease(operation.data() as OperationRecord | undefined, session.id, lease, 'start')
      if (saved.exists) return
      const data: SessionRecord = { session: cleanSession(session), questions: [], answers: [], evaluation: null,
        activeSince: session.startedAt, startKey: lease.key, aiQuestionRequestCount: 0, aiEvaluationRequestCount: 0, model: null }
      tx.create(ref, data)
      const count = savedCount(user.data())
      this.touchReports(tx, count === undefined ? undefined : count + 1)
    })
  }

  async update(session: InterviewSession, activeSince: string | null, lease: OperationLease, evaluation?: Evaluation) {
    await this.mutateSession(session.id, lease, (tx, ref) => {
      tx.update(ref, { session: cleanSession(session), activeSince, ...(evaluation ? { evaluation, model: null } : {}) })
      this.touchReports(tx)
    })
  }

  async saveQuestion(id: string, question: Question, previousId: string | null, lease: OperationLease) {
    await this.mutateSession(id, lease, (tx, ref, { session, questions }) => {
      if (questions.some((item) => item.number === question.number)) return
      if (session.plannedCategories[question.number - 1] !== question.category || question.number !== questions.length + 1) {
        throw new ApiError(409, 'question_changed', 'The current question changed. Reload your interview to continue.')
      }
      const parentQuestionId = previousId && question.isFollowUp && questions.some((item) => item.id === previousId) ? previousId : null
      tx.update(ref, { questions: [...questions, { ...question, parentQuestionId }], 'session.currentQuestionNumber': question.number })
    })
  }

  async saveAnswer(id: string, answer: Answer, lease: OperationLease) {
    await this.mutateSession(id, lease, (tx, ref, { session, questions, answers, activeSince }) => {
      if (answers.some((item) => item.questionId === answer.questionId)) return
      const currentQuestionNumber = answers.length + 1
      if (session.status !== 'in-progress' || !questions.some((item) => item.id === answer.questionId && item.number === currentQuestionNumber)) {
        throw new ApiError(409, 'question_changed', 'The current question changed. Reload your interview to continue.')
      }
      const acceptedAt = Date.now()
      tx.update(ref, {
        answers: [...answers, answer], 'session.currentQuestionNumber': currentQuestionNumber,
        'session.durationSeconds': session.durationSeconds + activePracticeTime(activeSince, acceptedAt).elapsedSeconds,
        activeSince: new Date(acceptedAt).toISOString(),
      })
      this.touchReports(tx)
    })
  }

  async saveEvaluation(id: string, evaluation: Evaluation, model: string | null, lease: OperationLease) {
    await this.mutateSession(id, lease, (tx, ref) => {
      tx.update(ref, { evaluation, model })
      this.touchReports(tx)
    })
  }

  async remove(id: string, lease: OperationLease) {
    return this.transaction(async (tx) => {
      const ref = this.sessionRef(id)
      const operation = this.operation(lease.key)
      const [user, lock, stored] = await tx.getAll(this.user, operation, ref)
      activeUser(user.data())
      const interview = stored.data() as SessionRecord | undefined
      if (!interview) return false
      this.assertLease(lock.data() as OperationRecord | undefined, id, lease)
      const start = this.operation(interview.startKey)
      const startState = await tx.get(start)
      if (startState.exists) tx.update(start, { status: 'finished', token: null, expires: 0 })
      tx.delete(operation)
      tx.delete(ref)
      const count = savedCount(user.data())
      this.touchReports(tx, count === undefined ? undefined : Math.max(0, count - 1))
      return true
    })
  }

  async readHistoryPage({ page, pageSize, sort, cursor }: HistoryPageOptions) {
    return this.readReport(async (tx, count) => {
      const offset = cursor ? 0 : (page - 1) * pageSize
      if (count === 0 || (!cursor && offset >= count)) return { items: [], total: count, page, pageSize }
      if (offset > historyOffsetLimit) {
        throw new ApiError(400, 'history_cursor_required', 'Use the previous page’s continuation to open this part of interview history.')
      }

      const documents = Math.min(count, offset + pageSize + 1)
      await this.reserveReportReads(documents + Math.ceil(documents / 1_000))
      const interviews = this.user.collection('interviews')
      const direction = sort === 'oldest' ? 'asc' : 'desc'
      const query = interviews.orderBy('session.startedAt', direction).orderBy(FieldPath.documentId(), direction)
        .select(...historyPageFields).limit(pageSize + 1)
      const paged = cursor ? query.startAfter(cursor.startedAt, cursor.id) : offset ? query.offset(offset) : query
      const snapshot = await tx.get(paged)
      const items = snapshot.docs.slice(0, pageSize).map((doc) => historyEntry(doc).item)
      const last = items.at(-1)?.session
      const nextCursor = snapshot.size > pageSize && last
        ? encodeHistoryCursor({ startedAt: last.startedAt, id: last.id }, sort) : undefined
      return { items, total: count, page, pageSize, nextCursor }
    })
  }

  async readHistory(limit: number, window?: HistoryReadWindow) {
    return this.readReport(async (tx, count) => {
      if (count === 0) return { entries: [], truncated: false }
      const byCompletion = window?.basis === 'completion' && Boolean(window.from || window.before)
      await this.reserveReportReads(Math.min(count, limit + 1) * (byCompletion ? 2 : 1))
      const interviews = this.user.collection('interviews')
      const createQuery = (field: 'session.startedAt' | 'session.completedAt') => {
        let query = interviews.orderBy(field, 'desc')
        if (window?.from) query = query.where(field, '>=', window.from)
        if (window?.before) query = query.where(field, '<', window.before)
        return query.select(...fields).limit(limit + 1)
      }
      const started = createQuery('session.startedAt')
      const snapshots = byCompletion
        ? await Promise.all([tx.get(started), tx.get(createQuery('session.completedAt'))])
        : [await tx.get(started)]
      const entries = new Map<string, HistoryEntry>()
      const basis = window?.basis ?? 'startedAt'
      for (const { docs } of snapshots) {
        for (const doc of docs) {
          if (entries.has(doc.id)) continue
          const entry = historyEntry(doc)
          const date = historyTimestamp(entry.item, basis)
          if ((!window?.from || date >= window.from) && (!window?.before || date < window.before)) {
            entries.set(doc.id, entry)
          }
        }
      }
      const newest = [...entries.values()].sort((a, b) => compareHistory(a.item, b.item, basis))
      return { entries: newest.slice(0, limit), truncated: newest.length > limit || snapshots.some(({ size }) => size > limit) }
    })
  }

  async reserveInterview(id: string, limit: number, lease: OperationLease) {
    return this.transaction(async (tx) => {
      const day = utcDay()
      const reservation = this.document('aiInterviews', id)
      const usage = this.document('dailyUsage', day)
      const [user, lock, previous, used] = await tx.getAll(this.user, this.operation(lease.key), reservation, usage)
      activeUser(user.data())
      this.assertLease(lock.data() as OperationRecord | undefined, id, lease, 'start')
      if (previous.exists) return true
      const count = (used.get('interviews') as number | undefined) ?? 0
      if (count >= limit) return false
      tx.create(reservation, { day })
      tx.set(usage, { interviews: count + 1 }, { merge: true })
      return true
    })
  }

  private async sessionAICounts(id: string, row: DocumentSnapshot, tx?: Transaction) {
    const saved = row.data() as SessionRecord | undefined
    if (!saved) missingInterview()
    if (saved.aiQuestionRequestCount !== undefined && saved.aiEvaluationRequestCount !== undefined) {
      return { question: quotaCount(saved.aiQuestionRequestCount), evaluation: quotaCount(saved.aiEvaluationRequestCount) }
    }
    const legacyTotal = quotaCount(saved.aiRequestCount)
    if (!legacyTotal) return { question: 0, evaluation: 0 }
    // Legacy sessions used one counter. Existing request metadata can split it without scanning transcripts.
    const logs = this.user.collection('aiRequests').where('sessionId', '==', id).select('type').limit(Math.min(legacyTotal, 100))
    const { docs } = await (tx ? tx.get(logs) : logs.get())
    const evaluation = docs.filter((doc) => doc.get('type') === 'evaluation').length
    return { question: legacyTotal - evaluation, evaluation }
  }

  async evaluationQuota(id: string, limits: AIQuotaLimits) {
    const day = utcDay()
    return storage(async () => {
      const [stored, used, project] = await this.db.getAll(this.sessionRef(id), this.document('dailyUsage', day), this.db.collection(projectUsageCollection).doc(day))
      const counts = await this.sessionAICounts(id, stored)
      return quotaDecision(day, counts.evaluation, limits.evaluation, limits, used, project)
    })
  }

  reserveAI(id: string, limits: AIQuotaLimits, lease: OperationLease): AIQuota {
    return {
      reserve: (key, type, model) => this.transaction(async (tx) => {
        const day = utcDay()
        const session = this.sessionRef(id)
        const userUsage = this.document('dailyUsage', day)
        const projectUsage = this.db.collection(projectUsageCollection).doc(day)
        const request = this.document('aiRequests', keyHash(key))
        const [user, lock, stored, used, project, previous] = await tx.getAll(this.user, this.operation(lease.key), session, userUsage, projectUsage, request)
        activeUser(user.data())
        this.assertLease(lock.data() as OperationRecord | undefined, id, lease)
        if (!stored.exists) missingInterview()
        if (previous.exists) return { status: 'already-reserved' }
        const counts = await this.sessionAICounts(id, stored, tx)
        const sessionLimit = type === 'question' ? limits.questions : limits.evaluation
        const decision = quotaDecision(day, counts[type], sessionLimit, limits, used, project)
        if (decision.status !== 'available') return decision
        const next = (purpose: Purpose) => counts[purpose] + (type === purpose ? 1 : 0)
        tx.update(session, { aiQuestionRequestCount: next('question'), aiEvaluationRequestCount: next('evaluation') })
        tx.set(userUsage, { requests: quotaCount(used.get('requests')) + 1 }, { merge: true })
        tx.set(projectUsage, { requests: quotaCount(project.get('requests')) + 1 }, { merge: true })
        tx.create(request, { sessionId: id, type, model, day, status: 'reserved', input: null, output: null })
        return { status: 'available' }
      }),
      finish: async (key, status, input, output) => {
        try {
          await this.transaction(async (tx) => {
            const request = this.document('aiRequests', keyHash(key))
            const [user, current] = await tx.getAll(this.user, request)
            if (user.get('deleting') || current.get('status') !== 'reserved') return
            tx.update(request, { status, input, output })
          })
        } catch {
          console.error('PixelHire API: could not finalize an AI usage record')
        }
      },
    }
  }

  async getUsage() {
    const usage = await storage(async () => (await this.document('dailyUsage', utcDay()).get()).data() as Partial<UsageRecord> | undefined)
    return { interviewsUsed: usage?.interviews ?? 0, requestsUsed: usage?.requests ?? 0 }
  }

  async assertActive() {
    const record = await storage(async () => (await this.user.get()).data() as UserRecord | undefined)
    activeUser(record)
    return record?.reportRevision ?? ''
  }

  async cachedAnalytics(revision: string, key: string, load: () => Promise<Analytics>) {
    let cache = analyticsCache.get(this.db)
    if (!cache) {
      cache = new Map()
      analyticsCache.set(this.db, cache)
    }
    const cacheKey = JSON.stringify([this.user.path, revision, key])
    const now = Date.now()
    const previous = cache.get(cacheKey)
    if (previous && previous.expires > now) return previous.value

    for (const [entryKey, entry] of cache) {
      if (entry.expires <= now) cache.delete(entryKey)
    }
    if (cache.size >= 32) {
      const oldest = cache.keys().next().value
      if (oldest !== undefined) cache.delete(oldest)
    }
    const value = load()
    cache.set(cacheKey, { expires: now + 60_000, value })
    try {
      return await value
    } catch (error) {
      if (cache.get(cacheKey)?.value === value) cache.delete(cacheKey)
      throw error
    }
  }

  async rateLimit(bucket: string, limit: number, seconds: number) {
    return this.transaction(async (tx) => {
      const ref = this.document('rateLimits', bucket)
      const [user, previous] = await tx.getAll(this.user, ref)
      if (user.get('deleting') && bucket === 'account') return true
      activeUser(user.data())
      const current = previous.data() as { count: number; reset: number } | undefined
      const now = Date.now()
      const fresh = !current || current.reset <= now
      const count = fresh ? 0 : current.count
      if (count >= limit) return false
      tx.set(ref, { count: count + 1, reset: fresh ? now + seconds * 1000 : current.reset })
      return true
    })
  }

  async claim(key: string, id: string | null, type: string, fingerprint: string): Promise<OperationClaim> {
    return this.transaction(async (tx) => {
      const ref = this.operation(key)
      const [user, previous] = await tx.getAll(this.user, ref)
      activeUser(user.data())
      const current = previous.data() as OperationRecord | undefined
      if (current && (current.fingerprint !== fingerprint || current.sessionId !== id || current.type !== type)) return { status: 'conflict' }
      if (current?.status === 'finished') return { status: 'finished' }
      const now = Date.now()
      if (current?.status === 'claimed' && current.expires > now) return { status: 'busy' }
      const token = randomUUID()
      tx.set(ref, { status: 'claimed', sessionId: id, type, fingerprint, token, expires: now + leaseMs } satisfies OperationRecord)
      return { status: 'claimed', lease: token }
    })
  }

  async finish(key: string, lease: string, completed: boolean) {
    await this.transaction(async (tx) => {
      const ref = this.operation(key)
      const [user, previous] = await tx.getAll(this.user, ref)
      const current = previous.data() as OperationRecord | undefined
      if (user.get('deleting') || current?.status !== 'claimed' || current.token !== lease) return
      if (current.type === 'session_mutex') tx.delete(ref)
      else tx.update(ref, { status: completed ? 'finished' : 'pending', token: null, expires: 0 })
    })
  }

  async loadAccount(defaultName: string) {
    const user = await storage(async () => (await this.user.get()).data() as UserRecord | undefined)
    activeUser(user)
    return {
      profile: profileSchema.parse({ ...defaultProfile(defaultName), ...user?.profile }),
      settings: settingsSchema.parse({ ...defaultSettings, ...user?.settings }),
    }
  }

  async saveProfile(profile: Profile) {
    await this.transaction(async (tx) => {
      activeUser((await tx.get(this.user)).data())
      tx.set(this.user, { profile }, { mergeFields: ['profile'] })
    })
    return profile
  }

  async saveSettings(settings: Settings) {
    await this.transaction(async (tx) => {
      activeUser((await tx.get(this.user)).data())
      tx.set(this.user, { settings }, { mergeFields: ['settings'] })
    })
    return settings
  }

  async deleteAccount() {
    await this.transaction(async (tx) => {
      await tx.get(this.user)
      tx.set(this.user, { deleting: true })
    })
    await storage(async () => {
      for (const collection of childCollections) await this.db.recursiveDelete(this.user.collection(collection))
    })
  }
}
