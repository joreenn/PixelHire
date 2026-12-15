import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { canTransition, currentQuestion, formatClock } from './roomState'
import type { InterviewDetail } from '../../shared/contracts'

describe('Interview room state', () => {
  it('allows progress, pause, and completion through explicit transitions', () => {
    expect(canTransition('GREETING', 'ASKING_QUESTION')).toBe(true)
    expect(canTransition('ASKING_QUESTION', 'PAUSED')).toBe(true)
    expect(canTransition('PAUSED', 'LISTENING')).toBe(true)
    expect(canTransition('PROCESSING_ANSWER', 'GENERATING_QUESTION')).toBe(true)
    expect(canTransition('COMPLETING', 'COMPLETED')).toBe(true)
    expect(canTransition('PROCESSING_ANSWER', 'PAUSED')).toBe(true)
    expect(canTransition('PAUSED', 'COMPLETED')).toBe(true)
    expect(canTransition('COMPLETED', 'LISTENING')).toBe(false)
  })

  it('waits for the server to advance an interrupted question pointer', () => {
    const detail = {
      session: { currentQuestionNumber: 1 },
      questions: [{ id: 'first', number: 1 }, { id: 'second', number: 2 }],
      answers: [{ questionId: 'first' }],
    } as InterviewDetail
    expect(currentQuestion(detail)).toBeUndefined()
    expect(currentQuestion({ ...detail, session: { ...detail.session, currentQuestionNumber: 2 } })?.id).toBe('second')
  })

  it('formats elapsed time with a stable display at the hour boundary', () => {
    expect(formatClock(-1)).toBe('00:00')
    expect(formatClock(65)).toBe('01:05')
    expect(formatClock(3_606)).toBe('1:00:06')
  })
})

describe('Original placeholder art', () => {
  it.each(['alex', 'sarah'])('ships all aligned frames for %s', (character) => {
    const path = `public/avatars/${character}`
    const manifest = JSON.parse(readFileSync(`${path}/manifest.json`, 'utf8')) as {
      placeholder: boolean; width: number; height: number; frames: Record<string, string>
    }
    expect(manifest.placeholder).toBe(true)
    expect(Object.keys(manifest.frames)).toHaveLength(11)
    for (const file of Object.values(manifest.frames)) {
      const frame = readFileSync(`${path}/${file}`)
      expect(frame.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
      expect(frame.readUInt32BE(16)).toBe(manifest.width)
      expect(frame.readUInt32BE(20)).toBe(manifest.height)
    }
  })
})
