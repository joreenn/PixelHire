import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { onIdTokenChanged } from 'firebase/auth'
import { api, setRequestAccount } from './api'
import { firebaseAuth } from './firebase'

type Theme = 'system' | 'light' | 'dark'
type Health = { demo: boolean; aiAvailable: boolean }
type Session = { user: { id: string; email?: string; name?: string; emailVerified: boolean } }
const SessionContext = createContext<{
  session: Session | null; loading: boolean; demo: boolean; aiAvailable: boolean; name: string
  preview: boolean; setPreview: (value: boolean) => void
  theme: Theme; setTheme: (theme: Theme) => void
}>({ session: null, loading: true, demo: false, aiAvailable: false, name: '', preview: false, setPreview: () => {}, theme: 'system', setTheme: () => {} })

export function SessionProvider({ children }: { children: ReactNode }) {
  const [authentication, setAuthentication] = useState<{ session: Session | null; loading: boolean }>({
    session: null, loading: Boolean(firebaseAuth),
  })
  const session = authentication.session?.user.id === firebaseAuth?.currentUser?.uid ? authentication.session : null
  const [health, setHealth] = useState<Health | null>(null)
  const [preview, updatePreview] = useState(() => sessionStorage.getItem('pixelhire.preview') === 'true')
  const [theme, updateTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('pixelhire.theme')
    return saved === 'dark' || saved === 'light' ? saved : 'system'
  })

  useEffect(() => {
    const controller = new AbortController()
    void api<Health>('/health', { signal: controller.signal }).then(setHealth).catch(() => {
      if (!controller.signal.aborted) setHealth({ demo: false, aiAvailable: false })
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const auth = firebaseAuth
    if (!auth) return
    let revision = 0
    let observedUser: string | null = null
    const unsubscribe = onIdTokenChanged(auth, user => {
      const observed = ++revision
      if (!user) {
        observedUser = null
        setRequestAccount(null)
        setAuthentication({ session: null, loading: false })
        return
      }
      if (observedUser !== user.uid) {
        observedUser = user.uid
        setRequestAccount(null)
        setAuthentication({ session: null, loading: true })
      }
      const identity = { id: user.uid, email: user.email ?? undefined, name: user.displayName ?? undefined }
      const accept = (emailVerified: boolean) => {
        if (observed !== revision || auth.currentUser !== user) return
        setRequestAccount(emailVerified ? user.uid : null)
        setAuthentication({ session: { user: { ...identity, emailVerified } }, loading: false })
      }
      if (!user.emailVerified) accept(false)
      else {
        // Reloading account details can report verification before a new ID token carries the claim.
        void user.getIdTokenResult().then(result => accept(result.claims.email_verified === true)).catch(() => accept(false))
      }
    })
    return () => { revision++; unsubscribe(); setRequestAccount(null) }
  }, [])

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      document.documentElement.dataset.theme = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme])

  return <SessionContext.Provider value={{
    session, loading: authentication.loading || Boolean(authentication.session && !session) || !health,
    demo: Boolean(health?.demo), aiAvailable: Boolean(health?.aiAvailable),
    preview: Boolean(health?.demo && preview),
    name: session?.user.name || session?.user.email?.split('@')[0] || 'there',
    setPreview: (value) => { sessionStorage.setItem('pixelhire.preview', String(value)); updatePreview(value) },
    theme,
    setTheme: (value) => { localStorage.setItem('pixelhire.theme', value); updateTheme(value) },
  }}>{children}</SessionContext.Provider>
}

export function useSession() { return useContext(SessionContext) }
