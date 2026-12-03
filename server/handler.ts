import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { profileSchema, settingsSchema } from '../shared/account.ts'
import { answerSchema, interviewConfigSchema } from '../shared/contracts.ts'
import { config, firebaseServices } from './config.ts'
import { DemoRepository } from './demo.ts'
import { FirestoreRepository } from './firestoreRepository.ts'
import { ApiError, checkOrigin, json, nodeAdapter, parse, readJson, respondError } from './http.ts'
import { Interviews } from './interviews.ts'
import { analytics, history } from './reporting.ts'

const pathId = z.uuid()
const idempotencyKey = z.string().min(8).max(100).regex(/^[a-zA-Z\d._:-]+$/)
const optionalDuration = z.number().int().min(0).max(86400).optional()
const skipSchema = z.object({ questionId: z.uuid(), durationSeconds: z.number().int().min(0).max(7200).default(0) })
const accountSchema = z.object({ confirmation: z.literal('DELETE') })
const completeSchema = z.object({ early: z.boolean().default(false), durationSeconds: optionalDuration })
const timingSchema = z.object({ durationSeconds: optionalDuration })
const demoId = '44eb355b-0346-4f84-a2ce-8b7b7dcce6f3'
const invalidTokenCodes = new Set([
  'auth/argument-error', 'auth/invalid-argument', 'auth/invalid-id-token', 'auth/id-token-expired',
  'auth/id-token-revoked', 'auth/user-disabled', 'auth/user-not-found',
])
const readLimits = new Map<string, number>()
const maxReadAccounts = 4_096
const readLimit = 160
let readWindow = 0

function allowRead(userId: string) {
  const window = Math.floor(Date.now() / 60_000)
  if (window !== readWindow) {
    readLimits.clear()
    readWindow = window
  }
  const count = readLimits.get(userId)
  if (count === undefined && readLimits.size >= maxReadAccounts) return false
  if ((count ?? 0) >= readLimit) return false
  readLimits.set(userId, (count ?? 0) + 1)
  return true
}

function firebaseErrorCode(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : ''
}

async function authenticate(request: Request, demo: boolean) {
  if (demo) return { userId: demoId, repo: new DemoRepository(), identity: null, auth: null }
  const token = request.headers.get('authorization')?.match(/^Bearer (\S{32,8192})$/i)?.[1]
  if (!token) throw new ApiError(401, 'authentication_required', 'Sign in to continue.')
  const { auth, db } = firebaseServices()
  const identity = await auth.verifyIdToken(token, true).catch((error: unknown) => {
    if (invalidTokenCodes.has(firebaseErrorCode(error))) {
      throw new ApiError(401, 'invalid_session', 'Your session has expired. Sign in again.')
    }
    throw new ApiError(503, 'authentication_unavailable', 'The authentication service is temporarily unavailable. Try again.')
  })
  if (identity.email_verified !== true || typeof identity.email !== 'string' || !identity.email) {
    throw new ApiError(403, 'unverified_email', 'Verify your email before continuing.')
  }
  return { userId: identity.uid, repo: new FirestoreRepository(db, identity.uid), identity, auth }
}

function route(request: Request) {
  const url = new URL(request.url)
  if (url.pathname === '/api/index') {
    const forwarded = url.searchParams.get('__pixelhire_route')
    if (forwarded && /^[\w/-]{1,200}$/.test(forwarded)) {
      url.pathname = `/api/${forwarded}`
      url.searchParams.delete('__pixelhire_route')
    }
  }
  return url
}

function rejectMethod(): never {
  throw new ApiError(405, 'method_not_allowed', 'This request method is unavailable for this endpoint.')
}

export async function fetchHandler(request: Request): Promise<Response> {
  try {
    const settings = config()
    const url = route(request)
    if ((settings.demo || settings.firebaseEmulators) && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
      throw new ApiError(403, 'demo_local_only', 'The local practice server requires a loopback address.')
    }
    const segments = url.pathname.split('/').filter(Boolean)
    const [, resource, id, action] = segments
    const method = request.method
    if (segments[0] !== 'api' || !resource || segments.length > 4) {
      throw new ApiError(404, 'not_found', 'This API endpoint could not be found.')
    }
    if (resource === 'health' && !id) {
      if (method !== 'GET') return rejectMethod()
      return json({ demo: settings.demo, aiAvailable: Boolean(settings.gemini) })
    }

    checkOrigin(request, settings.appUrl)
    const { userId, repo, identity, auth } = await authenticate(request, settings.demo)
    const read = method === 'GET'
    const deletingAccount = resource === 'account' && !id && method === 'DELETE'
    const allowed = read ? allowRead(userId) : await repo.rateLimit(deletingAccount ? 'account' : 'write', deletingAccount ? 4 : 70, 60)
    if (!allowed) {
      throw new ApiError(429, 'rate_limit', 'Too many requests. Wait a minute and try again.')
    }
    if (read) await repo.assertActive()
    const interviews = new Interviews(repo, settings, userId)

    switch (resource) {
      case 'careers': {
        if (method !== 'GET') return rejectMethod()
        if (!id) return json(await repo.careers())
        if (action === 'positions') return json(await repo.positions(parse(pathId, id)))
        break
      }
      case 'interviews': {
        if (!id && method === 'GET') return json(await history(repo, url.searchParams, settings.timezone))
        if (id === 'start' && !action && method === 'POST') {
          const input = parse(interviewConfigSchema, await readJson(request))
          const key = parse(idempotencyKey, request.headers.get('idempotency-key') || randomUUID())
          return json(await interviews.start(input, key), 201)
        }
        if (!id || id === 'start') return rejectMethod()
        const interviewId = parse(pathId, id)
        if (!action && method === 'GET') return json(await interviews.detail(interviewId))
        if (!action && method === 'DELETE') return json(await interviews.remove(interviewId))
        if (method !== 'POST') return rejectMethod()
        if (action === 'answer') return json(await interviews.answer(interviewId, parse(answerSchema, await readJson(request))))
        if (action === 'skip') return json(await interviews.answer(interviewId, { ...parse(skipSchema, await readJson(request)), method: 'skipped', text: '' }))
        if (action === 'pause' || action === 'resume') {
          parse(timingSchema, await readJson(request))
          return json(await (action === 'pause' ? interviews.pause(interviewId) : interviews.resume(interviewId)))
        }
        if (action === 'complete' || action === 'evaluate') {
          const { early } = parse(completeSchema, await readJson(request))
          return json(await interviews.complete(interviewId, early, action === 'evaluate'))
        }
        break
      }
      case 'analytics':
        if (!id) {
          if (method !== 'GET') return rejectMethod()
          return json(await analytics(repo, url.searchParams, settings.timezone))
        }
        break
      case 'usage':
        if (!id) {
          if (method !== 'GET') return rejectMethod()
          return json(await interviews.usage())
        }
        break
      case 'account':
        if (action) break
        if (!id) {
          if (method === 'GET') {
            const name = typeof identity?.name === 'string' ? identity.name : settings.demo ? 'Local Demo' : ''
            return json(await repo.loadAccount(name))
          }
          if (method !== 'DELETE') return rejectMethod()
          parse(accountSchema, await readJson(request))
          if (identity && (!Number.isFinite(identity.auth_time) || Date.now() / 1000 - identity.auth_time > 300)) {
            throw new ApiError(403, 'account_reauthentication_required', 'Sign in again before deleting your account.')
          }
          await repo.deleteAccount()
          if (auth) {
            try {
              await auth.deleteUser(userId)
            } catch (error) {
              if (firebaseErrorCode(error) !== 'auth/user-not-found') {
                throw new ApiError(503, 'account_delete_failed', 'Account deletion could not finish. Try again.')
              }
            }
          }
          return json({ deleted: true })
        }
        if (method !== 'PATCH') return rejectMethod()
        if (id === 'profile') {
          const profile = parse(profileSchema, await readJson(request))
          const career = profile.preferred_career_field_id
          const position = profile.preferred_job_position_id
          if (career) {
            const [fields, positions] = await Promise.all([repo.careers(), position ? repo.positions(career) : []])
            if (!fields.some((field) => field.id === career) || (position && !positions.some((entry) => entry.id === position))) {
              throw new ApiError(400, 'invalid_career', 'Choose an active position in the selected career field.')
            }
          }
          return json(await repo.saveProfile(profile))
        }
        if (id === 'settings') return json(await repo.saveSettings(parse(settingsSchema, await readJson(request))))
        break
    }
    throw new ApiError(404, 'not_found', 'This API endpoint could not be found.')
  } catch (error) {
    return respondError(error)
  }
}

export const handler = nodeAdapter(fetchHandler)
