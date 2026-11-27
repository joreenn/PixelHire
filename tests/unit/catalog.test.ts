import { describe, expect, it } from 'vitest'
import { careerFields, jobPositions } from '../../shared/catalog'
import { questionBank } from '../../shared/questionBank'
import { categories, difficulties } from '../../shared/contracts'

const careersForFallbackTests = [
  { name: 'Medical Technologist', example: 'complete blood count' },
  { name: 'Software Developer', example: 'tracking distinct values' },
  { name: 'QA Engineer', example: 'flaky automated test' },
  { name: 'Registered Nurse', example: 'teach-back conversation' },
  { name: 'Accountant', example: 'basic accounting equation' },
  { name: 'Civil Engineer', example: 'explain a load path' },
]

describe('reference catalog', () => {
  it('includes the predefined careers, positions and professional competencies', () => {
    const fieldIds = new Set(careerFields.map(({ id }) => id))
    expect(careerFields).toHaveLength(16)
    expect(jobPositions).toHaveLength(122)
    expect(fieldIds.size).toBe(careerFields.length)
    expect(new Set(jobPositions.map(({ id }) => id)).size).toBe(jobPositions.length)
    for (const position of jobPositions) {
      expect(fieldIds.has(position.careerFieldId)).toBe(true)
      expect(position.relevantCompetencies.length).toBeGreaterThanOrEqual(5)
    }
  })

  it('provides distinct questions in all categories without mismatched references', () => {
    const fieldIds = new Set(careerFields.map(({ id }) => id))
    const jobs = new Map(jobPositions.map((position) => [position.id, position]))
    const key = (value: string) => value.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '')
    expect(questionBank.length).toBeGreaterThanOrEqual(300)
    expect(new Set(questionBank.map(({ id }) => id)).size).toBe(questionBank.length)
    expect(new Set(questionBank.map(({ text }) => key(text))).size).toBe(questionBank.length)
    expect(new Set(questionBank.map(({ category }) => category))).toEqual(new Set(categories))
    for (const question of questionBank) {
      if (question.careerFieldId) expect(fieldIds.has(question.careerFieldId)).toBe(true)
      if (!question.jobPositionId) continue
      const job = jobs.get(question.jobPositionId)
      expect(job?.careerFieldId).toBe(question.careerFieldId)
      expect(job?.relevantCompetencies).toContain(question.competency)
    }
  })

  it('can cover 15 technical questions for each predefined position', () => {
    const technicalByPosition = new Map<string, typeof questionBank>()
    for (const question of questionBank) {
      if (question.category !== 'technical' || question.jobPositionId === null) continue
      const questions = technicalByPosition.get(question.jobPositionId) ?? []
      questions.push(question)
      technicalByPosition.set(question.jobPositionId, questions)
    }
    for (const position of jobPositions) {
      const questions = technicalByPosition.get(position.id) ?? []
      expect(questions.length).toBeGreaterThanOrEqual(15)
      expect(new Set(questions.map(({ difficulty }) => difficulty))).toEqual(new Set(difficulties))
    }
  })

  it.each(careersForFallbackTests)('includes distinct role-specific material for $name', ({ name, example }) => {
    const position = jobPositions.find((job) => job.name === name)
    expect(position).toBeDefined()
    const questions = questionBank.filter(({ jobPositionId }) => jobPositionId === position?.id)
    expect(questions.some(({ text }) => text.includes(example))).toBe(true)
  })
})
