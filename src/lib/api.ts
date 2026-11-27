import { signOut } from 'firebase/auth'
import { firebaseAuth, firebaseErrorCode, firebaseErrorMessage } from './firebase'

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function api<T>(path: string, options: {
  method?: string
  body?: unknown
  idempotencyKey?: string
  signal?: AbortSignal
} = {}): Promise<T> {
  const user = path === '/health' ? null : firebaseAuth?.currentUser
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (user) {
    try {
      headers.Authorization = `Bearer ${await user.getIdToken()}`
    } catch (cause) {
      const expired = ['auth/user-token-expired', 'auth/invalid-user-token', 'auth/user-disabled'].includes(firebaseErrorCode(cause))
      if (expired && firebaseAuth?.currentUser?.uid === user.uid) await signOut(firebaseAuth).catch(() => undefined)
      throw new ApiError(firebaseErrorMessage(cause, 'Could not verify your session. Try again.'), expired ? 401 : 0)
    }
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey
  const response = await fetch(`/api${path}`, {
    method: options.method,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
    headers,
    referrerPolicy: 'no-referrer',
  }).catch((cause: unknown) => {
    if (options.signal?.aborted) throw cause
    throw new ApiError('Could not reach PixelHire. Check your connection, then try again.', 0)
  })
  if (response.status === 204) return undefined as T
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    if (user && response.status === 401 && payload?.error?.code === 'invalid_session' && firebaseAuth?.currentUser?.uid === user.uid) {
      await signOut(firebaseAuth).catch(() => undefined)
    }
    throw new ApiError(payload?.error?.message || payload?.message || 'That request could not be completed. Try again.', response.status)
  }
  if (payload === null) throw new ApiError('PixelHire returned an unreadable response. Try again.', 502)
  return (payload?.data ?? payload) as T
}
