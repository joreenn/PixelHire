import { createHash, randomUUID } from 'node:crypto'
import type { BankQuestion, Category, InterviewConfig, InterviewDetail, Question } from '../shared/contracts.ts'

export function planQuestions(config: Pick<InterviewConfig, 'questionCount' | 'interviewType'>): Category[] {
  const mixed: Category[] = [
    'general', 'technical', 'behavioral', 'technical', 'situational',
    'technical', 'general', 'technical', 'behavioral', 'technical',
    'general', 'technical', 'behavioral', 'technical', 'technical',
  ]
  if (config.interviewType === 'mixed') return mixed.slice(0, config.questionCount)
  return Array.from({ length: config.questionCount }, () => config.interviewType as Category)
}

const prompts: Record<Category, string[]> = {
  general: [
    'What led you to this profession, and what part of the work interests you most?',
    'Which part of your training best prepared you for this role?',
    'What professional skill would you like to develop during your first months in this role?',
    'How would you describe your approach to learning something unfamiliar?',
    'What experience made you want to continue developing in this field?',
    'Which work habits help you produce consistent results?',
    'What responsibility in this role would you like to take on first?',
    'What would you like your colleagues to be able to rely on you for?',
    'Which aspect of this profession do you expect to find most challenging?',
    'How would you explain your professional interests to someone outside the field?',
    'What kinds of feedback have helped you improve most?',
    'What would make your first month in this role successful?',
    'Which professional value most influences your decisions?',
    'What strengths from your training or experience would you bring to this work?',
    'What would you study next to better prepare for this role?',
  ],
  hr: [
    'What information helps you agree on expectations when joining a new team?',
    'How do you manage conflicting deadlines when both requests seem urgent?',
    'How do you prefer to receive feedback about your work?',
    'How would you ask for clarification when a supervisor gives incomplete instructions?',
    'What makes a team environment supportive of your best work?',
  ],
  behavioral: [
    'Describe a time you corrected a mistake and communicated the change to someone who relied on your work.',
    'Tell me about a time you adjusted your approach after receiving feedback.',
    'Describe a time you took responsibility for a difficult task during training or work.',
    'Tell me about a time you helped two people agree on how to complete shared work.',
    'Describe a time you explained unfamiliar information and checked that someone understood it.',
  ],
  technical: [
    'How would you check whether a piece of work meets a documented standard in this role?',
    'Which professional tool or method would you use to verify an unexpected result?',
    'Which field-specific concepts would you explain to a new colleague first?',
    'How would you document a decision so another person could review it independently?',
    'What would you consider when choosing between two accepted approaches in this role?',
  ],
  situational: [
    'Someone asks you to approve work outside your authority. How would you respond?',
    'You notice that instructions conflict with the documented process. How would you resolve the issue?',
    'You need to hand over an unfinished task at the end of a shift. What would you communicate?',
    'A stakeholder asks for results before you have finished checking them. How would you handle the request?',
    'A colleague and you interpret the same requirement differently. How would you decide what to do?',
  ],
}

export function normalizedQuestion(text: string) {
  return text.normalize('NFKC').toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]/gu, '')
}

export function fallbackQuestion(detail: InterviewDetail, bank: BankQuestion[], number: number): Question {
  const { session, questions } = detail
  const { careerFieldId, jobPositionId, experience, difficulty } = session.config
  const category = session.plannedCategories[number - 1]
  const previousText = new Set(questions.map((question) => normalizedQuestion(question.text)))
  const topics = new Set(questions.map((question) => question.competency))
  const ranked = bank.filter((entry) => entry.category === category && !previousText.has(normalizedQuestion(entry.text)))
    .filter((entry) => (!entry.careerFieldId || entry.careerFieldId === careerFieldId) && (!entry.jobPositionId || entry.jobPositionId === jobPositionId))
    .filter((entry) => !session.config.customPosition || !['technical', 'situational'].includes(category) || entry.careerFieldId === null)
    .map((entry) => ({ entry, variation: createHash('sha256').update(`${session.id}:${number}:${entry.id}`).digest().readUInt32BE(0), weight:
      (entry.jobPositionId ? 30 : entry.careerFieldId ? 15 : 0) +
      Number(difficulty === entry.difficulty) * 4 + Number(experience === entry.experienceLevel) * 2 +
      Number(entry.competency !== null && !topics.has(entry.competency)) + Number(Boolean(entry.expectedAnswerPoints?.length)),
    }))
    .sort((a, b) => b.weight - a.weight || a.variation - b.variation)
  const entry = ranked[0]?.entry
  const base = prompts[category].find((text) => !previousText.has(normalizedQuestion(text)))
  const reserve = `What is one professional principle you would apply to responsibility ${number} in a typical ${category} interview scenario, and why?`
  return {
    id: randomUUID(),
    number,
    text: entry?.text || base || reserve,
    category,
    competency: entry?.competency ?? null,
    difficulty: entry?.difficulty ?? difficulty,
    acknowledgment: null,
    isFollowUp: false,
    source: 'bank',
  }
}
