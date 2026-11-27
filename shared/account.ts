import { z } from 'zod'
import { difficulties, experienceLevels, interviewers, interviewTypes, languages, personalities, questionCounts } from './contracts.ts'

const reference = z.union([z.uuid(), z.literal('')])

export const profileSchema = z.strictObject({
  full_name: z.string().trim().min(1).max(100),
  avatar_url: z.union([z.string().trim().max(600).pipe(z.url({ protocol: /^https$/ })), z.literal('')]),
  career_interest: z.string().trim().max(150),
  preferred_career_field_id: reference,
  preferred_job_position_id: reference,
  preferred_specialization: z.string().trim().max(120),
  experience_level: z.enum(experienceLevels),
  timezone: z.string().trim().min(1).max(80).refine(timezone => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: timezone })
      return true
    } catch {
      return false
    }
  }, 'Enter a valid time zone such as Asia/Manila.'),
}).refine(profile => !profile.preferred_job_position_id || Boolean(profile.preferred_career_field_id), {
  path: ['preferred_job_position_id'],
  message: 'Choose a career field for this job position.',
})

export type Profile = z.infer<typeof profileSchema>

export function defaultProfile(name: string): Profile {
  return {
    full_name: name.trim().slice(0, 100) || 'there',
    avatar_url: '',
    career_interest: '',
    preferred_career_field_id: '',
    preferred_job_position_id: '',
    preferred_specialization: '',
    experience_level: 'fresh-graduate',
    timezone: 'Asia/Manila',
  }
}

export const settingsSchema = z.strictObject({
  theme: z.enum(['system', 'light', 'dark']).default('system'),
  preferred_interviewer: z.enum(interviewers).default('alex'),
  preferred_personality: z.enum(personalities).default('professional'),
  preferred_interview_type: z.enum(interviewTypes).default('mixed'),
  preferred_difficulty: z.enum(difficulties).default('intermediate'),
  preferred_question_count: z.literal(questionCounts).default(5),
  preferred_language: z.enum(languages).default('en-PH'),
  voice_enabled: z.boolean().default(true),
  subtitles_enabled: z.boolean().default(true),
  microphone_enabled: z.boolean().default(false),
  camera_enabled: z.boolean().default(false),
  automatic_submission: z.boolean().default(false),
  selected_voice: z.string().max(250).default(''),
  speech_rate: z.number().min(.6).max(1.5).default(1),
  reduced_motion: z.boolean().default(false),
})

export type Settings = z.infer<typeof settingsSchema>
export const defaultSettings = settingsSchema.parse({})
