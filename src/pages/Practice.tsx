import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react'
import { Activity, Award, CalendarDays, ClipboardList, Clock3, Flame, ListFilter, Plus, Target, Video } from 'lucide-react'
import { Link } from 'react-router-dom'
import { difficulties, historyFilterLengths, interviewTypes, statuses, type Analytics, type HistoryItem, type HistoryPage } from '../../shared/contracts'
import { api } from '../lib/api'
import { loadProfile } from '../lib/preferences'
import { practiceSetupPath } from '../lib/practice'
import { useSession } from '../lib/session'
import { duration, Empty, formatDate, PageHeading, Problem, Spinner, title, useQuery } from '../ui'
import './workspace.css'

const DashboardCharts = lazy(() => import('./DashboardCharts'))

export function useTimezone() {
  const { session, name } = useSession()
  return useQuery(signal => loadProfile(session?.user.id, name, signal), `profile-timezone-${session?.user.id ?? 'demo'}`).data?.timezone ?? 'Asia/Manila'
}

export function CoverageNotice({ scanned }: { scanned: number }) {
  return <p className="notice" role="status">This view is based on {scanned.toLocaleString()} interviews. Narrow the date range in History or Analytics to include older matches.</p>
}

export function Dashboard() {
  const { name, preview, session } = useSession()
  const profile = useQuery(signal => loadProfile(session?.user.id, name, signal), `dashboard-profile-${session?.user.id}`)
  const timezone = profile.data?.timezone ?? 'Asia/Manila'
  const statsReady = !profile.loading
  const analytics = useQuery(signal => statsReady ? api<Analytics>(`/analytics?timezone=${encodeURIComponent(timezone)}`, { signal }) : Promise.resolve(null), `dashboard-analytics-${statsReady}-${timezone}`)
  const history = useQuery(signal => api<HistoryPage>('/interviews?pageSize=5', { signal }), 'dashboard-history')
  const displayName = profile.data?.full_name.split(' ')[0] || name.split(' ')[0]
  const stats = analytics.data
  const score = (value: number | null) => value === null ? '—' : `${value.toFixed(0)} / 100`
  const tiles = stats ? [
    [CalendarDays, 'Completed interviews', stats.completed], [Target, 'Average score', score(stats.averageScore)],
    [Award, 'Highest score', score(stats.highestScore)], [Clock3, 'Practice time', duration(stats.practiceSeconds)],
    [Flame, 'Practice streak', `${stats.streak} ${stats.streak === 1 ? 'day' : 'days'}`],
  ] as const : []
  return <div className="workspace-stack workspace-dashboard">
    <section className="workspace-welcome">
      <div className="workspace-welcome-copy">
        <h1>{preview ? 'Welcome to PixelHire' : `Welcome, ${displayName}`}</h1>
        <p>Practice at your pace and see how your answers improve.</p>
        <Link className="button workspace-welcome-action" to="/interview/setup"><Plus size={17} aria-hidden="true"/> Start New Interview</Link>
      </div>
      <div className="workspace-welcome-art" aria-hidden="true">
        <div className="workspace-portrait workspace-portrait-alex"><img src="/avatars/alex/idle.png" alt="" width="112" height="112"/></div>
        <div className="workspace-portrait workspace-portrait-sarah"><img src="/avatars/sarah/idle.png" alt="" width="136" height="136"/></div>
        <span className="workspace-video-icon"><Video size={21}/></span>
      </div>
    </section>
    {preview && <div className="notice demo-notice">Local demo · Practice data is temporary and AI evaluation is disabled.</div>}
    {(!statsReady || analytics.loading) && !stats && <Spinner text="Loading practice statistics…"/>}
    {analytics.error && <Problem error={analytics.error} retry={analytics.reload}/>}
    {stats?.coverage && <CoverageNotice scanned={stats.coverage.scanned}/>}
    {stats && <div className="stat-grid workspace-stats">{tiles.map(([Icon, label, value]) => <article className="panel stat" key={label}><span className="feature-icon"><Icon size={18} aria-hidden="true"/></span><strong>{value}</strong><p>{label}</p></article>)}</div>}
    {stats && (stats.trend.length > 0 ? (
      <Suspense fallback={<Spinner text="Loading performance charts…"/>}><DashboardCharts trend={stats.trend}/></Suspense>
    ) : (
      <div className="dashboard-panels workspace-panels">
        <section className="panel content-panel workspace-quiet-panel"><span className="feature-icon"><Activity size={18} aria-hidden="true"/></span><h2>Interview score trend</h2><p className="muted">Complete an evaluated interview to see your first score.</p></section>
        <section className="panel content-panel workspace-quiet-panel"><span className="feature-icon"><Target size={18} aria-hidden="true"/></span><h2>Skill category performance</h2><p className="muted">Skill scores will appear as you complete evaluated interviews.</p></section>
      </div>
    ))}
    <div className="dashboard-panels workspace-panels"><section className="panel content-panel workspace-quiet-panel"><span className="feature-icon"><CalendarDays size={18} aria-hidden="true"/></span><h2>Practice activity</h2>
      {stats && stats.activity.length > 0 ? <><div className="activity-row"><Activity size={19}/> <span>Last 7 days <strong>{stats.weeklyActivity}</strong></span><span>Last 30 days <strong>{stats.monthlyActivity}</strong></span></div><ul className="plain-list">{stats.careers.slice(0, 4).map(career => <li key={career.name}><span>{career.name}</span><strong>{career.count}</strong></li>)}</ul><Link to="/analytics">View performance analytics</Link></> : <p className="muted">Your practice activity will appear here after your first session.</p>}
    </section><section className="panel content-panel workspace-quiet-panel"><span className="feature-icon"><ClipboardList size={18} aria-hidden="true"/></span><h2>What to practice next</h2>{stats?.recommendations.length ? <ul>{stats.recommendations.slice(0, 5).map(recommendation => <li key={recommendation}>{recommendation}</li>)}</ul> : <p className="muted">Complete an evaluated interview to see recommendations based on your answers.</p>}{Boolean(stats?.improvementAreas?.length) && <><h3 className="subheading">Recurring feedback</h3><ul>{stats?.improvementAreas?.map(area => <li key={area}>{area}</li>)}</ul></>}</section></div>
    <section className="panel content-panel workspace-recent"><div className="row-heading"><h2>Recent interviews</h2><Link to="/history">View history</Link></div>
      {history.loading && !history.data && <Spinner/>}{history.error && <Problem error={history.error} retry={history.reload}/>}
      {history.data && (history.data.items.length ? <InterviewTable items={history.data.items} timezone={timezone}/> : <Empty title="Your first practice is waiting"><Link className="button primary" to="/interview/setup">Set Up an Interview</Link></Empty>)}
    </section>
  </div>
}

export function History() {
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [page, setPage] = useState(1)
  const [cursors, setCursors] = useState<(string | undefined)[]>([])
  const [removing, setRemoving] = useState<string | null>(null)
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const timezone = useTimezone()
  const params = new URLSearchParams(Object.entries({ ...filters, page: String(page), pageSize: '10', timezone }).filter(([, value]) => value))
  const cursor = cursors[page - 1]
  if (cursor) params.set('cursor', cursor)
  const query = params.toString()
  const result = useQuery(signal => api<HistoryPage>(`/interviews?${query}`, { signal }), query)
  const pageCount = result.data ? Math.ceil(result.data.total / result.data.pageSize) : 0
  const hasNext = Boolean(result.data?.nextCursor) || page < pageCount

  function update(values: Record<string, string>) { setFilters(values); setPage(1); setCursors([]) }

  function nextPage() {
    const cursor = result.data?.nextCursor
    setCursors(current => [...current.slice(0, page), cursor])
    setPage(page + 1)
  }
  async function remove() {
    if (!removing || working) return
    setWorking(true); setError('')
    try {
      await api(`/interviews/${removing}`, { method: 'DELETE' })
      setRemoving(null); setMessage('Interview deleted.')
      if (page > 1 && result.data?.items.length === 1) setPage(page - 1)
      else result.reload()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not delete the interview.') }
    finally { setWorking(false) }
  }

  return <div className="workspace-stack"><PageHeading title="Interview history" actions={<Link className="button primary" to="/interview/setup"><Plus size={17} aria-hidden="true"/> New Interview</Link>}>Resume a session or review your practice and feedback.</PageHeading>
    <section className="panel content-panel workspace-filter-panel"><Filters values={filters} change={update} history/></section>
    <section className="panel content-panel workspace-recent" aria-label="Saved interviews">
      {result.loading && <Spinner/>}{result.error && <Problem error={result.error} retry={result.reload}/>}
      {message && <div className="notice" role="status">{message}</div>}
      {result.data?.coverage && <CoverageNotice scanned={result.data.coverage.scanned}/>}
      {!result.loading && result.data && (result.data.items.length ? <InterviewTable items={result.data.items} timezone={timezone} remove={id => { setError(''); setMessage(''); setRemoving(id) }}/> : <Empty title="No interviews found"><p>Try clearing your filters or start a new practice.</p></Empty>)}
      {result.data && (page > 1 || hasNext) && <div className="pagination"><button type="button" className="button secondary" disabled={page <= 1 || result.loading} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.max(page, pageCount)}</span><button type="button" className="button secondary" disabled={!hasNext || result.loading} onClick={nextPage}>Next</button></div>}
    </section>
    {removing && <Confirm title="Delete this interview?" cancel={() => setRemoving(null)} confirm={() => void remove()} working={working} error={error}>The transcript and evaluation will be removed from your history.</Confirm>}
  </div>
}

export function Filters({ values, change, history = false }: { values: Record<string, string>; change: (values: Record<string, string>) => void; history?: boolean }) {
  const [form, setForm] = useState(values)
  const textFields = [['career', 'Career field'], ['position', 'Job position'], ['specialization', 'Specialization']] as const
  const set = (key: string, value: string) => setForm(current => ({ ...current, [key]: value }))
  return <form className="filters workspace-filters" onSubmit={event => { event.preventDefault(); change(form) }}>
    <h2><ListFilter size={17} aria-hidden="true"/> Filters</h2>
    <div className="form-grid filter-grid">{textFields.map(([key, label]) => <label key={key}>{label}<input value={form[key] ?? ''} maxLength={historyFilterLengths[key]} onChange={event => set(key, event.target.value)} /></label>)}
      <label>Interview type<select value={form.type ?? ''} onChange={event => set('type', event.target.value)}><option value="">All types</option>{interviewTypes.map(value => <option key={value} value={value}>{title(value)}</option>)}</select></label>
      <label>Difficulty<select value={form.difficulty ?? ''} onChange={event => set('difficulty', event.target.value)}><option value="">All difficulties</option>{difficulties.map(value => <option key={value} value={value}>{title(value)}</option>)}</select></label>
      <label>{history ? 'Start date from' : 'Completion date from'}<input type="date" value={form.from ?? ''} onChange={event => set('from', event.target.value)}/></label>
      <label>{history ? 'Start date to' : 'Completion date to'}<input type="date" min={form.from || undefined} value={form.to ?? ''} onChange={event => set('to', event.target.value)}/></label>
      {history && <><label>Status<select value={form.status ?? ''} onChange={event => set('status', event.target.value)}><option value="">All statuses</option>{statuses.map(value => <option key={value} value={value}>{title(value)}</option>)}</select></label>
        <label>Minimum score<input type="number" min="0" max="100" value={form.minScore ?? ''} onChange={event => set('minScore', event.target.value)}/></label>
        <label>Maximum score<input type="number" min={form.minScore || '0'} max="100" value={form.maxScore ?? ''} onChange={event => set('maxScore', event.target.value)}/></label>
        <label>Sort by<select value={form.sort ?? 'newest'} onChange={event => set('sort', event.target.value)}>{[['newest', 'Newest first'], ['oldest', 'Oldest first'], ['highest', 'Highest score'], ['lowest', 'Lowest score'], ['longest', 'Longest duration']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label></>}
    </div><div className="actions"><button type="submit" className="button primary">Apply Filters</button><button type="button" className="button secondary" onClick={() => { setForm({}); change({}) }}>Clear Filters</button></div>
  </form>
}

function InterviewTable({ items, timezone, remove }: { items: HistoryItem[]; timezone: string; remove?: (id: string) => void }) {
  return <div className="table-scroll workspace-table"><table><thead><tr><th scope="col">Position</th><th scope="col">Session</th><th scope="col">Started</th><th scope="col">Score</th><th scope="col">Actions</th></tr></thead><tbody>{items.map(({ session, score }) => {
    const active = session.status === 'in-progress' || session.status === 'paused'
    return <tr key={session.id}><td><strong>{session.jobPosition}</strong><small>{session.careerField}{session.config.specialization ? ` · ${session.config.specialization}` : ''}</small></td><td><span className={`workspace-session-status${active ? ' is-active' : ''}`}>{title(session.status)}</span><small>{title(session.config.interviewType)} · {title(session.config.interviewer)} · {title(session.config.difficulty)} · {duration(session.durationSeconds)}</small></td><td>{formatDate(session.startedAt, timezone)}</td><td><span className="workspace-table-score">{score === null ? '—' : `${score}/100`}</span></td>
      <td><div className="table-actions"><Link to={`/interview/${session.id}${active ? '' : '/results'}`}>{active ? 'Resume' : 'View Results'}</Link>{remove && <><Link to={`/interview/${session.id}/results#transcript`}>Transcript</Link><Link to={practiceSetupPath(session.id)}>Practice Again</Link><button type="button" className="text-button danger-text" onClick={() => remove(session.id)}>Delete</button></>}</div></td></tr>
  })}</tbody></table></div>
}

export function Confirm({ title, children, cancel, confirm, working, error }: { title: string; children: string; cancel: () => void; confirm: () => void; working: boolean; error?: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const messageId = useId()
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])
  return <dialog ref={dialog} className="panel confirmation" aria-labelledby={titleId} aria-describedby={messageId} onCancel={event => {
    event.preventDefault()
    if (!working) cancel()
  }}><h2 id={titleId}>{title}</h2><p id={messageId}>{children}</p>{error && <Problem error={error}/>}<div className="actions"><button type="button" autoFocus className="button secondary" disabled={working} onClick={cancel}>Cancel</button><button type="button" className="button danger" disabled={working} onClick={confirm}>{working ? 'Deleting…' : 'Delete'}</button></div></dialog>
}
