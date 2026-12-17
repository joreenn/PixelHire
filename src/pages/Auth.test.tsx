// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import Auth, { EmailAction } from './Auth'

const { auth, sdk, session, user } = vi.hoisted(() => ({
  auth: { currentUser: null as { email: string; emailVerified: boolean; getIdToken: ReturnType<typeof vi.fn> } | null },
  sdk: {
    applyActionCode: vi.fn(), confirmPasswordReset: vi.fn(), createUserWithEmailAndPassword: vi.fn(), reload: vi.fn(),
    sendEmailVerification: vi.fn(), sendPasswordResetEmail: vi.fn(), signInWithEmailAndPassword: vi.fn(),
    signOut: vi.fn(), updateProfile: vi.fn(), verifyPasswordResetCode: vi.fn(),
  },
  session: { current: null as unknown, demo: false, setPreview: vi.fn() },
  user: { email: 'maya@example.com', emailVerified: true, getIdToken: vi.fn() },
}))

vi.mock('firebase/auth', async importOriginal => ({ ...await importOriginal<typeof import('firebase/auth')>(), ...sdk }))
vi.mock('../lib/firebase', async importOriginal => ({ ...await importOriginal<typeof import('../lib/firebase')>(), firebaseAuth: auth }))
vi.mock('../lib/session', () => ({
  useSession: () => ({ session: session.current, demo: session.demo, setTheme: vi.fn(), setPreview: session.setPreview }),
}))

function showPage(mode: 'login' | 'register' | 'forgot' | 'reset' | 'action', { from, search }: { from?: string; search?: string } = {}) {
  return render(<MemoryRouter initialEntries={[{ pathname: '/', search, state: { from } }]}>
    <Routes>
      <Route path="/" element={mode === 'action' ? <EmailAction/> : <Auth key={mode} mode={mode}/>}/>
      <Route path="/login" element={<Auth key="sign-in" mode="login"/>}/>
      <Route path="/dashboard" element={<h1>Dashboard</h1>}/>
      <Route path="/history" element={<h1>History</h1>}/>
    </Routes>
  </MemoryRouter>)
}

function enter(field: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(field, { exact: true }), { target: { value } })
}

function submit(label: string) {
  const button = screen.getByRole('button', { name: label })
  fireEvent.submit(button.closest('form')!)
}

beforeEach(() => {
  vi.resetAllMocks()
  session.current = null
  session.demo = false
  auth.currentUser = null
  user.emailVerified = true
  sdk.updateProfile.mockResolvedValue(undefined)
  sdk.sendEmailVerification.mockResolvedValue(undefined)
  sdk.signOut.mockImplementation(async () => { auth.currentUser = null })
})
afterEach(cleanup)

describe('Firebase account forms', () => {
  it('offers local demo without collecting credentials and preserves the requested page', async () => {
    session.demo = true
    showPage('login', { from: '/history' })
    expect(screen.getByRole('heading', { name: 'Try PixelHire locally' })).toBeVisible()
    expect(screen.queryByLabelText('Email address')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Local Demo' }))
    expect(session.setPreview).toHaveBeenCalledWith(true)
    expect(await screen.findByRole('heading', { name: 'History' })).toBeVisible()
    expect(sdk.signInWithEmailAndPassword).not.toHaveBeenCalled()
  })

  it('creates a Firebase account, saves the display name, and requests verification once', async () => {
    let complete: (() => void) | undefined
    sdk.createUserWithEmailAndPassword.mockImplementation(() => new Promise(resolve => {
      complete = () => {
        auth.currentUser = { ...user, emailVerified: false }
        resolve({ user: auth.currentUser })
      }
    }))
    showPage('register')
    enter('Full name', 'Maya Santos')
    enter('Email address', 'maya@example.com')
    enter(/^Password/, 'SomeLongPhrase24!')
    enter('Confirm password', 'SomeLongPhrase24!')
    submit('Create Account')
    expect(screen.getByRole('button', { name: 'Please wait…' })).toBeDisabled()
    submit('Please wait…')
    expect(sdk.createUserWithEmailAndPassword).toHaveBeenCalledExactlyOnceWith(auth, 'maya@example.com', 'SomeLongPhrase24!')
    complete?.()
    expect(await screen.findByRole('status')).toHaveTextContent('Check your inbox for a verification link. You can sign in to request a new link or reset your password.')
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
    expect(sdk.signOut).toHaveBeenCalledExactlyOnceWith(auth)
    expect(sdk.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ emailVerified: false }), { displayName: 'Maya Santos' })
    expect(sdk.sendEmailVerification).toHaveBeenCalledWith(expect.objectContaining({ emailVerified: false }), {
      url: `${window.location.origin}/login`, handleCodeInApp: false,
    })
  })

  it('shows the same sign-up confirmation for an existing email address', async () => {
    sdk.createUserWithEmailAndPassword.mockRejectedValueOnce({ code: 'auth/email-already-in-use' })
    showPage('register')
    enter('Full name', 'Maya Santos')
    enter('Email address', 'maya@example.com')
    enter(/^Password/, 'SomeLongPhrase24!')
    enter('Confirm password', 'SomeLongPhrase24!')
    submit('Create Account')
    expect(await screen.findByRole('status')).toHaveTextContent('Check your inbox for a verification link. You can sign in to request a new link or reset your password.')
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(sdk.sendEmailVerification).not.toHaveBeenCalled()
    expect(sdk.signOut).not.toHaveBeenCalled()
  })

  it('blocks mismatched sign-up passwords', async () => {
    showPage('register')
    enter('Full name', 'Maya Santos')
    enter('Email address', 'maya@example.com')
    enter(/^Password/, 'SomeLongPhrase24!')
    enter('Confirm password', 'SomeLongPhrase87!')
    submit('Create Account')
    expect(await screen.findByRole('alert')).toHaveTextContent('enter the same password twice')
    expect(sdk.createUserWithEmailAndPassword).not.toHaveBeenCalled()
  })

  it('surfaces an invalid credential and preserves the requested page after verified sign-in', async () => {
    sdk.signInWithEmailAndPassword.mockRejectedValueOnce({ code: 'auth/invalid-credential' }).mockResolvedValueOnce({ user })
    showPage('login', { from: '/history' })
    enter('Email address', 'maya@example.com')
    enter('Password', 'SomeLongPhrase24!')
    submit('Sign In')
    expect(await screen.findByRole('alert')).toHaveTextContent('The email or password is incorrect.')
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(screen.getByLabelText('Password', { exact: true })).toHaveAttribute('type', 'text')
    submit('Sign In')
    expect(await screen.findByRole('heading', { name: 'History' })).toBeVisible()
  })

  it('holds unverified users and refreshes the verified email claim', async () => {
    auth.currentUser = user
    user.emailVerified = false
    session.current = { user: { email: user.email, emailVerified: false } }
    sdk.reload.mockImplementation(async () => { user.emailVerified = true })
    showPage('login')
    expect(screen.getByRole('heading', { name: 'Verify your email' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Resend verification email' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Check your inbox')
    expect(sdk.sendEmailVerification).toHaveBeenCalledWith(user, expect.objectContaining({ handleCodeInApp: false }))
    fireEvent.click(screen.getByRole('button', { name: 'Check verification' }))
    await waitFor(() => expect(user.getIdToken).toHaveBeenCalledWith(true))
  })

  it('requests a reset link without exposing an unknown address', async () => {
    sdk.sendPasswordResetEmail.mockRejectedValueOnce({ code: 'auth/user-not-found' })
    showPage('forgot')
    enter('Email address', 'maya@example.com')
    submit('Send Reset Link')
    expect(await screen.findByRole('status')).toHaveTextContent('If an account exists')
    expect(sdk.sendPasswordResetEmail).toHaveBeenCalledWith(auth, 'maya@example.com', { url: `${window.location.origin}/login`, handleCodeInApp: false })
  })

  it('validates a Firebase reset code and changes the password for its account', async () => {
    showPage('reset')
    expect(screen.getByRole('alert')).toHaveTextContent('Open a fresh password reset link')
    expect(sdk.confirmPasswordReset).not.toHaveBeenCalled()
    cleanup()
    sdk.verifyPasswordResetCode.mockResolvedValueOnce(user.email)
    showPage('action', { search: '?mode=resetPassword&oobCode=valid-code' })
    await screen.findByRole('button', { name: 'Update Password' })
    expect(sdk.verifyPasswordResetCode).toHaveBeenCalledWith(auth, 'valid-code')
    enter(/^Password/, 'SomeLongPhrase24!')
    enter('Confirm password', 'SomeLongPhrase24!')
    submit('Update Password')
    await waitFor(() => expect(sdk.confirmPasswordReset).toHaveBeenCalledWith(auth, 'valid-code', 'SomeLongPhrase24!'))
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('Password updated.')
  })

  it('rejects an expired reset link and applies verification only after a click', async () => {
    sdk.verifyPasswordResetCode.mockRejectedValueOnce({ code: 'auth/expired-action-code' })
    showPage('reset', { search: '?oobCode=expired-code' })
    expect(await screen.findByRole('alert')).toHaveTextContent('This link has expired.')
    expect(screen.queryByRole('button', { name: 'Update Password' })).not.toBeInTheDocument()
    cleanup()
    showPage('action', { search: '?mode=verifyEmail&oobCode=verify-code&continueUrl=https://elsewhere.example' })
    expect(sdk.applyActionCode).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }))
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeVisible()
    expect(sdk.applyActionCode).toHaveBeenCalledWith(auth, 'verify-code')
    expect(screen.getByRole('status')).toHaveTextContent('Email verified.')
  })
})
