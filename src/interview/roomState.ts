import type { InterviewDetail } from '../../shared/contracts'
import type { CharacterState } from './InterviewerAvatar'

export const transitions = {
  IDLE: ['INITIALIZING'],
  INITIALIZING: ['PRELOADING_ASSETS', 'COMPLETED', 'ERROR'],
  PRELOADING_ASSETS: ['GREETING', 'ASKING_QUESTION', 'LISTENING', 'PAUSED', 'COMPLETING', 'COMPLETED', 'ERROR'],
  GREETING: ['ASKING_QUESTION', 'LISTENING', 'PAUSED', 'COMPLETING', 'COMPLETED', 'ERROR'],
  GENERATING_QUESTION: ['ASKING_QUESTION', 'LISTENING', 'PAUSED', 'COMPLETING', 'COMPLETED', 'ERROR'],
  ASKING_QUESTION: ['ASKING_QUESTION', 'LISTENING', 'PAUSED', 'COMPLETING', 'COMPLETED', 'ERROR'],
  LISTENING: ['ASKING_QUESTION', 'ANSWER_REVIEW', 'PROCESSING_ANSWER', 'PAUSED', 'COMPLETING', 'COMPLETED', 'ERROR'],
  ANSWER_REVIEW: ['ASKING_QUESTION', 'LISTENING', 'PROCESSING_ANSWER', 'PAUSED', 'COMPLETING', 'COMPLETED', 'ERROR'],
  PROCESSING_ANSWER: ['GENERATING_QUESTION', 'LISTENING', 'PAUSED', 'COMPLETING', 'COMPLETED', 'ERROR'],
  PAUSED: ['ASKING_QUESTION', 'LISTENING', 'COMPLETING', 'COMPLETED', 'ERROR'],
  COMPLETING: ['COMPLETED', 'ERROR'],
  COMPLETED: [],
  ERROR: ['INITIALIZING', 'GENERATING_QUESTION', 'ASKING_QUESTION', 'LISTENING', 'PROCESSING_ANSWER', 'PAUSED', 'COMPLETING', 'COMPLETED'],
} as const

export type RoomPhase = keyof typeof transitions

export function canTransition(from: RoomPhase, to: RoomPhase) {
  return from === to || (transitions[from] as readonly RoomPhase[]).includes(to)
}

export function currentQuestion(detail: InterviewDetail | undefined) {
  if (!detail) return undefined
  const question = detail.questions.find((item) => item.number === detail.session.currentQuestionNumber)
  return question && !detail.answers.some((answer) => answer.questionId === question.id) ? question : undefined
}

export function formatClock(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(total / 3_600)
  const minutes = Math.floor(total / 60) % 60
  const remainder = total % 60
  return [hours ? String(hours) : undefined, String(minutes).padStart(2, '0'), String(remainder).padStart(2, '0')].filter(Boolean).join(':')
}

export const roomActivity: Record<RoomPhase, { label: string; avatar: CharacterState }> = {
  IDLE: { label: 'Preparing interview', avatar: 'idle' },
  INITIALIZING: { label: 'Preparing interview', avatar: 'idle' },
  PRELOADING_ASSETS: { label: 'Loading interviewer', avatar: 'idle' },
  GREETING: { label: 'Welcoming you', avatar: 'greeting' },
  GENERATING_QUESTION: { label: 'Preparing next question', avatar: 'thinking' },
  ASKING_QUESTION: { label: 'Interviewer speaking', avatar: 'speaking' },
  LISTENING: { label: 'Ready for your answer', avatar: 'listening' },
  ANSWER_REVIEW: { label: 'Review your answer', avatar: 'listening' },
  PROCESSING_ANSWER: { label: 'Saving your answer', avatar: 'thinking' },
  PAUSED: { label: 'Interview paused', avatar: 'idle' },
  COMPLETING: { label: 'Preparing your report', avatar: 'closing' },
  COMPLETED: { label: 'Interview complete', avatar: 'smiling' },
  ERROR: { label: 'Interview needs attention', avatar: 'idle' },
}
