import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { scoreKeys, type Analytics, type ScoreKey } from '../../shared/contracts'

const names: Record<ScoreKey, string> = {
  relevance: 'Relevance',
  knowledge: 'Knowledge',
  communication: 'Communication',
  structure: 'Structure',
  completeness: 'Completeness',
}
const ticks = { fill: 'var(--text-muted)', fontSize: 12 }
const tooltip = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, color: 'var(--ink)', boxShadow: 'var(--shadow)' }
const dates = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const shortDate = (date: unknown) => typeof date === 'string' ? dates.format(new Date(date)) : ''

export default function DashboardCharts({ trend }: { trend: Analytics['trend'] }) {
  const recent = trend.slice(-12)
  const latest = recent.at(-1)
  const categories = scoreKeys.flatMap(key => {
    const values = trend.flatMap(({ skills }) => skills[key] === null ? [] : [skills[key]])
    if (!values.length) return []
    const average = values.reduce((sum, value) => sum + value, 0) / values.length
    return [{ name: names[key], score: Math.round(average * 10) / 10 }]
  })

  return <div className="dashboard-panels workspace-panels">
    <section className="panel content-panel chart" aria-label="Interview score trend">
      <h2>Interview score trend</h2>
      {latest && <p className="muted">{recent.length === 1 ? 'First evaluated interview' : `Most recent ${recent.length} evaluated interviews`} · Latest score <strong>{latest.score}/100</strong></p>}
      <ResponsiveContainer width="100%" height={210} minWidth={0}>
        <LineChart data={recent} margin={{ top: 14, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false}/>
          <XAxis dataKey="date" tick={ticks} tickFormatter={shortDate} minTickGap={16}/>
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={ticks}/>
          <Tooltip contentStyle={tooltip} labelFormatter={shortDate}/>
          <Line dataKey="score" name="Practice score" stroke="var(--accent)" strokeWidth={2.5} isAnimationActive={false}
            dot={{ r: recent.length === 1 ? 6 : 3, fill: 'var(--accent)', stroke: 'var(--surface)', strokeWidth: 1.5 }}/>
        </LineChart>
      </ResponsiveContainer>
    </section>
    <section className="panel content-panel chart" aria-label="Skill category performance">
      <h2>Skill category performance</h2>
      {categories.length ? <>
        <p className="muted">Average across interviews with a score in each category.</p>
        <ResponsiveContainer width="100%" height={210} minWidth={0}>
          <BarChart layout="vertical" data={categories} margin={{ top: 12, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" horizontal={false}/>
            <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={ticks}/>
            <YAxis type="category" dataKey="name" width={103} tick={ticks}/>
            <Tooltip contentStyle={tooltip}/>
            <Bar dataKey="score" name="Average score" fill="var(--accent)" barSize={13} radius={[0, 4, 4, 0]} isAnimationActive={false}/>
          </BarChart>
        </ResponsiveContainer>
      </> : <p className="muted">No common skill scores are available yet.</p>}
    </section>
  </div>
}
