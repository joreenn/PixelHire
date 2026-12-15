import { z } from 'zod'
import { difficulties, historyFilterLengths, interviewTypes, statuses, type Analytics, type HistoryItem, type HistoryPage } from '../shared/contracts.ts'
import { ApiError, parse } from './http.ts'
import {
  compareHistory, decodeHistoryCursor, historyScanLimit, historyTimestamp,
  type HistoryEntry, type HistoryReadWindow, type InterviewRepository,
} from './persistence.ts'

const number = z.string().regex(/^\d{1,5}$/).transform(Number)
const score = number.pipe(z.number().min(0).max(100))
const dayMilliseconds = 86_400_000
const filterSchema = z.object({
  career: z.string().max(historyFilterLengths.career).optional(),
  position: z.string().max(historyFilterLengths.position).optional(),
  specialization: z.string().max(historyFilterLengths.specialization).optional(),
  type: z.enum(interviewTypes).optional(), difficulty: z.enum(difficulties).optional(), status: z.enum(statuses).optional(),
  from: z.iso.date().optional(), to: z.iso.date().optional(), minScore: score.optional(), maxScore: score.optional(),
  page: number.pipe(z.number().min(1)).optional(), pageSize: number.pipe(z.number().min(1).max(100)).optional(),
  sort: z.enum(['newest', 'oldest', 'highest', 'lowest', 'longest', 'score-desc', 'score-asc', 'duration']).optional(),
  cursor: z.string().max(256).optional(),
  timezone: z.string().max(80).optional(),
})

type Filters = z.infer<typeof filterSchema>
function filterValues(params: URLSearchParams) {
  const values = Object.fromEntries([...params.entries()].filter(([, value]) => value !== ''))
  const filters = parse(filterSchema, values)
  if ((filters.from && filters.to && filters.from > filters.to) ||
    (filters.minScore !== undefined && filters.maxScore !== undefined && filters.minScore > filters.maxScore)) {
    throw new ApiError(400, 'invalid_filter_range', 'The filter start must be before the end.')
  }
  return filters
}

function readWindow(filters: Filters, basis: HistoryReadWindow['basis']): HistoryReadWindow {
  // Include all timezones in the Firestore query, then check exact local days on the returned rows.
  return {
    basis,
    ...(filters.from && filters.from > '0001-01-01' && { from: new Date(Date.parse(filters.from) - dayMilliseconds).toISOString() }),
    ...(filters.to && filters.to < '9999-12-30' && { before: new Date(Date.parse(filters.to) + 2 * dayMilliseconds).toISOString() }),
  }
}

function makeCalendar(timezone: string) {
  let formatter: Intl.DateTimeFormat
  try {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
  } catch {
    throw new ApiError(400, 'invalid_timezone', 'Choose a valid IANA timezone.')
  }
  return (date: string | Date) => {
    const parts = formatter.formatToParts(typeof date === 'string' ? new Date(date) : date)
    return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type)?.value).join('-')
  }
}

function matchesName(value: string, query?: string, id?: string) {
  const normalized = query?.trim().toLowerCase()
  return !normalized || id?.toLowerCase() === normalized || value.toLowerCase().includes(normalized)
}

function match(item: HistoryItem, filter: Filters, date: string) {
  const { session, score } = item
  return matchesName(session.careerField, filter.career, session.config.careerFieldId) &&
    matchesName(session.jobPosition, filter.position, session.config.jobPositionId) &&
    matchesName(session.config.specialization, filter.specialization) &&
    (!filter.type || session.config.interviewType === filter.type) && (!filter.difficulty || session.config.difficulty === filter.difficulty) &&
    (!filter.status || session.status === filter.status) && (!filter.from || date >= filter.from) && (!filter.to || date <= filter.to) &&
    (filter.minScore === undefined || (score !== null && score >= filter.minScore)) && (filter.maxScore === undefined || (score !== null && score <= filter.maxScore))
}

export async function history(repo: InterviewRepository, params: URLSearchParams, timezone: string): Promise<HistoryPage> {
  const filters = filterValues(params)
  const day = makeCalendar(filters.timezone || timezone)
  const page = filters.page ?? 1
  const pageSize = filters.pageSize ?? 10
  const sort = filters.sort ?? 'newest'
  const filtered = filters.career?.trim() || filters.position?.trim() || filters.specialization?.trim() || filters.type ||
    filters.difficulty || filters.status || filters.from || filters.to || filters.minScore !== undefined || filters.maxScore !== undefined
  if (!filtered && (sort === 'newest' || sort === 'oldest')) {
    const cursor = filters.cursor ? decodeHistoryCursor(filters.cursor, sort) : undefined
    if (cursor === null) throw new ApiError(400, 'invalid_cursor', 'Reload your interview history to continue.')
    return repo.readHistoryPage({ page, pageSize, sort, cursor })
  }
  if (filters.cursor) throw new ApiError(400, 'invalid_cursor', 'Restart from page one when changing the history filters.')
  const { entries, truncated } = await repo.readHistory(historyScanLimit, readWindow(filters, 'startedAt'))
  const items = entries.map(({ item }) => item).filter((item) => match(item, filters, day(item.session.startedAt)))
  const compare = (a: HistoryItem, b: HistoryItem) => compareHistory(a, b)
  items.sort((a, b) => {
    switch (sort) {
      case 'oldest': return compare(b, a)
      case 'highest':
      case 'score-desc': return (b.score ?? -1) - (a.score ?? -1) || compare(a, b)
      case 'lowest':
      case 'score-asc': return (a.score ?? 101) - (b.score ?? 101) || compare(a, b)
      case 'longest':
      case 'duration': return b.session.durationSeconds - a.session.durationSeconds || compare(a, b)
      default: return compare(a, b)
    }
  })
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize,
    ...(truncated ? { coverage: { scanned: entries.length } } : {}),
  }
}

function distribution(items: HistoryEntry[], choose: (value: HistoryEntry) => string) {
  const counts = new Map<string, number>()
  for (const item of items) {
    const name = choose(item)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

function offsetDay(day: string, diff: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + diff * dayMilliseconds).toISOString().slice(0, 10)
}

function activityTimestamp(item: HistoryItem) {
  return historyTimestamp(item, 'completion')
}

function frequentImprovements(entries: HistoryEntry[]) {
  const counts = new Map<string, { name: string; count: number }>()
  for (const { evaluation } of entries) {
    const seen = new Set<string>()
    for (const text of evaluation?.improvementAreas ?? []) {
      const name = text.trim().replace(/\s+/g, ' ')
      const key = name.toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      const existing = counts.get(key)
      counts.set(key, { name: existing?.name ?? name, count: (existing?.count ?? 0) + 1 })
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 5).map(({ name }) => name)
}

export async function analytics(repo: InterviewRepository, params: URLSearchParams, timezone: string, revision?: string | void): Promise<Analytics> {
  const filters = filterValues(params)
  const zone = filters.timezone || timezone
  const day = makeCalendar(zone)
  const today = day(new Date())
  const load = async () => {
    const { entries, truncated } = await repo.readHistory(historyScanLimit, readWindow(filters, 'completion'))
    return analyticsSummary(entries, truncated, filters, day, today)
  }
  if (typeof revision !== 'string' || !repo.cachedAnalytics) return load()

  const key = JSON.stringify([zone, today, filters.from, filters.to, filters.type, filters.difficulty, filters.status,
    filters.minScore, filters.maxScore, filters.career?.trim().toLowerCase(), filters.position?.trim().toLowerCase(),
    filters.specialization?.trim().toLowerCase()])
  return repo.cachedAnalytics(revision, key, load)
}

function analyticsSummary(entries: HistoryEntry[], truncated: boolean, filters: Filters, day: ReturnType<typeof makeCalendar>, today: string): Analytics {
  const data = entries.filter(({ item }) => match(item, filters, day(activityTimestamp(item))))
  const completed = data.filter(({ item }) => ['completed', 'completed-without-evaluation'].includes(item.session.status))
  const scores = data.flatMap(({ item, evaluation }) => item.score !== null && evaluation?.status === 'completed'
    ? [{ date: activityTimestamp(item), score: item.score, skills: evaluation.categoryScores }] : [])
    .sort((a, b) => a.date.localeCompare(b.date)).map((entry) => ({ ...entry, date: day(entry.date) }))
  const evaluated = data.filter(({ evaluation }) => evaluation?.status === 'completed')
  const active = completed.map(({ item }) => day(activityTimestamp(item)))
  const weekStart = offsetDay(today, -6)
  const monthStart = offsetDay(today, -29)
  const completedDays = new Set(active)
  let anchor = completedDays.has(today) ? today : offsetDay(today, -1)
  let streak = 0
  while (completedDays.has(anchor)) {
    streak += 1
    anchor = offsetDay(anchor, -1)
  }
  const recommendations = new Map<string, number>()
  for (const { evaluation } of evaluated) {
    for (const topic of evaluation?.recommendedStudyTopics || []) recommendations.set(topic, (recommendations.get(topic) ?? 0) + 1)
  }
  return {
    total: data.length, completed: completed.length, practiceSeconds: data.reduce((sum, { item }) => sum + item.session.durationSeconds, 0),
    averageScore: scores.length ? Math.round(scores.reduce((sum, row) => sum + row.score, 0) / scores.length) : null,
    highestScore: scores.length ? scores.reduce((best, row) => Math.max(best, row.score), 0) : null,
    streak, weeklyActivity: active.filter((date) => date >= weekStart && date <= today).length,
    monthlyActivity: active.filter((date) => date >= monthStart && date <= today).length,
    trend: scores,
    activity: distribution(completed, ({ item }) => day(activityTimestamp(item)))
      .map(({ name, count }) => ({ date: name, count })).sort((a, b) => a.date.localeCompare(b.date)),
    careers: distribution(data, ({ item }) => item.session.careerField), types: distribution(data, ({ item }) => item.session.config.interviewType),
    competencies: evaluated.flatMap(({ item, evaluation }) => evaluation?.professionalCompetencies.map(({ name, score }) => ({
      career: item.session.careerField, position: item.session.jobPosition, date: day(activityTimestamp(item)), name, score,
    })) || []).sort((a, b) => a.date.localeCompare(b.date)),
    recommendations: [...recommendations.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name]) => name),
    improvementAreas: frequentImprovements(evaluated),
    ...(truncated ? { coverage: { scanned: entries.length } } : {}),
  }
}
