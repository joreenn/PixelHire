import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  applyActionCode, confirmPasswordReset, createUserWithEmailAndPassword, reload, sendEmailVerification, sendPasswordResetEmail,
  signInWithEmailAndPassword, signOut, updateProfile, verifyPasswordResetCode,
} from 'firebase/auth'
import { AudioLines, Eye, EyeOff } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Brand, Problem, Spinner, ThemeToggle } from '../ui'
import { emailActionSettings, firebaseAuth, firebaseErrorCode, firebaseErrorMessage } from '../lib/firebase'
import { useSession } from '../lib/session'

type Mode = 'login' | 'register' | 'forgot' | 'reset'
const copy = {
  login: ['Welcome back', 'Sign in to pick up your interview practice.', 'Sign In'],
  register: ['Create an account', 'Set up your PixelHire account to save your practice.', 'Create Account'],
  forgot: ['Reset your password', 'Enter the email address you use to sign in.', 'Send Reset Link'],
  reset: ['Choose a new password', 'Use this password the next time you sign in.', 'Update Password'],
}

const resetNotice = 'If an account exists for that email, you’ll receive a password reset link.'
const verificationNotice = 'Check your inbox for a verification link to finish setting up your account.'
const registrationNotice = 'Check your inbox for a verification link. You can sign in to request a new link or reset your password.'

export default function Auth({ mode }: { mode: Mode }) {
  const { session, loading, demo, setPreview } = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as { from?: string; notice?: string } | null
  const from = state?.from
  const destination = typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && !from.includes('\\') ? from : '/dashboard'
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(state?.notice ?? '')
  const [pending, setPending] = useState(false)
  const [show, setShow] = useState(false)
  const [resetCheck, setResetCheck] = useState<{ code: string; email?: string; error?: string }>()
  const submitting = useRef(false)
  const passwordShown = mode !== 'forgot'
  const register = mode === 'register'
  const reset = mode === 'reset'
  const code = reset ? new URLSearchParams(location.search).get('oobCode') ?? '' : ''
  const [heading, subtitle, submit] = copy[mode]
  const needsVerification = !demo && (mode === 'login' || (register && !pending)) && session && !session.user.emailVerified

  useEffect(() => {
    if (!demo && session?.user.emailVerified && (mode === 'login' || mode === 'register')) navigate(destination, { replace: true })
  }, [demo, session, mode, navigate, destination])

  useEffect(() => {
    if (!firebaseAuth || !code || code.length > 512 || demo) return
    let current = true
    void verifyPasswordResetCode(firebaseAuth, code).then(email => {
      if (current) setResetCheck({ code, email })
    }).catch(cause => {
      if (current) setResetCheck({ code, error: firebaseErrorMessage(cause, 'This reset link could not be checked. Request a new one.') })
    })
    return () => { current = false }
  }, [code, demo])

  async function run(action: () => Promise<void>) {
    if (submitting.current) return
    submitting.current = true
    setPending(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (cause) {
      setError(firebaseErrorMessage(cause))
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!firebaseAuth || submitting.current) return
    const auth = firebaseAuth
    setError('')
    setNotice('')
    const data = new FormData(event.currentTarget)
    const email = String(data.get('email') ?? '').trim()
    const password = String(data.get('password') ?? '')
    const fullName = String(data.get('name') ?? '').trim()
    if (register && !fullName) { setError('Enter your full name.'); return }
    if ((register || reset) && (password.length < 12 || password !== String(data.get('confirm') ?? ''))) {
      setError('Use at least 12 characters and enter the same password twice.')
      return
    }

    void run(async () => {
      if (register) {
        const created = await createUserWithEmailAndPassword(auth, email, password).catch(cause => {
          if (firebaseErrorCode(cause) === 'auth/email-already-in-use') return null
          throw cause
        })
        if (created) {
          const { user } = created
          await updateProfile(user, { displayName: fullName }).catch(() => undefined)
          await sendEmailVerification(user, emailActionSettings()).catch(() => undefined)
          if (auth.currentUser === user) await signOut(auth)
        }
        navigate('/login', { replace: true, state: { from: destination, notice: registrationNotice } })
      } else if (mode === 'login') {
        const { user } = await signInWithEmailAndPassword(auth, email, password)
        if (user.emailVerified) navigate(destination, { replace: true })
        else setNotice('Verify your email to open your dashboard.')
      } else if (mode === 'forgot') {
        try { await sendPasswordResetEmail(auth, email, emailActionSettings()) }
        catch (cause) { if (firebaseErrorCode(cause) !== 'auth/user-not-found') throw cause }
        setNotice(resetNotice)
      } else if (resetCheck?.code === code && resetCheck.email) {
        await confirmPasswordReset(auth, code, password)
        if (auth.currentUser?.email?.toLowerCase() === resetCheck.email.toLowerCase()) await signOut(auth).catch(() => undefined)
        navigate('/login', { replace: true, state: { notice: 'Password updated. Sign in with your new password.' } })
      }
    })
  }

  if (demo) return <AuthFrame>
    <h1>Try PixelHire locally</h1>
    <p>Start a practice interview without an account. Your practice records reset when the demo server restarts.</p>
    <button type="button" className="button primary full-width" onClick={() => { setPreview(true); navigate(destination, { replace: true }) }}>Continue with Local Demo</button>
    <p className="auth-bottom">Email sign-in requires a configured Firebase project.</p>
  </AuthFrame>

  if (!firebaseAuth) return <AuthFrame>
    {loading ? <Spinner text="Checking account availability…"/> : <>
      <h1>Account service unavailable</h1>
      <p>Email sign-in requires a configured Firebase project.</p>
      <Link to="/" className="button secondary">Back to PixelHire</Link>
    </>}
  </AuthFrame>

  const activeAuth = firebaseAuth
  if (needsVerification) return <AuthFrame>
    <h1>Verify your email</h1>
    <p>Open the verification email sent to <strong>{session.user.email}</strong>, then check your verification here.</p>
    {error && <Problem error={error}/>}
    {notice && <div className="notice" role="status">{notice}</div>}
    <div className="stack">
      <button type="button" className="button primary" disabled={pending} onClick={() => void run(async () => {
        const user = activeAuth.currentUser
        if (!user) return
        await reload(user)
        if (user.emailVerified) await user.getIdToken(true)
        else setNotice('Email verification is still pending. Open the link in your inbox first.')
      })}>Check verification</button>
      <button type="button" className="button secondary" disabled={pending} onClick={() => void run(async () => {
        const user = activeAuth.currentUser
        if (!user) return
        await sendEmailVerification(user, emailActionSettings())
        setNotice(verificationNotice)
      })}>Resend verification email</button>
    </div>
    <p className="auth-bottom"><button type="button" className="text-button" disabled={pending} onClick={() => void run(async () => {
      await signOut(activeAuth)
      navigate('/login', { replace: true, state: { from: destination } })
    })}>Use a different email</button></p>
  </AuthFrame>

  if (reset && (resetCheck?.code !== code || !resetCheck?.email)) return <AuthFrame>
    <h1>Choose a new password</h1>
    {code && code.length <= 512 && resetCheck?.code !== code ? <Spinner text="Checking the reset link…"/> : <>
      <Problem error={resetCheck?.error ?? 'Open a fresh password reset link to continue.'}/>
      <Link to="/forgot-password" className="button secondary">Request a reset link</Link>
    </>}
  </AuthFrame>

  return <AuthFrame>
    <h1>{heading}</h1><p>{subtitle}</p>
    <form className="stack" onSubmit={handleSubmit}>
      {register && <label>Full name<input name="name" autoComplete="name" required maxLength={100}/></label>}
      {!reset && <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254}/></label>}
      {passwordShown && <label>Password<span className="password-input"><input name="password" type={show ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'login' ? 1 : 12} maxLength={72}/><button type="button" className="icon-button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <EyeOff size={18}/> : <Eye size={18}/>}</button></span>{mode !== 'login' && <small>Use at least 12 characters.</small>}</label>}
      {(register || reset) && <label>Confirm password<input name="confirm" type={show ? 'text' : 'password'} autoComplete="new-password" minLength={12} maxLength={72} required/></label>}
      {mode === 'login' && <Link to="/forgot-password">Forgot your password?</Link>}
      {error && <Problem error={error}/>}
      {notice && <div className="notice" role="status">{notice}</div>}
      <button type="submit" className="button primary" disabled={pending}>{pending ? 'Please wait…' : submit}</button>
    </form>
    <p className="auth-bottom">{mode === 'login' ? <>New to PixelHire? <Link to="/register" state={{ from: destination }}>Create an account</Link></> : <Link to="/login" state={{ from: destination }}>Back to sign in</Link>}</p>
    {register && <p className="auth-bottom"><Link to="/privacy">Privacy Policy</Link> · <Link to="/terms">Terms of Use</Link></p>}
  </AuthFrame>
}

export function EmailAction() {
  const location = useLocation()
  const navigate = useNavigate()
  const query = new URLSearchParams(location.search)
  const action = query.get('mode')
  const code = query.get('oobCode')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  if (action === 'resetPassword') return <Auth mode="reset"/>

  const auth = firebaseAuth
  const canVerify = action === 'verifyEmail' && code && code.length <= 512 && auth
  return <AuthFrame>
    <h1>Verify your email</h1>
    {!canVerify ? <Problem error="This verification link is unavailable. Sign in to request a new link."/> : <>
      <p>Confirm the email address on your PixelHire account.</p>
      {message && <Problem error={message}/>}
      <button type="button" className="button primary full-width" disabled={pending} onClick={async () => {
        if (pending) return
        setPending(true)
        setMessage('')
        try {
          await applyActionCode(canVerify, code)
        } catch (cause) {
          setMessage(firebaseErrorMessage(cause, 'This email could not be verified. Sign in to request a new link.'))
          return
        } finally {
          setPending(false)
        }
        const user = canVerify.currentUser
        if (user) await reload(user).then(() => user.getIdToken(true)).catch(() => undefined)
        navigate('/login', { replace: true, state: { notice: 'Email verified. Sign in to continue.' } })
      }}>{pending ? 'Verifying…' : 'Verify email'}</button>
    </>}
    <Link to="/login" className="auth-bottom">Back to sign in</Link>
  </AuthFrame>
}

function AuthFrame({ children }: { children: ReactNode }) {
  return <main className="auth-page"><div className="wrap auth-nav"><Brand/><ThemeToggle/></div>
    <div className="wrap auth-layout">
      <div className="auth-card panel">{children}</div>
      <div className="auth-studio" aria-hidden="true">
        <div className="auth-studio-caption"><AudioLines size={22}/><span>PixelHire</span></div>
        <img src="/avatars/alex/idle.png" alt="" width={128} height={112}/>
      </div>
    </div>
  </main>
}
