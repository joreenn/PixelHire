import { Camera, Mic, Volume2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { characterNames, type Character } from './InterviewerAvatar'
import { useAudioActivity, useMediaDevice } from './media'
import { useSpeechSynthesis } from './speech'
import './device.css'

export function CameraPreview({ stream }: { stream: MediaStream }) {
  const preview = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const element = preview.current
    if (!element) return
    element.srcObject = stream
    return () => { element.srcObject = null }
  }, [stream])
  return <video ref={preview} autoPlay muted playsInline aria-label="Your local camera preview" />
}

interface DeviceTestProps {
  character: Character
  language?: string
  selectedVoice?: string
  speechRate?: number
}

export function DeviceTest({ character, language = 'en-PH', selectedVoice = '', speechRate = 1 }: DeviceTestProps) {
  const mic = useMediaDevice('microphone')
  const camera = useMediaDevice('camera')
  const speech = useSpeechSynthesis()
  const activity = useAudioActivity(mic.stream)
  return (
    <div className="ph-device-test">
      <div className="ph-device-actions">
        <button type="button" className="ph-device-button" disabled={!speech.supported || speech.speaking}
          onClick={() => void speech.speak(`Hi, I'm ${characterNames[character]}. I'll be your interviewer today.`, {
            character, language, rate: speechRate, voiceURI: selectedVoice,
          })}>
          <Volume2 size={17} /> {speech.speaking ? 'Playing voice' : 'Test speaker'}
        </button>
        <button type="button" className="ph-device-button" disabled={mic.pending} aria-pressed={Boolean(mic.stream)}
          onClick={() => mic.stream ? mic.stop() : void mic.start()}>
          <Mic size={17} /> {mic.stream ? 'Stop microphone test' : mic.pending ? 'Opening microphone' : 'Test microphone'}
        </button>
        <button type="button" className="ph-device-button" disabled={camera.pending} aria-pressed={Boolean(camera.stream)}
          onClick={() => camera.stream ? camera.stop() : void camera.start()}>
          <Camera size={17} /> {camera.stream ? 'Close camera preview' : camera.pending ? 'Opening camera' : 'Test camera'}
        </button>
      </div>
      {mic.stream && (
        <div className="ph-device-meter"><span>Microphone activity</span>
          <progress max={1} value={activity.level} aria-label="Microphone activity" />
          <span>{!activity.available ? 'Sound meter unavailable' : activity.level > 0.16 ? 'Sound detected' : 'Quiet'}</span>
        </div>
      )}
      {camera.stream && <div className="ph-device-preview"><CameraPreview stream={camera.stream} /></div>}
      {!speech.supported && <p>Voice playback is unavailable in this browser. Questions will still appear as text.</p>}
      {speech.error && <p role="status">{speech.error}</p>}
      {mic.error && <p role="status">{mic.error}</p>}
      {camera.error && <p role="status">{camera.error}</p>}
    </div>
  )
}
