import type { AnswerInput } from '../../shared/contracts'
import { firebaseAuth } from './firebase'

const prefix = 'pixelhire.answer.v1/'
const demoPrefix = `${prefix}demo/`

export type AnswerDraft = { questionId: string; text: string; method: AnswerInput['method'] }

function ownerPrefix(userId?: string) {
  return userId ? `${prefix}account/${encodeURIComponent(userId)}/` : demoPrefix
}

export function answerDraftKey(userId: string | undefined, interviewId: string) {
  return `${ownerPrefix(userId)}${encodeURIComponent(interviewId)}`
}

function validDraft(value: unknown): value is AnswerDraft {
  if (typeof value !== 'object' || value === null) return false
  const draft = value as Partial<AnswerDraft>
  return typeof draft.questionId === 'string' && typeof draft.text === 'string' && Boolean(draft.text.trim()) &&
    (draft.method === 'text' || draft.method === 'voice' || draft.method === 'mixed')
}

export function readAnswerDrafts(key: string): AnswerDraft[] {
  try {
    const data: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    return Array.isArray(data) ? data.filter(validDraft) : []
  } catch {
    return []
  }
}

export function writeAnswerDrafts(userId: string | undefined, key: string, drafts: AnswerDraft[]) {
  if (userId && firebaseAuth?.currentUser?.uid !== userId) return
  try {
    if (!userId && sessionStorage.getItem('pixelhire.preview') === 'false') return
    if (drafts.length) sessionStorage.setItem(key, JSON.stringify(drafts))
    else sessionStorage.removeItem(key)
  } catch {
    // The room can keep editing in memory when browser storage is unavailable.
  }
}

function clearDraftsWhere(matches: (key: string) => boolean) {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (matches(key)) sessionStorage.removeItem(key)
    }
  } catch {
    // Storage restrictions should not interrupt sign-out.
  }
}

export function clearAnswerDrafts(userId?: string) {
  const owner = ownerPrefix(userId)
  clearDraftsWhere(key => key.startsWith(owner))
}

export function clearInactiveAnswerDrafts(userId?: string) {
  const active = ownerPrefix(userId)
  clearDraftsWhere(key => key.startsWith(`${prefix}account/`) && !key.startsWith(active))
}
