import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { AudioLines, Moon, Sun, CircleAlert, PanelTop, LoaderCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSession } from './lib/session'

export function Brand() {
  return <Link to="/" className="brand" aria-label="PixelHire home"><span className="brand-mark"><AudioLines size={19} strokeWidth={2.6}/></span><span>Pixel<span>Hire</span></span></Link>
}

export function ThemeToggle() {
  const { setTheme } = useSession()
  return <button type="button" className="icon-button theme-button" aria-label="Toggle color theme" onClick={() => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')}><span className="theme-light"><Moon size={18}/></span><span className="theme-dark"><Sun size={18}/></span></button>
}

const labels: Record<string, string> = {
  internship: 'OJT or internship', hr: 'HR', alex: 'Alex', sarah: 'Sarah',
  'en-PH': 'English (Philippines)', 'en-US': 'English (US)', 'en-GB': 'English (UK)',
  'completed-without-evaluation': 'Completed without AI evaluation',
}
export function title(value: string) {
  return labels[value] ?? value.replaceAll('-', ' ').replace(/^\w/, character => character.toUpperCase())
}

export function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  if (!minutes) return `${seconds}s`
  if (minutes < 60) return `${minutes}m`
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

export function formatDate(date: string, timeZone?: string) {
  return new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone }).format(new Date(date))
}

export function Spinner({ text = 'Loading…' }: { text?: string }) {
  return <div className="state loading-state" role="status"><LoaderCircle className="spin" size={20}/>{text}</div>
}

export function Problem({ error, retry }: { error: string; retry?: () => void }) {
  return <div className="notice notice-error" role="alert"><CircleAlert size={19}/><span>{error}</span>{retry && <button type="button" className="text-button" onClick={retry}>Try again</button>}</div>
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="state empty-state"><span className="feature-icon"><PanelTop size={21}/></span><h3>{title}</h3>{children}</div>
}

export function PageHeading({ eyebrow, title, children, actions }: { eyebrow?: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return <div className="page-heading"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{children && <p>{children}</p>}</div>{actions}</div>
}

export function useQuery<T>(request: (signal: AbortSignal) => Promise<T>, key: string) {
  const [result, setResult] = useState<{ key: string; version: number; data: T | null; error: string } | null>(null)
  const [version, reload] = useState(0)
  const fetchQuery = useEffectEvent(request)
  useEffect(() => {
    const controller = new AbortController()
    void fetchQuery(controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ key, version, data, error: '' })
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setResult({ key, version, data: null, error: cause instanceof Error ? cause.message : 'Something went wrong.' })
    })
    return () => controller.abort()
  }, [key, version])
  const current = result?.key === key ? result : null
  return { data: current?.data ?? null, error: current?.version === version ? current.error : '', loading: current?.version !== version, reload: () => reload(previous => previous + 1) }
}
