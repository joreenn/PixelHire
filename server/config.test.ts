import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { config, firebaseServices } from './config.ts'

const sdk = vi.hoisted(() => ({
  getApps: vi.fn(),
  initializeApp: vi.fn(),
  cert: vi.fn(),
  getAuth: vi.fn(),
  getFirestore: vi.fn(),
}))

vi.mock('firebase-admin/app', () => ({
  cert: sdk.cert, getApps: sdk.getApps, initializeApp: sdk.initializeApp,
}))
vi.mock('firebase-admin/auth', () => ({ getAuth: sdk.getAuth }))
vi.mock('firebase-admin/firestore', () => ({ getFirestore: sdk.getFirestore }))

function enableEmulators() {
  vi.stubEnv('FIREBASE_PROJECT_ID', 'demo-pixelhire')
  vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', '127.0.0.1:9099')
  vi.stubEnv('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080')
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('NODE_ENV', 'test')
  vi.stubEnv('VERCEL', '')
  vi.stubEnv('PIXELHIRE_DEMO', '')
  vi.stubEnv('FIREBASE_PROJECT_ID', '')
  vi.stubEnv('FIREBASE_CLIENT_EMAIL', '')
  vi.stubEnv('FIREBASE_PRIVATE_KEY', '')
  vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', '')
  vi.stubEnv('FIRESTORE_EMULATOR_HOST', '')
  vi.stubEnv('GEMINI_API_KEY', '')
  vi.stubEnv('GEMINI_MODEL', '')
  sdk.getApps.mockReturnValue([])
})

afterEach(() => vi.unstubAllEnvs())

describe('practice configuration', () => {
  it('keeps Gemini disabled on the hosted runtime with older Gemini settings present', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('VERCEL', '1')
    vi.stubEnv('GEMINI_API_KEY', 'unused-test-key')
    vi.stubEnv('GEMINI_MODEL', 'test-model')
    expect(config()).toMatchObject({ demo: false, firebaseEmulators: false, gemini: null })
  })

  it('configures a separate bounded evaluation request allowance', () => {
    vi.stubEnv('MAX_AI_REQUESTS_PER_SESSION', '16')
    vi.stubEnv('MAX_AI_EVALUATION_REQUESTS_PER_SESSION', '3')
    expect(config()).toMatchObject({ aiPerSession: 16, aiEvaluationPerSession: 3 })
    vi.stubEnv('MAX_AI_EVALUATION_REQUESTS_PER_SESSION', '0')
    expect(() => config()).toThrow('The server configuration needs attention.')
  })
})

describe('Firebase Admin configuration', () => {
  it('requires the hosted service identity and normalizes escaped and actual line breaks', () => {
    vi.stubEnv('FIREBASE_PROJECT_ID', 'pixelhire-app')
    expect(() => firebaseServices()).toThrow('The Firebase service credentials are not configured.')
    expect(sdk.initializeApp).not.toHaveBeenCalled()
    vi.stubEnv('FIREBASE_CLIENT_EMAIL', 'server@pixelhire-app.iam.gserviceaccount.com')
    vi.stubEnv('FIREBASE_PRIVATE_KEY', '  first\\r\\nsecond\\nthird\r\nfourth  ')
    const credential = {}
    const app = {}
    const auth = {}
    const db = {}
    sdk.cert.mockReturnValue(credential)
    sdk.initializeApp.mockReturnValue(app)
    sdk.getAuth.mockReturnValue(auth)
    sdk.getFirestore.mockReturnValue(db)
    expect(firebaseServices()).toEqual({ auth, db, projectId: 'pixelhire-app' })
    expect(sdk.cert).toHaveBeenCalledWith({
      projectId: 'pixelhire-app', clientEmail: 'server@pixelhire-app.iam.gserviceaccount.com',
      privateKey: 'first\nsecond\nthird\nfourth',
    })
    expect(sdk.initializeApp).toHaveBeenCalledWith({ projectId: 'pixelhire-app', credential }, 'pixelhire-hosted-pixelhire-app')
    expect(sdk.getAuth).toHaveBeenCalledWith(app)
    expect(sdk.getFirestore).toHaveBeenCalledWith(app)
  })

  it('reuses a named Admin app in the same hosted project', () => {
    vi.stubEnv('FIREBASE_PROJECT_ID', 'pixelhire-app')
    vi.stubEnv('FIREBASE_CLIENT_EMAIL', 'server@pixelhire-app.iam.gserviceaccount.com')
    vi.stubEnv('FIREBASE_PRIVATE_KEY', 'test-only')
    const existing = { name: 'pixelhire-hosted-pixelhire-app' }
    sdk.getApps.mockReturnValue([existing])
    firebaseServices()
    expect(sdk.initializeApp).not.toHaveBeenCalled()
    expect(sdk.getAuth).toHaveBeenCalledWith(existing)
  })

  it('initializes credential-free Admin services only with a pair of local emulator endpoints', () => {
    enableEmulators()
    vi.stubEnv('GEMINI_API_KEY', 'hosted-key-configured-elsewhere')
    vi.stubEnv('GEMINI_MODEL', 'test-model')
    expect(config()).toMatchObject({ demo: false, firebaseEmulators: true, gemini: null })
    firebaseServices()
    expect(sdk.cert).not.toHaveBeenCalled()
    expect(sdk.initializeApp).toHaveBeenCalledWith({ projectId: 'demo-pixelhire' }, 'pixelhire-emulator-demo-pixelhire')
  })

  it.each([
    ['VERCEL', '1'],
    ['NODE_ENV', 'production'],
    ['FIREBASE_PROJECT_ID', 'pixelhire-hosted'],
    ['FIREBASE_AUTH_EMULATOR_HOST', ''],
    ['FIRESTORE_EMULATOR_HOST', ''],
    ['FIREBASE_AUTH_EMULATOR_HOST', 'http://127.0.0.1:9099'],
    ['FIRESTORE_EMULATOR_HOST', 'localhost:0'],
    ['FIRESTORE_EMULATOR_HOST', '127.0.0.1:65536'],
    ['FIRESTORE_EMULATOR_HOST', 'example.test:8080'],
  ] as const)('rejects an unsafe emulator configuration when %s is %s before Admin initialization', (key, value) => {
    enableEmulators()
    vi.stubEnv(key, value)
    expect(() => config()).toThrow('Firebase emulators require a local demo project and loopback endpoints.')
    expect(() => firebaseServices()).toThrow('Firebase emulators require a local demo project and loopback endpoints.')
    expect(sdk.getApps).not.toHaveBeenCalled()
    expect(sdk.initializeApp).not.toHaveBeenCalled()
  })
})
