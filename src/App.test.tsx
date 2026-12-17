// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defaultProfile, defaultSettings } from '../shared/account'
import { interviewConfigSchema } from '../shared/contracts'
import { App } from './App'
import { answerDraftKey } from './lib/answerDrafts'
import { api } from './lib/api'
import { setupDraftKey } from './lib/practice'
import { SessionProvider } from './lib/session'

type Verification = { claims: { email_verified: boolean } }
type Account = {
  uid: string
  displayName: string
  emailVerified: boolean
  getIdToken: () => Promise<string>
  getIdTokenResult: () => Promise<Verification>
}

const { auth, subscribe, signOut } = vi.hoisted(() => ({
  auth: { currentUser: null as Account | null },
  subscribe: vi.fn<(_auth: unknown, listener: (user: Account | null) => void) => () => void>(),
  signOut: vi.fn(),
}))
vi.mock('firebase/auth', async importOriginal => ({
  ...await importOriginal<typeof import('firebase/auth')>(), onIdTokenChanged: subscribe, signOut,
}))
vi.mock('./lib/firebase', async importOriginal => ({
  ...await importOriginal<typeof import('./lib/firebase')>(), firebaseAuth: auth,
}))

const verified = { claims: { email_verified: true } }
const first = {
  uid: 'first', displayName: 'First account', emailVerified: true,
  getIdToken: vi.fn<() => Promise<string>>(), getIdTokenResult: vi.fn<() => Promise<Verification>>(),
}
const second = {
  uid: 'second', displayName: 'Second account', emailVerified: true,
  getIdToken: vi.fn<() => Promise<string>>(), getIdTokenResult: vi.fn<() => Promise<Verification>>(),
}
const fetchApi = vi.fn<(url: string, options: RequestInit) => Promise<Response>>()
let notify: (user: Account | null) => void

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(complete => { resolve = complete })
  return { promise, resolve }
}

async function changeAccount(user: Account) {
  await act(async () => {
    auth.currentUser = user
    notify(user)
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  auth.currentUser = null
  subscribe.mockImplementation((_, listener) => { notify = listener; return () => {} })
  first.getIdToken.mockResolvedValue(first.uid)
  second.getIdToken.mockResolvedValue(second.uid)
  first.getIdTokenResult.mockResolvedValue(verified)
  second.getIdTokenResult.mockResolvedValue(verified)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('fetch', fetchApi)
  fetchApi.mockImplementation(async (url, options) => {
    if (url === '/api/health') return Response.json({ demo: false, aiAvailable: false })
    if (url === '/api/account') return Response.json({ profile: defaultProfile('Candidate'), settings: defaultSettings })
    const uid = new Headers(options.headers).get('Authorization')?.split(' ')[1]
    return Response.json({
      page: 1, pageSize: 10, total: 1,
      items: [{ score: null, session: {
        id: uid, startedAt: '2026-11-29T00:00:00Z', status: 'paused', durationSeconds: 5,
        jobPosition: `${uid} account interview`, careerField: 'Technology',
        config: { specialization: '', interviewType: 'mixed', interviewer: 'alex', difficulty: 'beginner' },
      } }],
    })
  })
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

it('clears protected data and local screen state while verifying a different account', async () => {
  const firstDraft = setupDraftKey(first.uid)
  const repeatedDraft = `${firstDraft}/interview/repeat`
  const firstAnswer = answerDraftKey(first.uid, 'sample-interview')
  sessionStorage.setItem(firstDraft, 'active draft')
  sessionStorage.setItem(repeatedDraft, 'practice-again draft')
  sessionStorage.setItem(firstAnswer, 'active answer draft')
  render(<MemoryRouter initialEntries={['/history']}><SessionProvider><App/></SessionProvider></MemoryRouter>)
  await changeAccount(first)
  expect(await screen.findByText('first account interview')).toBeVisible()
  expect(sessionStorage.getItem(firstDraft)).toBe('active draft')
  expect(sessionStorage.getItem(firstAnswer)).toBe('active answer draft')
  fireEvent.change(screen.getByLabelText('Job position'), { target: { value: 'first account filter' } })

  const refresh = deferred<Verification>()
  first.getIdTokenResult.mockReturnValueOnce(refresh.promise)
  await changeAccount(first)
  expect(screen.getByText('first account interview')).toBeVisible()
  expect(screen.getByLabelText('Job position')).toHaveValue('first account filter')

  const verification = deferred<Verification>()
  second.getIdTokenResult.mockReturnValueOnce(verification.promise)
  await changeAccount(second)
  expect(sessionStorage.getItem(firstDraft)).toBeNull()
  expect(sessionStorage.getItem(repeatedDraft)).toBeNull()
  expect(sessionStorage.getItem(firstAnswer)).toBeNull()
  expect(screen.queryByText('first account interview')).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Interview history' })).toBeNull()

  await act(async () => { refresh.resolve(verified) })
  expect(screen.queryByText('first account interview')).toBeNull()
  await act(async () => { verification.resolve(verified) })
  expect(await screen.findByText('second account interview')).toBeVisible()
  expect(screen.getByLabelText('Job position')).toHaveValue('')
})

it('removes setup and answer drafts from the tab when signing out', async () => {
  signOut.mockImplementation(async () => {
    auth.currentUser = null
    notify(null)
  })
  const ownDraft = setupDraftKey(first.uid)
  const ownAnswer = answerDraftKey(first.uid, 'sample-interview')
  const staleAnswer = answerDraftKey(second.uid, 'sample-interview')
  sessionStorage.setItem(ownDraft, 'my draft')
  sessionStorage.setItem(setupDraftKey(second.uid), 'draft left from a previous visit')
  sessionStorage.setItem(ownAnswer, 'my answer draft')
  sessionStorage.setItem(staleAnswer, 'answer draft left from a previous visit')
  render(<MemoryRouter initialEntries={['/history']}><SessionProvider><App/></SessionProvider></MemoryRouter>)
  await changeAccount(first)
  expect(await screen.findByText('first account interview')).toBeVisible()
  expect(sessionStorage.getItem(ownDraft)).toBe('my draft')
  expect(sessionStorage.getItem(setupDraftKey(second.uid))).toBeNull()
  expect(sessionStorage.getItem(ownAnswer)).toBe('my answer draft')
  expect(sessionStorage.getItem(staleAnswer)).toBeNull()
  const legacyDraft = `pixelhire.setup.${first.uid}`
  sessionStorage.setItem(legacyDraft, 'draft written by an older tab')

  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeVisible()
  expect(sessionStorage.getItem(ownDraft)).toBeNull()
  expect(sessionStorage.getItem(legacyDraft)).toBeNull()
  expect(sessionStorage.getItem(ownAnswer)).toBeNull()
})

it('cancels old account requests before sending or applying a stale response', async () => {
  render(<SessionProvider>{null}</SessionProvider>)
  await changeAccount(first)
  const token = deferred<string>()
  const staleResponse = deferred<Response>()
  const requests = new Map<string, RequestInit>()
  fetchApi.mockImplementation(async (url, options) => {
    requests.set(url, options)
    return staleResponse.promise
  })
  const inFlight = api('/account/profile').catch((cause: unknown) => cause)
  await waitFor(() => expect(requests.has('/api/account/profile')).toBe(true))
  first.getIdToken.mockReturnValueOnce(token.promise)
  const awaitingToken = api('/account/settings').catch((cause: unknown) => cause)

  await changeAccount(second)
  expect(requests.get('/api/account/profile')?.signal?.aborted).toBe(true)
  token.resolve(first.uid)
  staleResponse.resolve(Response.json({ error: { code: 'invalid_session' } }, { status: 401 }))

  expect(await inFlight).toMatchObject({ name: 'AbortError' })
  expect(await awaitingToken).toMatchObject({ name: 'AbortError' })
  expect(requests.has('/api/account/settings')).toBe(false)
  expect(signOut).not.toHaveBeenCalled()
})

it('requires ownership again before showing a practice-again draft to a switched account', async () => {
  const sourceId = 'b10bce35-610d-4791-93a0-f8d4f8bb0ca1'
  const endpoint = `/api/interviews/${sourceId}`
  const config = interviewConfigSchema.parse({
    customCareer: 'Museum', customPosition: 'Exhibit Registrar', description: 'Documents incoming exhibits.',
  })
  sessionStorage.setItem(`pixelhire.setup.${second.uid}`, JSON.stringify({ draft: config, step: 0, customField: true, customPosition: true }))
  const secondLookup = deferred<Response>()
  const lookupOwners: string[] = []
  fetchApi.mockImplementation(async (url, options) => {
    if (url === '/api/health') return Response.json({ demo: false, aiAvailable: false })
    if (url === '/api/account') return Response.json({ profile: defaultProfile('Candidate'), settings: defaultSettings })
    if (url === '/api/careers') return Response.json([])
    if (url !== endpoint) throw new Error(`Unexpected request ${url}`)
    const uid = new Headers(options.headers).get('Authorization')?.split(' ')[1] ?? ''
    lookupOwners.push(uid)
    if (uid === first.uid) return Response.json({ session: { id: sourceId, config }, evaluation: null })
    return secondLookup.promise
  })

  render(<MemoryRouter initialEntries={[`/interview/setup?from=${sourceId}`]}><SessionProvider><App/></SessionProvider></MemoryRouter>)
  await changeAccount(first)
  const description = await screen.findByLabelText(/Profession description/)
  expect(description).toHaveValue(config.description)
  fireEvent.change(description, { target: { value: 'Draft edit for the first account' } })

  await changeAccount(second)
  await screen.findByText('Loading saved interview settings…')
  expect(screen.queryByLabelText(/Profession description/)).toBeNull()
  expect(lookupOwners).toEqual([first.uid, second.uid])
  await act(async () => {
    secondLookup.resolve(Response.json({ error: { message: 'This interview could not be found.' } }, { status: 404 }))
  })
  expect(await screen.findByRole('alert')).toHaveTextContent('This interview could not be found.')
  expect(Object.keys(sessionStorage).some(key => key.includes(`account/${second.uid}`))).toBe(false)
  fireEvent.click(screen.getByRole('link', { name: 'Start a New Interview' }))
  expect(await screen.findByRole('heading', { name: 'Choose your career' })).toBeVisible()
  expect(screen.queryByLabelText(/Profession description/)).toBeNull()
})

it('loads and caches themes per verified account without overwriting the saved setting', async () => {
  localStorage.setItem('pixelhire.theme', 'light')
  const saved = vi.fn()
  fetchApi.mockImplementation(async (url, options) => {
    if (url === '/api/health') return Response.json({ demo: false, aiAvailable: false })
    const uid = new Headers(options.headers).get('Authorization')?.split(' ')[1]
    if (url === '/api/account/settings') {
      const settings = JSON.parse(String(options.body))
      saved(settings)
      return Response.json(settings)
    }
    const theme = uid === first.uid ? 'dark' : 'light'
    return Response.json({ profile: defaultProfile('Candidate'), settings: { ...defaultSettings, theme } })
  })

  render(<MemoryRouter initialEntries={['/settings']}><SessionProvider><App/></SessionProvider></MemoryRouter>)
  await changeAccount(first)
  expect(await screen.findByLabelText('Color theme')).toHaveValue('dark')
  await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'dark'))
  fireEvent.change(screen.getByLabelText('Preferred interviewer'), { target: { value: 'sarah' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))
  expect(await screen.findByText('Settings saved.')).toBeVisible()
  expect(saved).toHaveBeenCalledWith(expect.objectContaining({ theme: 'dark', preferred_interviewer: 'sarah' }))

  await changeAccount(second)
  expect(await screen.findByLabelText('Color theme')).toHaveValue('light')
  await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'light'))
  expect(localStorage.getItem('pixelhire.theme.account.first')).toBe('dark')
  expect(localStorage.getItem('pixelhire.theme.account.second')).toBe('light')
})
