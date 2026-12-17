import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore'
import { interviewConfigSchema, type InterviewSession, type Question } from '../../shared/contracts.ts'
import { FirestoreRepository, reportReadLimits, reportReadPeriod } from '../../server/firestoreRepository.ts'
import { ApiError } from '../../server/http.ts'
import { decodeHistoryCursor, type OperationLease } from '../../server/persistence.ts'
import { practiceIdleLimitSeconds } from '../../server/practiceTime.ts'
import { planQuestions } from '../../server/questions.ts'

async function claim(repo: FirestoreRepository, key: string, id: string, type: 'session_mutex' | 'start'): Promise<OperationLease> {
  const result = await repo.claim(key, id, type, id)
  assert.equal(result.status, 'claimed')
  return { key, token: result.lease }
}

function session(id: string): InterviewSession {
  const config = interviewConfigSchema.parse({ customCareer: 'Conservation', customPosition: 'Textile Conservator' })
  return {
    id, careerField: 'Conservation', jobPosition: 'Textile Conservator', competencies: [], config,
    plannedCategories: planQuestions(config), currentQuestionNumber: 1, status: 'in-progress', startedAt: new Date().toISOString(),
    completedAt: null, durationSeconds: 0,
  }
}

async function verifyReportReadLimits(db: Firestore, ownerId: string, otherId: string) {
  const project = db.doc('projectDailyUsage/report-reads')
  const original = await project.get()
  const account = db.doc(`users/${ownerId}/rateLimits/report-reads`)
  const separateClient = initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID }, `report-test-${randomUUID()}`)
  try {
    const owner = new FirestoreRepository(db, ownerId)
    const other = new FirestoreRepository(getFirestore(separateClient), otherId)
    assert.equal((await other.readHistory(1)).entries.length, 1)

    const { day } = reportReadPeriod()
    await account.set({ day, reads: reportReadLimits.account - 6 })
    const limited = { status: 429, code: 'report_read_limit' }
    await assert.rejects(owner.readHistory(1, { basis: 'completion', from: '2026-12-03T00:00:00.000Z' }), limited)
    assert.equal((await account.get()).get('reads'), reportReadLimits.account - 6, 'Rejected reports do not reserve any reads')

    await project.set({ day, reads: reportReadLimits.project - 6 })
    const attempts = await Promise.allSettled([owner.readHistory(1), other.readHistory(1)])
    assert.equal(attempts.filter((attempt) => attempt.status === 'fulfilled').length, 1, 'Separate clients share the same project budget')
    const rejected = attempts.find((attempt) => attempt.status === 'rejected')
    assert.ok(rejected?.reason instanceof ApiError)
    assert.equal(rejected.reason.code, limited.code)
    assert.ok(rejected.reason.retryAfter && rejected.reason.retryAfter > 0)
    assert.equal((await project.get()).get('reads'), reportReadLimits.project)
  } finally {
    try {
      if (original.exists) await project.set(original.data() ?? {})
      else await project.delete()
    } finally {
      await deleteApp(separateClient)
    }
  }
}

export async function verifyFirestoreTransactions(db: Firestore) {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^(?:127\.0\.0\.1|localhost):\d+$/)
  const uidA = randomUUID()
  const uidB = randomUUID()
  const first = new FirestoreRepository(db, uidA)
  const second = new FirestoreRepository(db, uidB)
  const starts = [session(randomUUID()), session(randomUUID()), session(randomUUID())]
  const firstStartKey = `start:${randomUUID()}`
  const projectDay = db.collection('projectDailyUsage').doc(new Date().toISOString().slice(0, 10))
  const originalProject = await projectDay.get()
  let changedProject = false

  try {
    const startA = await claim(first, firstStartKey, starts[0].id, 'start')
    const startB = await claim(first, `start:${randomUUID()}`, starts[1].id, 'start')
    const startC = await claim(second, `start:${randomUUID()}`, starts[2].id, 'start')
    const reserved = await Promise.all([
      first.reserveInterview(starts[0].id, 1, startA),
      first.reserveInterview(starts[1].id, 1, startB),
    ])
    assert.equal(reserved.filter(Boolean).length, 1)
    assert.equal(await first.reserveInterview(starts[reserved[0] ? 0 : 1].id, 1, reserved[0] ? startA : startB), true)
    assert.deepEqual(await first.getUsage(), { interviewsUsed: 1, requestsUsed: 0 })

    await first.create(starts[0], startA)
    await second.create(starts[2], startC)
    await first.finish(startA.key, startA.token, true)
    assert.equal(await second.owns(starts[0].id), false)
    const lockA = await claim(first, `session:${starts[0].id}`, starts[0].id, 'session_mutex')
    const lockC = await claim(second, `session:${starts[2].id}`, starts[2].id, 'session_mutex')
    const opening: Question = {
      id: randomUUID(), number: 1, text: 'What drew you to this role?', category: starts[0].plannedCategories[0],
      competency: null, difficulty: 'intermediate', acknowledgment: null, isFollowUp: false, source: 'bank',
    }
    const next: Question = { ...opening, id: randomUUID(), number: 2, text: 'How would you document the condition of an item?', category: starts[0].plannedCategories[1] }
    await first.saveQuestion(starts[0].id, opening, null, lockA)
    const inactiveSince = new Date(Date.now() - 12 * 3_600_000).toISOString()
    await db.doc(`users/${uidA}/interviews/${starts[0].id}`).update({ activeSince: inactiveSince })
    await first.saveAnswer(starts[0].id, {
      id: randomUUID(), questionId: opening.id, text: 'I enjoy collections work.', method: 'text', durationSeconds: 1, wordCount: 4, skipped: false,
    }, lockA)
    await first.saveQuestion(starts[0].id, next, opening.id, lockA)
    const advanced = await first.session(starts[0].id)
    assert.equal(advanced?.session.durationSeconds, practiceIdleLimitSeconds)
    assert.notEqual(advanced?.activeSince, inactiveSince, 'Saving an answer starts a new active interval atomically')
    assert.equal(advanced?.questions[1].id, next.id)
    assert.equal(advanced?.session.currentQuestionNumber, 2, 'Question creation must persist the current question number in the same transaction')

    const projectLimit = (Number(originalProject.get('requests')) || 0) + 1
    const limits = { questions: 1, evaluation: 2, user: 1, project: projectLimit }
    const quotaA = first.reserveAI(starts[0].id, limits, lockA)
    const quotaC = second.reserveAI(starts[2].id, limits, lockC)
    const usageKeys = [randomUUID(), randomUUID()]
    const attempts = await Promise.all([quotaA.reserve(usageKeys[0], 'question', 'test'), quotaC.reserve(usageKeys[1], 'question', 'test')])
    const winner = attempts.findIndex((attempt) => attempt.status === 'available')
    changedProject = winner >= 0
    assert.equal(attempts.filter((attempt) => attempt.status === 'available').length, 1)
    const blocked = attempts[1 - winner]
    assert.equal(blocked.status, 'daily-limit')
    const tomorrow = new Date(`${projectDay.id}T00:00:00Z`)
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
    assert.equal(blocked.resetsAt, tomorrow.toISOString())
    const winningQuota = winner === 0 ? quotaA : quotaC
    const winningUser = winner === 0 ? first : second
    await winningQuota.finish(usageKeys[winner], 'success', 12, 6)
    assert.deepEqual(await winningQuota.reserve(randomUUID(), 'question', 'test'), { status: 'session-limit' })
    assert.equal((await winningUser.getUsage()).requestsUsed, 1)
    assert.equal((await projectDay.get()).get('requests'), projectLimit)

    const winningSession = winner === 0 ? starts[0] : starts[2]
    const expandedLimits = { ...limits, user: 10, project: projectLimit + 5 }
    const evaluationQuota = winningUser.reserveAI(winningSession.id, expandedLimits, winner === 0 ? lockA : lockC)
    assert.deepEqual(await winningUser.evaluationQuota(winningSession.id, expandedLimits), { status: 'available' })
    assert.deepEqual(await evaluationQuota.reserve(randomUUID(), 'evaluation', 'test'), { status: 'available' })
    assert.deepEqual(await evaluationQuota.reserve(randomUUID(), 'evaluation', 'test'), { status: 'available' })
    assert.deepEqual(await evaluationQuota.reserve(randomUUID(), 'evaluation', 'test'), { status: 'session-limit' })
    assert.deepEqual(await winningUser.evaluationQuota(winningSession.id, expandedLimits), { status: 'session-limit' })

    await first.create(starts[1], startB)
    const stable = { startedAt: '2026-12-03T08:00:00.000Z', completedAt: '2026-12-04T08:00:00.000Z' }
    await db.doc(`users/${uidA}/interviews/${starts[0].id}`).update({ 'session.startedAt': stable.startedAt, 'session.completedAt': stable.completedAt })
    await db.doc(`users/${uidA}/interviews/${starts[1].id}`).update({ 'session.startedAt': stable.startedAt })
    const latest = await first.readHistoryPage({ page: 1, pageSize: 1, sort: 'newest' })
    assert.equal(latest.total, 2)
    assert.equal(latest.items.length, 1)
    assert.ok(latest.nextCursor)
    const cursor = decodeHistoryCursor(latest.nextCursor, 'newest')
    assert.ok(cursor)
    const nextPage = await first.readHistoryPage({ page: 2, pageSize: 1, sort: 'newest', cursor })
    assert.equal(nextPage.total, 2)
    assert.equal(nextPage.nextCursor, undefined)
    assert.deepEqual([...latest.items, ...nextPage.items].map(({ session: record }) => record.id), [starts[0].id, starts[1].id].sort().reverse())
    assert.equal((await first.readHistory(1)).truncated, true)
    const dateWindow = { from: '2026-12-04T00:00:00.000Z', before: '2026-12-05T00:00:00.000Z' }
    const narrowed = await first.readHistory(1, { ...dateWindow, basis: 'completion' })
    assert.equal(narrowed.truncated, false)
    assert.deepEqual(narrowed.entries.map(({ item }) => item.session.id), [starts[0].id])
    assert.deepEqual(await first.readHistory(1, { ...dateWindow, basis: 'startedAt' }), { entries: [], truncated: false })

    const legacyId = starts[1].id
    await db.doc(`users/${uidA}/interviews/${legacyId}`).update({
      aiRequestCount: 1, aiQuestionRequestCount: FieldValue.delete(), aiEvaluationRequestCount: FieldValue.delete(),
    })
    await db.doc(`users/${uidA}/aiRequests/${randomUUID()}`).set({ sessionId: legacyId, type: 'question' })
    const legacyLock = await claim(first, `session:${legacyId}`, legacyId, 'session_mutex')
    const legacyQuota = first.reserveAI(legacyId, expandedLimits, legacyLock)
    assert.deepEqual(await legacyQuota.reserve(randomUUID(), 'question', 'test'), { status: 'session-limit' })
    assert.deepEqual(await legacyQuota.reserve(randomUUID(), 'evaluation', 'test'), { status: 'available' })

    const lockHash = createHash('sha256').update(lockA.key).digest('hex')
    await db.doc(`users/${uidA}/operations/${lockHash}`).update({ expires: 0 })
    const replacement = await claim(first, lockA.key, starts[0].id, 'session_mutex')
    const paused = { ...starts[0], status: 'paused' as const }
    await assert.rejects(first.update(paused, null, lockA), (error) => error instanceof ApiError && error.code === 'operation_expired')
    await first.update(paused, null, replacement)
    assert.equal((await first.session(paused.id))?.session.status, 'paused')
    assert.equal(await first.remove(paused.id, replacement), true)
    assert.equal(await first.session(paused.id), null)
    assert.equal((await first.claim(startA.key, paused.id, 'start', paused.id)).status, 'finished')
    assert.equal((await first.readHistoryPage({ page: 1, pageSize: 1, sort: 'newest' })).total, 1)
    await verifyReportReadLimits(db, uidA, uidB)

    await second.deleteAccount()
    await assert.rejects(second.update(starts[2], null, lockC), (error) => error instanceof ApiError && error.code === 'account_deleted')
    assert.equal(await second.session(starts[2].id), null)
  } finally {
    try {
      if (changedProject) {
        if (originalProject.exists) await projectDay.set(originalProject.data() ?? {})
        else await projectDay.delete()
      }
    } finally {
      await Promise.all([db.recursiveDelete(db.doc(`users/${uidA}`)), db.recursiveDelete(db.doc(`users/${uidB}`))])
    }
  }
}
