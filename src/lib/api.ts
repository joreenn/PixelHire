import { signOut } from 'firebase/auth'
import { firebaseAuth, firebaseErrorCode, firebaseErrorMessage } from './firebase'

export class ApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly code?: string) {
    super(message)
    this.name = 'ApiError'
  }
}

let requestAccount: { uid: string; controller: AbortController } | null = null

export function setRequestAccount(uid: string | null) {
  if ((requestAccount?.uid ?? null) === uid) return
  requestAccount?.controller.abort()
  requestAccount = uid ? { uid, controller: new AbortController() } : null
}

export async function api<T>(path: string, options: {
  method?: string
  body?: unknown
  idempotencyKey?: string
  signal?: AbortSignal
} = {}): Promise<T> {
  const auth = path === '/health' ? null : firebaseAuth
  const user = auth?.currentUser
  const account = auth ? requestAccount : null
  const accountSignal = account?.controller.signal
  const signal = options.signal && accountSignal ? AbortSignal.any([options.signal, accountSignal]) : options.signal ?? accountSignal
  function requireCurrentAccount() {
    signal?.throwIfAborted()
    if (auth && (!user || account?.uid !== user.uid || auth.currentUser !== user)) {
      throw new ApiError('Your session changed. Sign in again to continue.', 401)
    }
  }

  requireCurrentAccount()
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (user) {
    try {
      headers.Authorization = `Bearer ${await user.getIdToken()}`
    } catch (cause) {
      requireCurrentAccount()
      const expired = ['auth/user-token-expired', 'auth/invalid-user-token', 'auth/user-disabled'].includes(firebaseErrorCode(cause))
      if (expired && auth?.currentUser === user) await signOut(auth).catch(() => undefined)
      throw new ApiError(firebaseErrorMessage(cause, 'Could not verify your session. Try again.'), expired ? 401 : 0)
    }
    requireCurrentAccount()
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey
  const response = await fetch(`/api${path}`, {
    method: options.method,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal,
    headers,
    referrerPolicy: 'no-referrer',
  }).catch((cause: unknown) => {
    requireCurrentAccount()
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw new ApiError('Could not reach PixelHire. Check your connection, then try again.', 0)
  })
  requireCurrentAccount()
  if (response.status === 204) return undefined as T
  const payload = await response.json().catch(() => null)
  requireCurrentAccount()
  if (!response.ok) {
    if (auth && user && response.status === 401 && payload?.error?.code === 'invalid_session') {
      await signOut(auth).catch(() => undefined)
    }
    const code = payload?.error?.code
    throw new ApiError(payload?.error?.message || payload?.message || 'That request could not be completed. Try again.',
      response.status, typeof code === 'string' ? code : undefined)
  }
  if (payload === null) throw new ApiError('PixelHire returned an unreadable response. Try again.', 502)
  return (payload?.data ?? payload) as T
}
