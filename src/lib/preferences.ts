import { z } from 'zod'
import { defaultProfile, defaultSettings, profileSchema, settingsSchema, type Profile, type Settings } from '../../shared/account'
import { devicesSchema } from '../../shared/contracts'
import { api } from './api'
import { firebaseAuth } from './firebase'

export { defaultProfile, defaultSettings, type Profile, type Settings }
const accountSchema = z.object({ profile: profileSchema, settings: settingsSchema })

function readLocal(key: string): Record<string, unknown> {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) || '{}')
    return data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

export async function loadAccountPreferences(userId: string | undefined, name: string, signal?: AbortSignal) {
  if (!userId) return {
    profile: profileSchema.catch(defaultProfile(name)).parse({ ...defaultProfile(name), ...readLocal('pixelhire.demo-profile') }),
    settings: settingsSchema.catch(defaultSettings).parse(readLocal('pixelhire.demo-settings')),
  }
  if (firebaseAuth?.currentUser?.uid !== userId) throw new Error('Your session changed. Sign in again to continue.')
  return accountSchema.parse(await api('/account', { signal }))
}

export async function loadProfile(userId: string | undefined, name: string, signal?: AbortSignal): Promise<Profile> {
  return (await loadAccountPreferences(userId, name, signal)).profile
}

export async function loadSettings(userId?: string, signal?: AbortSignal): Promise<Settings> {
  return (await loadAccountPreferences(userId, 'there', signal)).settings
}

export async function saveProfile(userId: string | undefined, input: Profile) {
  const profile = profileSchema.parse(input)
  if (!userId) { localStorage.setItem('pixelhire.demo-profile', JSON.stringify(profile)); return }
  if (firebaseAuth?.currentUser?.uid !== userId) throw new Error('Your session changed. Sign in again to continue.')
  await api('/account/profile', { method: 'PATCH', body: profile })
}

export async function saveSettings(userId: string | undefined, input: Settings) {
  const settings = settingsSchema.parse(input)
  if (!userId) { localStorage.setItem('pixelhire.demo-settings', JSON.stringify(settings)); return }
  if (firebaseAuth?.currentUser?.uid !== userId) throw new Error('Your session changed. Sign in again to continue.')
  await api('/account/settings', { method: 'PATCH', body: settings })
}

export function devicesFrom(settings: Settings) {
  return devicesSchema.parse({
    voice: settings.voice_enabled, subtitles: settings.subtitles_enabled, microphone: settings.microphone_enabled, camera: settings.camera_enabled,
    autoSubmit: settings.automatic_submission, voiceURI: settings.selected_voice, rate: settings.speech_rate,
    reducedMotion: settings.reduced_motion,
  })
}
