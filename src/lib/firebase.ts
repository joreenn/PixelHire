import { getApps, initializeApp } from 'firebase/app'
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check'
import {
  browserLocalPersistence, browserSessionPersistence, connectAuthEmulator, getAuth, indexedDBLocalPersistence, initializeAuth,
} from 'firebase/auth'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
}

function initializeFirebase() {
  if (import.meta.env.MODE === 'demo' || !Object.values(config).every(Boolean)) return null
  let emulatorOrigin: string | undefined
  const emulator = import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL as string | undefined
  if (import.meta.env.DEV && emulator) {
    try {
      const url = new URL(emulator)
      if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.username || url.password) return null
      emulatorOrigin = url.origin
    } catch {
      return null
    }
  }
  const existing = getApps().find(app => app.name === 'pixelhire')
  if (existing) return getAuth(existing)
  const app = initializeApp(config, 'pixelhire')
  const siteKey = (import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY as string | undefined)?.trim()
  if (!emulatorOrigin && siteKey) {
    initializeAppCheck(app, { provider: new ReCaptchaV3Provider(siteKey), isTokenAutoRefreshEnabled: true })
  }
  const auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
  })
  if (emulatorOrigin) connectAuthEmulator(auth, emulatorOrigin, { disableWarnings: true })
  return auth
}

export const firebaseAuth = initializeFirebase()
export const emailActionSettings = () => ({ url: new URL('/login', window.location.origin).href, handleCodeInApp: false })

export function firebaseErrorCode(cause: unknown) {
  if (cause && typeof cause === 'object' && 'code' in cause && typeof cause.code === 'string') return cause.code
  return ''
}

const messages: Record<string, string> = {
  'auth/invalid-credential': 'The email or password is incorrect.',
  'auth/invalid-login-credentials': 'The email or password is incorrect.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/wrong-password': 'The email or password is incorrect.',
  'auth/user-not-found': 'The email or password is incorrect.',
  'auth/weak-password': 'Use a stronger password that meets the account requirements.',
  'auth/password-does-not-meet-requirements': 'Use a stronger password that meets the account requirements.',
  'auth/network-request-failed': 'Could not reach the account service. Check your connection and try again.',
  'auth/too-many-requests': 'Too many attempts. Wait a little before trying again.',
  'auth/operation-not-allowed': 'Email and password sign-in is unavailable.',
  'auth/unauthorized-domain': 'The account service is unavailable from this address.',
  'auth/unauthorized-continue-uri': 'This address is unavailable for account emails.',
  'auth/invalid-action-code': 'This link is invalid or has already been used.',
  'auth/expired-action-code': 'This link has expired. Request a new one.',
  'auth/user-disabled': 'This account is unavailable.',
  'auth/user-mismatch': 'Enter the password for the account you signed in with.',
  'auth/requires-recent-login': 'Sign in again to complete this account change.',
  'auth/user-token-expired': 'Your session expired. Sign in again.',
  'auth/invalid-user-token': 'Your session expired. Sign in again.',
}

export function firebaseErrorMessage(cause: unknown, fallback = 'The account request could not be completed. Try again.') {
  return messages[firebaseErrorCode(cause)] ?? fallback
}
