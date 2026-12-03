import { scoreKeys, type Answer, type Evaluation, type InterviewDetail, type ScoreKey } from '../shared/contracts.ts'

const weights: Record<ScoreKey, number> = {
  relevance: 0.25,
  knowledge: 0.25,
  communication: 0.20,
  structure: 0.15,
  completeness: 0.15,
}

export const scoringVersion = 'pixelhire-1'

export function weightedScore(scores: Evaluation['categoryScores']) {
  const coverage = scoreKeys.filter((key) => scores[key] !== null)
  const weight = coverage.reduce((sum, key) => sum + weights[key], 0)
  const sum = coverage.reduce((total, key) => total + (scores[key] ?? 0) * weights[key], 0)
  const sufficient = coverage.length >= 2 && scores.relevance !== null && weight >= 0.4
  return { coverage, overallScore: sufficient ? Math.round(sum / weight) : null }
}

export function countWords(text: string) {
  return text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0
}

export function speechStatistics(answers: Answer[], total: number): Evaluation['statistics'] {
  const submitted = answers.filter((answer) => !answer.skipped)
  const voice = submitted.flatMap((answer) => {
    const seconds = answer.speechDurationSeconds
    return answer.method === 'voice' && answer.wordCount > 0 && seconds && seconds > 0 && Number.isFinite(seconds)
      ? [{ answer, seconds }] : []
  })
  const voiceSeconds = voice.reduce((sum, { seconds }) => sum + seconds, 0)
  const estimatedFillers = voice.length ? voice.reduce((sum, { answer }) => {
    const fillers = answer.text.match(/(?<![\p{L}\p{N}_'’-])(?:um|uh)(?![\p{L}\p{N}_'’-])/giu)
    return sum + (fillers?.length ?? 0)
  }, 0) : undefined
  return {
    answered: submitted.length,
    skipped: answers.length - submitted.length,
    total,
    words: submitted.reduce((sum, answer) => sum + answer.wordCount, 0),
    answerSeconds: submitted.reduce((sum, answer) => sum + answer.durationSeconds, 0),
    estimatedWpm: voiceSeconds >= 15 ? Math.round(60 * voice.reduce((sum, { answer }) => sum + answer.wordCount, 0) / voiceSeconds) : null,
    ...(estimatedFillers !== undefined ? { estimatedFillers } : {}),
  }
}

export function basicEvaluation(detail: InterviewDetail, status: 'unavailable' | 'failed', reason: string): Evaluation {
  const statistics = speechStatistics(detail.answers, detail.session.config.questionCount)
  return {
    status,
    source: 'basic',
    overallScore: null,
    categoryScores: { relevance: null, knowledge: null, communication: null, structure: null, completeness: null },
    summary: `${statistics.answered} of ${statistics.total} planned questions answered. ${reason}`,
    professionalCompetencies: [],
    strengths: [],
    improvementAreas: [],
    recommendedStudyTopics: [],
    practicePlan: [],
    questionFeedback: [],
    statistics,
    coverage: [],
    scoringVersion,
  }
}
