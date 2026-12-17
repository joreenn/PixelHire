import type { Evaluation } from '../../shared/contracts'

const setupPrefix = 'pixelhire.setup.'
const demoSetupKey = `${setupPrefix}v2.demo`

export function practiceSetupPath(interviewId: string, suggested = false) {
  const params = new URLSearchParams({ from: interviewId })
  if (suggested) params.set('suggested', '1')
  return `/interview/setup?${params}`
}

export function setupDraftKey(userId?: string) {
  // Earlier drafts could have been seeded from another account's browser history.
  return userId ? `${setupPrefix}v2.account/${encodeURIComponent(userId)}` : demoSetupKey
}

export function clearSetupDrafts(userId: string) {
  const key = setupDraftKey(userId)
  for (const stored of Object.keys(sessionStorage)) {
    if (stored === key || stored.startsWith(`${key}/`)) sessionStorage.removeItem(stored)
  }
  sessionStorage.removeItem(`${setupPrefix}${userId}`)
}

export function clearInactiveSetupDrafts(userId?: string) {
  const activeKey = userId ? setupDraftKey(userId) : undefined
  for (const key of Object.keys(sessionStorage)) {
    if (!key.startsWith(setupPrefix) || key === demoSetupKey || key.startsWith(`${demoSetupKey}/`)) continue
    if (activeKey && (key === activeKey || key.startsWith(`${activeKey}/`))) continue
    sessionStorage.removeItem(key)
  }
}

export function suggestedPractice(evaluation: Evaluation | null) {
  if (evaluation?.status !== 'completed' || !evaluation.coverage.length) return null
  const score = (skill: Evaluation['coverage'][number]) => evaluation.categoryScores[skill] ?? 100
  const focus = evaluation.coverage.reduce((weakest, skill) => score(skill) < score(weakest) ? skill : weakest)
  const interviewType = focus === 'knowledge' ? 'technical' : focus === 'structure' || focus === 'completeness' ? 'behavioral' : 'general'
  return { focus, interviewType } as const
}
