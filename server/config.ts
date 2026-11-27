import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { ApiError } from './http.ts'

function limit(name: string, fallback: number, minimum: number, maximum: number) {
  const value = Number(process.env[name] ?? fallback)
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new ApiError(503, 'configuration_error', 'The server configuration needs attention.')
  }
  return value
}

function localRuntime() {
  return !process.env.VERCEL && process.env.NODE_ENV !== 'production'
}

function loopbackHost(value: string | undefined) {
  const endpoint = /^(?:localhost|127\.0\.0\.1|\[::1\]):(\d{1,5})$/.exec(value ?? '')
  return Boolean(endpoint && Number(endpoint[1]) >= 1 && Number(endpoint[1]) <= 65535)
}

function projectId() {
  const id = process.env.FIREBASE_PROJECT_ID?.trim() || ''
  if (!/^[a-z][a-z\d-]{4,28}[a-z\d]$/.test(id)) {
    throw new ApiError(503, 'configuration_error', 'The Firebase project is not configured.')
  }
  return id
}

function emulatorsEnabled() {
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
  const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST
  if (!authHost && !firestoreHost) return false
  if (!localRuntime() || !loopbackHost(authHost) || !loopbackHost(firestoreHost) || !projectId().startsWith('demo-')) {
    throw new ApiError(503, 'configuration_error', 'Firebase emulators require a local demo project and loopback endpoints.')
  }
  return true
}

export function config() {
  const firebaseEmulators = emulatorsEnabled()
  const demo = process.env.PIXELHIRE_DEMO === 'true' && localRuntime()
  const geminiKey = process.env.GEMINI_API_KEY?.trim() || ''
  const geminiModel = process.env.GEMINI_MODEL?.trim() || ''
  const gemini = !demo && !firebaseEmulators && geminiKey && /^[a-zA-Z0-9][a-zA-Z0-9.-]{1,99}$/.test(geminiModel)
    ? { key: geminiKey, model: geminiModel }
    : null

  return {
    demo,
    firebaseEmulators,
    gemini,
    interviewsPerDay: limit('MAX_DAILY_INTERVIEWS_PER_USER', 3, 1, 100),
    maxQuestions: limit('MAX_QUESTIONS_PER_INTERVIEW', 15, 5, 15),
    maxAnswerCharacters: limit('MAX_ANSWER_CHARACTERS', 5000, 1, 5000),
    aiPerSession: limit('MAX_AI_REQUESTS_PER_SESSION', 16, 1, 100),
    aiPerUser: limit('MAX_DAILY_AI_REQUESTS_PER_USER', 40, 1, 300),
    aiPerProject: limit('MAX_DAILY_PROJECT_AI_REQUESTS', 100, 1, 10000),
    aiTimeout: limit('AI_REQUEST_TIMEOUT_MS', 10000, 100, 20000),
    aiRetries: limit('AI_MAX_RETRIES', 1, 0, 1),
    appUrl: process.env.APP_URL?.trim(),
    timezone: process.env.DEFAULT_TIMEZONE?.trim() || 'Asia/Manila',
  }
}

export type ServerConfig = ReturnType<typeof config>

export function firebaseServices() {
  // The Auth SDK accepts unsigned emulator tokens when its host variable is set.
  // Validate both SDK environments before looking up or initializing the Admin app.
  const emulator = emulatorsEnabled()
  const id = projectId()
  const mode = emulator ? 'emulator' : 'hosted'
  const name = 'pixelhire-' + mode + '-' + id
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim() || ''
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\r\\n|\\n|\r\n?/g, '\n').trim() || ''
  if (!emulator && (!/^[^\s@]+@[^\s@]+$/.test(clientEmail) || !privateKey)) {
    throw new ApiError(503, 'configuration_error', 'The Firebase service credentials are not configured.')
  }
  try {
    const app = getApps().find((current) => current.name === name) ?? initializeApp({
      projectId: id,
      ...(emulator ? {} : { credential: cert({ projectId: id, clientEmail, privateKey }) }),
    }, name)
    return { auth: getAuth(app), db: getFirestore(app), projectId: id }
  } catch {
    throw new ApiError(503, 'configuration_error', 'The Firebase Admin service could not initialize.')
  }
}
