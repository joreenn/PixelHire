import { useEffect, useState } from 'react'
import './avatar.css'

export type Character = 'alex' | 'sarah'
export type CharacterState = 'idle' | 'greeting' | 'speaking' | 'listening' | 'thinking' | 'smiling' | 'blinking' | 'closing'
export type MouthShape = 'closed' | 'half' | 'open' | 'round' | 'wide'

type Frame = 'idle' | 'smile' | 'listening' | 'thinking' | 'blink-half' | 'blink-closed' | `mouth-${MouthShape}`
type Frames = Partial<Record<Frame, string>>

export interface AvatarManifest {
  name: string
  placeholder?: boolean
  frames: Frames
}

interface AvatarProps {
  character: Character
  className?: string
  state?: CharacterState
  speaking?: boolean
  mouthShape?: MouthShape
  reducedMotion?: boolean
  manifest?: AvatarManifest
}

const animation: readonly Frame[] = ['mouth-closed', 'mouth-half', 'mouth-open', 'mouth-wide', 'mouth-half', 'mouth-round']
const frameNames: Frame[] = ['idle', 'smile', 'listening', 'thinking', 'blink-half', 'blink-closed', ...animation.filter((frame, index) => animation.indexOf(frame) === index)]
const assets = new Map<Character, Promise<Frames>>()

export const characterNames: Record<Character, string> = { alex: 'Alex', sarah: 'Sarah' }

async function verifiedFrames(character: Character, manifest: AvatarManifest): Promise<Frames> {
  const base = `/avatars/${character}/`
  const candidates = await Promise.all(frameNames.map(async (name) => {
    const file = manifest.frames[name]
    if (typeof file !== 'string' || !/^[a-z0-9][a-z0-9_.-]*\.png$/i.test(file)) return null
    const url = base + file
    const loaded = await new Promise<boolean>((resolve) => {
      const image = new Image()
      const finish = (ok: boolean) => {
        window.clearTimeout(timeout)
        image.onload = image.onerror = null
        resolve(ok)
      }
      const timeout = window.setTimeout(() => finish(false), 2_500)
      image.onload = () => finish(true)
      image.onerror = () => finish(false)
      image.src = url
    })
    return loaded ? [name, url] : null
  }))
  return Object.fromEntries(candidates.filter((entry) => entry !== null))
}

export function preloadAvatar(character: Character, manifest?: AvatarManifest): Promise<Frames> {
  if (manifest) return verifiedFrames(character, manifest)
  const existing = assets.get(character)
  if (existing) return existing
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 2_500)
  const task = fetch(`/avatars/${character}/manifest.json`, { signal: controller.signal })
    .then(async (response) => {
      if (!response.ok) throw new Error('Avatar manifest unavailable')
      const data = await response.json() as AvatarManifest
      if (typeof data.frames !== 'object' || !data.frames) throw new Error('Avatar manifest is invalid')
      return data
    })
    .catch((): AvatarManifest => ({ name: characterNames[character], frames: { idle: 'idle.png' } }))
    .finally(() => window.clearTimeout(timeout))
    .then((data) => verifiedFrames(character, data))
  assets.set(character, task)
  return task
}

const expressions: Record<CharacterState, Frame> = {
  idle: 'idle',
  greeting: 'smile',
  speaking: 'mouth-closed',
  listening: 'listening',
  thinking: 'thinking',
  smiling: 'smile',
  blinking: 'blink-closed',
  closing: 'smile',
}

export function InterviewerAvatar({
  character, className = '', state = 'idle', speaking = false, mouthShape, reducedMotion = false, manifest,
}: AvatarProps) {
  const [loaded, setLoaded] = useState<{ character: Character; frames: Frames }>()
  const [unavailable, setUnavailable] = useState<string>()
  const [mouthFrame, setMouthFrame] = useState<Frame>('mouth-closed')
  const [blinkFrame, setBlinkFrame] = useState<Frame>()
  const [systemReducedMotion, setSystemReducedMotion] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  const motionOff = reducedMotion || systemReducedMotion
  const animateSpeech = speaking && !motionOff
  const animateBlink = !speaking && !motionOff && state !== 'thinking'
  const shouldPreload = state !== 'idle' || Boolean(manifest)

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const check = () => setSystemReducedMotion(media?.matches ?? false)
    media?.addEventListener('change', check)
    return () => media?.removeEventListener('change', check)
  }, [])

  useEffect(() => {
    let active = true
    if (shouldPreload) preloadAvatar(character, manifest).then((frames) => {
      if (active) setLoaded({ character, frames })
    })
    return () => { active = false }
  }, [character, manifest, shouldPreload])

  useEffect(() => {
    if (!animateSpeech || mouthShape) return
    let index = 0
    const cycle = window.setInterval(() => {
      index = (index + 1) % animation.length
      setMouthFrame(animation[index])
    }, 115)
    return () => window.clearInterval(cycle)
  }, [animateSpeech, mouthShape])

  useEffect(() => {
    if (!animateBlink || !loaded) return
    let timer: number
    const schedule = () => {
      setBlinkFrame(undefined)
      timer = window.setTimeout(() => {
        setBlinkFrame('blink-half')
        timer = window.setTimeout(() => {
          setBlinkFrame('blink-closed')
          timer = window.setTimeout(schedule, 100)
        }, 60)
      }, 2_900 + Math.random() * 3_800)
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [animateBlink, loaded])

  const speechFrame = mouthShape ? `mouth-${mouthShape}` as const : mouthFrame
  const frame = animateSpeech ? speechFrame : animateBlink && blinkFrame ? blinkFrame : expressions[state]
  const frames = loaded?.character === character ? loaded.frames : undefined
  const source = frames?.[frame] || frames?.idle || `/avatars/${character}/idle.png`
  const name = characterNames[character]

  return (
    <div className={`ph-avatar ${className}`} data-state={state} data-reduced-motion={motionOff || undefined}>
      {source !== unavailable ? (
        <img src={source} alt={`${name}, pixel-art virtual interviewer`} draggable={false} onError={() => setUnavailable(source)} />
      ) : (
        <span className="ph-avatar-fallback" role="img" aria-label={`${name}, virtual interviewer portrait unavailable`}>{name[0]}</span>
      )}
    </div>
  )
}

export default InterviewerAvatar
