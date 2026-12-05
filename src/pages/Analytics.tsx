import { useState } from 'react'
import { Activity, Award, CalendarDays, CheckCircle2, Clock3, Flame, Target, TrendingUp } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { scoreKeys, type Analytics as AnalyticsData } from '../../shared/contracts'
import { api } from '../lib/api'
import { duration, Empty, PageHeading, Problem, Spinner, useQuery } from '../ui'
import { CoverageNotice, Filters, useTimezone } from './Practice'
import { skillNames } from './Results'

const palette = ['var(--workspace-chart-1)', 'var(--workspace-chart-2)', 'var(--workspace-chart-3)', 'var(--workspace-chart-4)', 'var(--workspace-chart-5)']
const ticks = { fill: 'var(--text-muted)', fontSize: 12 }
const tooltip = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--ink)' }

export default function Analytics() {
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [selectedCompetency, setSelectedCompetency] = useState('')
  const timezone = useTimezone()
  const query = new URLSearchParams(Object.entries({ ...filters, timezone }).filter(([, value]) => value)).toString()
  const result = useQuery(signal => api<AnalyticsData>(`/analytics?${query}`, { signal }), query)
  const stats = result.data
  const series = stats?.trend.map(item => ({ date: item.date, score: item.score, ...item.skills })) ?? []
  const competencyGroups = new Map<string, NonNullable<typeof stats>['competencies']>()
  for (const item of stats?.competencies ?? []) {
    const key = `${item.career} · ${item.position} · ${item.name}`
    const group = competencyGroups.get(key) ?? []
    group.push(item)
    competencyGroups.set(key, group)
  }
  const active = competencyGroups.has(selectedCompetency) ? selectedCompetency : competencyGroups.keys().next().value
  const competencies = active ? competencyGroups.get(active) : undefined
  const tiles = stats ? [
    [Activity, 'Interviews', stats.total], [CheckCircle2, 'Completed', stats.completed],
    [Target, 'Average evaluated score', stats.averageScore ?? '—'], [Award, 'Highest evaluated score', stats.highestScore ?? '—'],
    [Clock3, 'Practice duration', duration(stats.practiceSeconds)], [Flame, 'Practice streak', `${stats.streak}d`],
    [TrendingUp, 'Last 7 days', stats.weeklyActivity], [CalendarDays, 'Last 30 days', stats.monthlyActivity],
  ] as const : []

  return <div className="workspace-stack workspace-analytics"><PageHeading title="Performance analytics">Date filters use the completion date for finished interviews and the start date for open interviews.</PageHeading>
    <section className="panel content-panel workspace-filter-panel"><Filters values={filters} change={value => { setFilters(value); setSelectedCompetency('') }}/></section>
    {result.loading && !stats && <Spinner/>}{result.error && <Problem error={result.error} retry={result.reload}/>}
    {stats?.coverage && <CoverageNotice scanned={stats.coverage.scanned}/>}
    {stats && <><div className="stat-grid workspace-stats workspace-analytics-stats">{tiles.map(([Icon, label, value]) => <article className="panel stat" key={label}><span className="feature-icon"><Icon size={18} aria-hidden="true"/></span><strong>{value}</strong><p>{label}</p></article>)}</div>
    <div className="chart-grid workspace-panels">
      <section className="panel content-panel chart"><h2>Overall score trend</h2>{series.length ? <ResponsiveContainer width="100%" height={240} minWidth={0}><LineChart data={series}><CartesianGrid stroke="var(--border)" strokeDasharray="4 4"/><XAxis dataKey="date" tick={ticks}/><YAxis domain={[0, 100]} tick={ticks}/><Tooltip contentStyle={tooltip}/><Line type="monotone" dataKey="score" name="Practice score" stroke={palette[0]} strokeWidth={3}/></LineChart></ResponsiveContainer> : <Empty title="No evaluated interviews"/>}</section>
      <section className="panel content-panel chart"><h2>Common skills over time</h2>{series.length ? <ResponsiveContainer width="100%" height={240} minWidth={0}><LineChart data={series}><XAxis dataKey="date" tick={ticks}/><YAxis domain={[0, 100]} tick={ticks}/><Tooltip contentStyle={tooltip}/><Legend/>{scoreKeys.map((key, index) => <Line key={key} type="monotone" dataKey={key} name={skillNames[key]} stroke={palette[index]} strokeWidth={2}/>)}</LineChart></ResponsiveContainer> : <Empty title="No skill scores to chart"/>}</section>
      <Distribution heading="Interview activity" values={stats.activity} x="date"/>
      <Distribution heading="Interview types" values={stats.types} x="name"/>
      <Distribution heading="Career fields" values={stats.careers} x="name"/>
      <section className="panel content-panel chart"><h2>Professional competency trend</h2>{competencies?.length ? <>
        <label>Competency<select value={active} onChange={event => setSelectedCompetency(event.target.value)}>{Array.from(competencyGroups.keys()).map(key => <option key={key} value={key}>{key}</option>)}</select></label>
        <ResponsiveContainer width="100%" height={220} minWidth={0}><LineChart data={competencies}><XAxis dataKey="date" tick={ticks}/><YAxis domain={[0, 100]} tick={ticks}/><Tooltip contentStyle={tooltip}/><Line dataKey="score" stroke={palette[0]} strokeWidth={3}/></LineChart></ResponsiveContainer></> : <Empty title="No competency scores yet"/>}</section>
    </div></>}
  </div>
}

function Distribution({ heading, values, x }: { heading: string; values: { count: number }[]; x: string }) {
  return <section className="panel content-panel chart"><h2>{heading}</h2>{values.length ? <ResponsiveContainer width="100%" height={240} minWidth={0}><BarChart data={values}><XAxis dataKey={x} tick={ticks}/><YAxis tick={ticks} allowDecimals={false}/><Tooltip contentStyle={tooltip}/><Bar dataKey="count" name="Interviews" fill={palette[0]} radius={[5,5,0,0]}/></BarChart></ResponsiveContainer> : <Empty title="No activity for these filters"/>}</section>
}
