import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import type { Firestore } from 'firebase-admin/firestore'
import { interviewConfigSchema, type InterviewSession, type Question } from '../../shared/contracts.ts'
import { FirestoreRepository } from '../../server/firestoreRepository.ts'
import { ApiError } from '../../server/http.ts'
import type { OperationLease } from '../../server/persistence.ts'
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
    await first.saveAnswer(starts[0].id, {
      id: randomUUID(), questionId: opening.id, text: 'I enjoy collections work.', method: 'text', durationSeconds: 1, wordCount: 4, skipped: false,
    }, lockA)
    await first.saveQuestion(starts[0].id, next, opening.id, lockA)
    const advanced = await first.session(starts[0].id)
    assert.equal(advanced?.questions[1].id, next.id)
    assert.equal(advanced?.session.currentQuestionNumber, 2, 'Question creation must persist the current question number in the same transaction')

    const projectLimit = (Number(originalProject.get('requests')) || 0) + 1
    const limits = { session: 1, user: 1, project: projectLimit }
    const quotaA = first.reserveAI(starts[0].id, limits, lockA)
    const quotaC = second.reserveAI(starts[2].id, limits, lockC)
    const usageKeys = [randomUUID(), randomUUID()]
    const attempts = await Promise.all([quotaA.reserve(usageKeys[0], 'question', 'test'), quotaC.reserve(usageKeys[1], 'question', 'test')])
    changedProject = attempts.some(Boolean)
    assert.equal(attempts.filter(Boolean).length, 1)
    const winningQuota = attempts[0] ? quotaA : quotaC
    const winningUser = attempts[0] ? first : second
    await winningQuota.finish(usageKeys[attempts[0] ? 0 : 1], 'success', 12, 6)
    assert.equal(await winningQuota.reserve(randomUUID(), 'question', 'test'), false)
    assert.equal((await winningUser.getUsage()).requestsUsed, 1)
    assert.equal((await projectDay.get()).get('requests'), projectLimit)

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
