import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { BarChart3, ChevronRight, CircleUserRound, Clock3, LayoutDashboard, LogOut, Menu, Plus, Settings2, X } from 'lucide-react'
import { signOut as firebaseSignOut } from 'firebase/auth'
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Landing, Legal, NotFound } from './pages/Public'
import { Brand, Problem, Spinner, ThemeToggle } from './ui'
import { firebaseAuth } from './lib/firebase'
import { useSession } from './lib/session'

const Auth = lazy(() => import('./pages/Auth'))
const EmailAction = lazy(() => import('./pages/Auth').then(module => ({ default: module.EmailAction })))
const Setup = lazy(() => import('./pages/Setup'))
const Room = lazy(() => import('./interview/InterviewRoom'))
const Dashboard = lazy(() => import('./pages/Practice').then(module => ({ default: module.Dashboard })))
const History = lazy(() => import('./pages/Practice').then(module => ({ default: module.History })))
const Results = lazy(() => import('./pages/Results'))
const Analytics = lazy(() => import('./pages/Analytics'))
const Profile = lazy(() => import('./pages/Account').then(module => ({ default: module.Profile })))
const Settings = lazy(() => import('./pages/Account').then(module => ({ default: module.Settings })))

const navigation = [
  [LayoutDashboard, 'Dashboard', '/dashboard'], [Clock3, 'History', '/history'],
  [BarChart3, 'Analytics', '/analytics'], [CircleUserRound, 'Profile', '/profile'], [Settings2, 'Settings', '/settings'],
] as const

function RequireAuth() {
  const location = useLocation()
  const { session, preview, loading } = useSession()
  if (loading && !session) return <Spinner/>
  if (!session?.user.emailVerified && !preview) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }}/>
  return <Outlet key={preview ? 'demo' : `account:${session?.user.id}`}/>
}

function RoomRoute() {
  const { sessionId } = useParams()
  return sessionId ? <Room key={sessionId} sessionId={sessionId}/> : <NotFound/>
}

function AppLayout() {
  const { name, session, preview, setPreview } = useSession()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const navButton = useRef<HTMLButtonElement>(null)
  const sidebar = useRef<HTMLElement>(null)
  const currentPage = navigation.find(([, , href]) => href === pathname)?.[1] ?? (pathname === '/interview/setup' ? 'New interview' : 'Interview results')

  useEffect(() => {
    if (!open) return
    sidebar.current?.querySelector<HTMLElement>('.sidebar-start')?.focus()
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      navButton.current?.focus()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [open])

  async function signOut() {
    try {
      if (session && firebaseAuth) await firebaseSignOut(firebaseAuth)
      setPreview(false)
      navigate('/login', { replace: true })
    } catch {
      setError('Could not sign out. Try again.')
    }
  }

  return <div className="app-frame"><a href="#main-content" className="skip-link">Skip to content</a>
    <aside ref={sidebar} id="workspace-sidebar" className={open ? 'app-sidebar open' : 'app-sidebar'} onBlur={event => {
      const target = event.relatedTarget
      if (open && target && !event.currentTarget.contains(target) && target !== navButton.current) setOpen(false)
    }}>
      <Brand/>
      <Link className="button primary sidebar-start" to="/interview/setup" onClick={() => setOpen(false)}><Plus size={18}/> New interview</Link>
      <nav aria-label="Workspace">{navigation.map(([Icon, label, href]) => <NavLink key={href} to={href} onClick={() => setOpen(false)}><Icon size={19} aria-hidden="true"/>{label}</NavLink>)}</nav>
      <div className="sidebar-bottom"><span className="initial" aria-hidden="true">{preview ? 'D' : name.charAt(0).toUpperCase()}</span><span>{preview ? 'Local demo' : name}</span><button type="button" className="icon-button" aria-label="Sign out" onClick={() => void signOut()}><LogOut size={17}/></button></div>
    </aside>
    {open && <div className="sidebar-scrim" aria-hidden="true" onClick={() => setOpen(false)}/>}
    <div className="app-main"><div className="app-bar"><button ref={navButton} type="button" className="icon-button sidebar-toggle" aria-label={open ? 'Close sidebar' : 'Open sidebar'} aria-expanded={open} aria-controls="workspace-sidebar" onClick={() => setOpen(!open)}>{open ? <X size={21}/> : <Menu size={21}/>}</button>
      <nav className="workspace-location" aria-label="Current location">{pathname === '/dashboard' ? <span>Practice studio</span> : <Link to="/dashboard">Practice studio</Link>}<ChevronRight size={14} aria-hidden="true"/><span aria-current="page">{currentPage}</span></nav><ThemeToggle/></div>
      <main className="app-content" id="main-content">{error && <Problem error={error}/>}<Outlet/></main>
    </div>
  </div>
}

export function App() {
  return <ScreenBoundary><Suspense fallback={<Spinner/>}><Routes>
    <Route path="/" element={<Landing/>}/>
    <Route path="/login" element={<Auth key="login" mode="login"/>}/>
    <Route path="/register" element={<Auth key="register" mode="register"/>}/>
    <Route path="/forgot-password" element={<Auth key="forgot" mode="forgot"/>}/>
    <Route path="/reset-password" element={<Auth key="reset" mode="reset"/>}/>
    <Route path="/auth/action" element={<EmailAction/>}/>
    <Route path="/privacy" element={<Legal/>}/>
    <Route path="/terms" element={<Legal terms/>}/>
    <Route element={<RequireAuth/>}>
      <Route path="/interview/:sessionId" element={<RoomRoute/>}/>
      <Route element={<AppLayout/>}>
        <Route path="/dashboard" element={<Dashboard/>}/>
        <Route path="/interview/setup" element={<Setup/>}/>
        <Route path="/interview/:sessionId/results" element={<Results/>}/>
        <Route path="/history" element={<History/>}/>
        <Route path="/analytics" element={<Analytics/>}/>
        <Route path="/profile" element={<Profile/>}/>
        <Route path="/settings" element={<Settings/>}/>
      </Route>
    </Route>
    <Route path="*" element={<NotFound/>}/>
  </Routes></Suspense></ScreenBoundary>
}

class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() { return { failed: true } }

  render() {
    if (this.state.failed) return <main className="wrap legal"><Brand/><h1>Couldn’t load this screen</h1><p>Reload to reconnect to PixelHire.</p><button type="button" className="button primary" onClick={() => window.location.reload()}>Reload page</button></main>
    return this.props.children
  }
}
