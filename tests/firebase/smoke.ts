import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { deleteApp, initializeApp } from 'firebase/app'
import {
  applyActionCode, confirmPasswordReset, connectAuthEmulator, createUserWithEmailAndPassword, getAuth,
  sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, updateProfile,
} from 'firebase/auth'
import type { Profile, Settings } from '../../shared/account.ts'
import type { Analytics, CareerField, HistoryPage, InterviewDetail, JobPosition } from '../../shared/contracts.ts'
import { firebaseServices } from '../../server/config.ts'
import { fetchHandler } from '../../server/handler.ts'
import { seedFirestore } from '../../scripts/seed-firestore.ts'
import { verifyFirestoreTransactions } from './transactions.ts'

const projectId = 'demo-pixelhire'
const authHost = 'http://127.0.0.1:9099'
const databaseHost = 'http://127.0.0.1:8080'
assert.equal(process.env.FIREBASE_PROJECT_ID, projectId)
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, new URL(authHost).host)
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, new URL(databaseHost).host)

const clientApp = initializeApp({ apiKey: 'pixelhire-emulator-key', projectId }, 'pixelhire-smoke')
const client = getAuth(clientApp)
connectAuthEmulator(client, authHost, { disableWarnings: true })
const { db, auth: admin } = firebaseServices()
const createdUsers: string[] = []

function api(path: string, token?: string, method = 'GET', body?: unknown, requestKey?: string) {
  const headers = new Headers()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (requestKey) headers.set('Idempotency-Key', requestKey)
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  return fetchHandler(new Request(`http://127.0.0.1:5173/api${path}`, {
    headers, method, body: body === undefined ? undefined : JSON.stringify(body),
  }))
}

async function read<T>(response: Response, code = 200) {
  assert.equal(response.status, code, `Expected HTTP ${code}, received ${response.status} for the emulator smoke request`)
  return await response.json() as T
}

async function emailCode(email: string, type: string) {
  const response = await fetch(`${authHost}/emulator/v1/projects/${projectId}/oobCodes`)
  assert.ok(response.ok, 'Could not read Firebase Auth emulator verification messages')
  const { oobCodes } = await response.json() as { oobCodes: { email: string; requestType: string; oobCode: string }[] }
  const code = oobCodes.reverse().find(item => item.email === email && item.requestType === type)?.oobCode
  assert.ok(code, `Firebase Auth emulator did not issue the expected ${type} code`)
  return code
}

async function register(name: string) {
  const email = `pixelhire-${randomUUID()}@example.test`
  const password = 'PixelHire-Emulator-Password-45!'
  const { user } = await createUserWithEmailAndPassword(client, email, password)
  createdUsers.push(user.uid)
  await updateProfile(user, { displayName: name })
  assert.equal((await api('/account', await user.getIdToken(true))).status, 403)
  await sendEmailVerification(user)
  await applyActionCode(client, await emailCode(email, 'VERIFY_EMAIL'))
  await user.reload()
  assert.ok(user.emailVerified)
  return { uid: user.uid, email, token: await user.getIdToken(true) }
}

try {
  assert.deepEqual(await seedFirestore(db), { fields: 16, positions: 122, questions: 2707 })
  assert.equal((await api('/careers')).status, 401)

  const first = await register('Practice Owner')
  const second = await register('Practice Friend')
  await sendPasswordResetEmail(client, second.email)
  await confirmPasswordReset(client, await emailCode(second.email, 'PASSWORD_RESET'), 'Updated-Emulator-Password-76!')
  const newSignIn = await signInWithEmailAndPassword(client, second.email, 'Updated-Emulator-Password-76!')
  const secondToken = await newSignIn.user.getIdToken(true)
  assert.equal(newSignIn.user.uid, second.uid)

  const account = await read<{ profile: Profile; settings: Settings }>(await api('/account', first.token))
  assert.equal(account.profile.full_name, 'Practice Owner')
  const fields = await read<CareerField[]>(await api('/careers', first.token))
  const field = fields.find(entry => entry.name === 'Healthcare and Medical Sciences')
  assert.ok(field)
  const positions = await read<JobPosition[]>(await api(`/careers/${field.id}/positions`, first.token))
  const position = positions.find(entry => entry.name === 'Medical Technologist')
  assert.ok(position)
  const limits = db.collection(`users/${first.uid}/rateLimits`)
  assert.equal((await limits.get()).empty, true, 'Authenticated GETs should not write Firestore rate counters')

  const updates = {
    ...account.profile, full_name: 'Updated Owner',
    preferred_career_field_id: field.id, preferred_job_position_id: position.id,
  }
  const saved = await read<Profile>(await api('/account/profile', first.token, 'PATCH', updates))
  assert.equal(saved.full_name, 'Updated Owner')
  assert.equal((await limits.doc('write').get()).get('count'), 1, 'Authenticated writes should retain durable rate limits')
  const prefs = await read<Settings>(await api('/account/settings', first.token, 'PATCH', {
    ...account.settings, preferred_interviewer: 'sarah',
  }))
  assert.equal(prefs.preferred_interviewer, 'sarah')
  const otherAccount = await read<{ profile: Profile; settings: Settings }>(await api('/account', secondToken))
  assert.equal(otherAccount.profile.full_name, 'Practice Friend')

  const startKey = randomUUID()
  const analyticsPath = '/analytics?timezone=UTC&status=in-progress'
  assert.equal((await read<Analytics>(await api(analyticsPath, first.token))).total, 0)
  const input = { careerFieldId: field.id, jobPositionId: position.id, mode: 'basic', interviewType: 'technical', interviewer: 'sarah' }
  const practice = await read<InterviewDetail>(await api('/interviews/start', first.token, 'POST', input, startKey), 201)
  const id = practice.session.id
  assert.equal(practice.session.jobPosition, 'Medical Technologist')
  assert.equal(practice.questions[0].source, 'bank')
  assert.equal(practice.questions[0].category, 'technical')
  const replay = await read<InterviewDetail>(await api('/interviews/start', first.token, 'POST', input, startKey), 201)
  assert.equal(replay.session.id, id)
  assert.equal((await api(`/interviews/${id}`, secondToken)).status, 404)
  const friendHistory = await read<HistoryPage>(await api('/interviews', secondToken))
  assert.deepEqual(friendHistory.items, [])
  const analytics = await read<Analytics>(await api(analyticsPath, first.token))
  assert.equal(analytics.total, 1, 'Starting an interview invalidates cached analytics for the owner')
  const reportBudget = limits.doc('report-reads')
  const reads = (await reportBudget.get()).get('reads')
  assert.ok(reads > 0)
  assert.deepEqual(await read<Analytics>(await api('/analytics?status=in-progress&timezone=UTC', first.token)), analytics)
  assert.equal((await reportBudget.get()).get('reads'), reads, 'Equivalent analytics requests reuse the cached report')
  assert.equal((await read<Analytics>(await api(analyticsPath, secondToken))).total, 0, 'Analytics are isolated by account')

  const rawDocument = await fetch(`${databaseHost}/v1/projects/${projectId}/databases/(default)/documents/users/${first.uid}/interviews/${id}`, {
    headers: { Authorization: `Bearer ${first.token}` },
  })
  assert.equal(rawDocument.status, 403, 'Firestore rules must deny direct browser document reads')

  const path = `/interviews/${id}`
  const answer = { questionId: practice.questions[0].id, text: 'I would document the issue and consult the laboratory quality lead.', method: 'text' }
  const advanced = await read<InterviewDetail>(await api(`${path}/answer`, first.token, 'POST', answer))
  assert.equal(advanced.answers.length, 1)
  const answerReplay = await read<InterviewDetail>(await api(`${path}/answer`, first.token, 'POST', answer))
  assert.equal(answerReplay.answers.length, 1)
  const report = await read<InterviewDetail>(await api(`${path}/complete`, first.token, 'POST', { early: true }))
  assert.equal(report.evaluation?.statistics.answered, 1)
  assert.equal(report.evaluation?.overallScore, null)
  const savedReport = await db.doc(`users/${first.uid}/interviews/${id}`).get()
  assert.equal(savedReport.get('session.status'), 'incomplete')
  assert.equal(savedReport.get('evaluation.statistics.answered'), 1)
  assert.equal((await read<HistoryPage>(await api('/interviews', first.token))).total, 1)
  assert.equal((await read<Analytics>(await api(analyticsPath, first.token))).total, 0, 'Closing an interview invalidates filtered analytics')

  assert.equal((await api('/account', first.token, 'DELETE', { confirmation: 'DELETE' })).status, 200)
  assert.equal((await api('/account', first.token)).status, 401)
  assert.equal((await db.doc(`users/${first.uid}/interviews/${id}`).get()).exists, false)
  await verifyFirestoreTransactions(db)
  console.log('Firebase emulator smoke passed: sign-up, email verification, reset, account settings, catalog, interview persistence, ownership, rules, and deletion.')
} finally {
  for (const uid of createdUsers) {
    await Promise.allSettled([admin.deleteUser(uid), db.recursiveDelete(db.doc(`users/${uid}`))])
  }
  await deleteApp(clientApp)
  await db.terminate()
}
