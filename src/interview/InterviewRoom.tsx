import {
  ArrowLeft, AudioLines, Captions, Clock3, LoaderCircle, Mic, MicOff, Pause, Play, RotateCcw,
  Send, SkipForward, Square, UserRound, Video, VideoOff,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigationType } from 'react-router-dom'
import type { AnswerInput, InterviewDetail, Question } from '../../shared/contracts'
import { answerDraftKey, readAnswerDrafts, writeAnswerDrafts, type AnswerDraft } from '../lib/answerDrafts'
import { api, ApiError } from '../lib/api'
import { useSession } from '../lib/session'
import { CameraPreview } from './DeviceTest'
import { characterNames, InterviewerAvatar, preloadAvatar } from './InterviewerAvatar'
import { useAudioActivity, useMediaDevice } from './media'
import { canTransition, currentQuestion, formatClock, roomActivity, type RoomPhase } from './roomState'
import { useSpeechRecognition, useSpeechSynthesis } from './speech'
import './room.css'

type Action = 'answer' | 'skip' | 'pause' | 'resume' | 'complete'
type Operation = { action: Action; key: string; body?: unknown }
const staleSessionCodes = new Set(['already_answered', 'question_changed', 'interview_inactive'])
const maxAnswerLength = 5_000

function createOperation(action: Action, body?: unknown): Operation {
  return { action, body, key: crypto.randomUUID() }
}

function useClock(running: boolean, initialSeconds: number) {
  const [seconds, setSeconds] = useState(initialSeconds)
  const accumulated = useRef(initialSeconds)
  const started = useRef<number | null>(null)
  useEffect(() => {
    if (!running) return
    started.current = Date.now()
    const sync = () => setSeconds(Math.floor(accumulated.current + (Date.now() - (started.current ?? Date.now())) / 1_000))
    sync()
    const timer = window.setInterval(sync, 500)
    return () => {
      if (started.current !== null) accumulated.current += (Date.now() - started.current) / 1_000
      started.current = null
      window.clearInterval(timer)
    }
  }, [running])
  const reset = useCallback(() => {
    accumulated.current = 0
    if (started.current !== null) started.current = Date.now()
    setSeconds(0)
  }, [])
  return { seconds, reset }
}

function RoomControl({ label, text, children, onClick, disabled, pressed, danger }: {
  label: string
  text: string
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  pressed?: boolean
  danger?: boolean
}) {
  return (
    <button type="button" className={`ph-control ${danger ? 'ph-control-danger' : ''}`} aria-label={label}
      aria-pressed={pressed} title={label} disabled={disabled} onClick={onClick}>
      {children}<span>{text}</span>
    </button>
  )
}

function RoomDialog({ id, title, description, cancelLabel, confirmLabel, danger, close, confirm }: {
  id: string
  title: string
  description: string
  cancelLabel: string
  confirmLabel: string
  danger?: boolean
  close: () => void
  confirm: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])
  const dismiss = () => {
    dialog.current?.close()
    close()
  }
  return (
    <dialog className="ph-room-dialog" ref={dialog} onCancel={(event) => { event.preventDefault(); dismiss() }}
      aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p id={`${id}-description`}>{description}</p>
      <div className="ph-dialog-actions">
        <button type="button" className="ph-secondary" autoFocus onClick={dismiss}>{cancelLabel}</button>
        <button type="button" className={danger ? 'ph-danger' : 'ph-primary'}
          onClick={() => { dialog.current?.close(); confirm() }}>{confirmLabel}</button>
      </div>
    </dialog>
  )
}

function DraftCopy({ label, text }: { label: string; text: string }) {
  const field = useRef<HTMLTextAreaElement>(null)
  const [notice, setNotice] = useState('')

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setNotice('Draft copied.')
    } catch {
      field.current?.focus()
      field.current?.select()
      setNotice('Draft selected. Use your device’s copy command.')
    }
  }

  return <div className="ph-answer-content">
    <label>{label}<textarea ref={field} value={text} readOnly rows={6}/></label>
    <div className="ph-draft-actions">
      <button type="button" className="ph-secondary" onClick={() => void copy()}>Copy {label.toLowerCase()}</button>
      <span role="status">{notice}</span>
    </div>
  </div>
}

function SessionRoom({ sessionId, initialCamera }: { sessionId: string; initialCamera: boolean }) {
  const { session } = useSession()
  const userId = session?.user.id
  const draftKey = answerDraftKey(userId, sessionId)
  const endpoint = `/interviews/${encodeURIComponent(sessionId)}`
  const results = `/interview/${encodeURIComponent(sessionId)}/results`
  const [detail, setDetail] = useState<InterviewDetail>()
  const [phase, setPhase] = useState<RoomPhase>('IDLE')
  const phaseRef = useRef<RoomPhase>('IDLE')
  const [answer, setAnswer] = useState('')
  const [subtitlesOverride, setSubtitlesOverride] = useState<boolean>()
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [confirmMicrophone, setConfirmMicrophone] = useState(false)
  const [message, setMessage] = useState<string>()
  const [countdown, setCountdown] = useState<number | null>(null)
  const [autoCancelled, setAutoCancelled] = useState(false)
  const [voiceCaptured, setVoiceCaptured] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [recoveredDrafts, setRecoveredDrafts] = useState<AnswerDraft[]>([])
  const drafts = useRef<AnswerDraft[] | undefined>(undefined)
  const activeDraft = useRef<AnswerDraft | undefined>(undefined)
  const restoredAnswer = useRef(false)
  const typed = useRef(false)
  const micWanted = useRef(false)
  const transcriptionAllowed = useRef(false)
  const cameraWasRequested = useRef(false)
  const requestScope = useRef<AbortController | null>(null)
  const inFlight = useRef(false)
  const actionVersion = useRef(0)
  const failed = useRef<Operation | undefined>(undefined)
  const utteranceCycle = useRef(0)

  const move = useCallback((to: RoomPhase) => {
    if (!canTransition(phaseRef.current, to)) return false
    phaseRef.current = to
    setPhase(to)
    return true
  }, [])
  const rememberAnswer = useCallback((draft: AnswerDraft) => {
    activeDraft.current = draft
    setAnswer(draft.text)
    const updated = (drafts.current ?? []).filter(item => item.questionId !== draft.questionId)
    if (draft.text.trim()) updated.push(draft)
    drafts.current = updated
    writeAnswerDrafts(userId, draftKey, updated)
  }, [draftKey, userId])

  const updateVoiceAnswer = useCallback((text: string) => {
    const draft = activeDraft.current
    if (!draft) return
    setVoiceCaptured(true)
    rememberAnswer({
      questionId: draft.questionId,
      text: [draft.text.trim(), text].filter(Boolean).join(' ').slice(0, maxAnswerLength),
      method: typed.current ? 'mixed' : 'voice',
    })
  }, [rememberAnswer])
  const { start: startMic, stop: stopMic, ...mic } = useMediaDevice('microphone')
  const releaseMicrophone = useCallback(() => {
    micWanted.current = false
    stopMic()
  }, [stopMic])
  const { start: startRecognition, stop: stopRecognition, resetTiming, speechDuration, ...recognition } =
    useSpeechRecognition(updateVoiceAnswer, releaseMicrophone)
  const { speak, cancel: cancelSpeech, ...speech } = useSpeechSynthesis()
  const { start: startCamera, stop: stopCamera, ...camera } = useMediaDevice('camera')
  const { level, available: audioMeterAvailable } = useAudioActivity(mic.stream)
  const question = currentQuestion(detail)
  const interviewer = detail?.session.config.interviewer ?? 'alex'
  const name = characterNames[interviewer]
  const canAnswer = phase === 'LISTENING' || phase === 'ANSWER_REVIEW'
  const canPause = canAnswer || phase === 'ASKING_QUESTION' || phase === 'GREETING'
  const subtitles = subtitlesOverride ?? detail?.session.config.devices.subtitles ?? true
  const timed = Boolean(detail && !['IDLE', 'INITIALIZING', 'PRELOADING_ASSETS', 'PAUSED', 'ERROR', 'COMPLETING', 'COMPLETED'].includes(phase))
  const wholeClock = useClock(timed, 0)
  const resetClock = wholeClock.reset
  const [answerStarted, setAnswerStarted] = useState<number | null>(null)
  const [answerBase, setAnswerBase] = useState(0)
  const [answerDisplay, setAnswerDisplay] = useState(0)
  const [baseDuration, setBaseDuration] = useState(0)
  const practiceDuration = baseDuration + Math.min(wholeClock.seconds, detail?.activeSecondsRemaining ?? Infinity)

  const showRecord = useCallback((record: InterviewDetail) => {
    setDetail(record)
    resetClock()
    setBaseDuration(record.session.durationSeconds)
  }, [resetClock])

  const pauseAnswerClock = useCallback(() => {
    if (answerStarted === null) return
    const elapsed = (Date.now() - answerStarted) / 1_000
    setAnswerBase((previous) => previous + elapsed)
    setAnswerStarted(null)
  }, [answerStarted])

  useEffect(() => {
    if (answerStarted === null) { setAnswerDisplay(Math.floor(answerBase)); return }
    const update = () => setAnswerDisplay(Math.floor(answerBase + (Date.now() - answerStarted) / 1_000))
    update()
    const timer = window.setInterval(update, 500)
    return () => window.clearInterval(timer)
  }, [answerStarted, answerBase])

  useEffect(() => {
    if (mic.stream || !micWanted.current) return
    micWanted.current = false
    void stopRecognition()
  }, [mic.stream, stopRecognition])

  const resetAnswer = useCallback(() => {
    activeDraft.current = undefined
    restoredAnswer.current = false
    setAnswer('')
    setAnswerStarted(null)
    setAnswerBase(0)
    setVoiceCaptured(false)
    setAutoCancelled(false)
    setCountdown(null)
    typed.current = false
    resetTiming()
  }, [resetTiming])

  const syncAnswerDrafts = useCallback((record: InterviewDetail, submittedQuestionId?: string) => {
    const saved = drafts.current ?? readAnswerDrafts(draftKey)
    const remaining = saved.filter(draft => draft.questionId !== submittedQuestionId && !record.answers.some(answer =>
      answer.questionId === draft.questionId && answer.text === draft.text.trim() && answer.method === draft.method,
    ))
    drafts.current = remaining
    if (remaining.length !== saved.length) writeAnswerDrafts(userId, draftKey, remaining)

    const questionId = currentQuestion(record)?.id
    const recovered = remaining.filter(draft => draft.questionId !== questionId)
    setRecoveredDrafts(recovered)
    if (activeDraft.current?.questionId !== questionId || questionId === submittedQuestionId) {
      resetAnswer()
      if (questionId) {
        const draft = remaining.find(item => item.questionId === questionId)
        activeDraft.current = draft ?? { questionId, text: '', method: 'text' }
        if (draft) {
          typed.current = draft.method !== 'voice'
          restoredAnswer.current = true
          setAnswer(draft.text)
        }
      }
    }
    return recovered.length > 0
  }, [draftKey, resetAnswer, userId])

  const enterListening = useCallback((record: InterviewDetail) => {
    if (!move('LISTENING')) return
    setAnswerStarted((value) => value ?? Date.now())
    if (micWanted.current) startRecognition(record.session.config.language)
  }, [move, startRecognition])

  const interruptSpeech = useCallback(() => {
    utteranceCycle.current++
    cancelSpeech()
  }, [cancelSpeech])

  const stopDevices = useCallback(() => {
    releaseMicrophone()
    stopCamera()
  }, [releaseMicrophone, stopCamera])

  const finishIfClosed = useCallback((record: InterviewDetail, submittedQuestionId?: string) => {
    if (record.session.status === 'in-progress' || record.session.status === 'paused') return false
    syncAnswerDrafts(record, submittedQuestionId)
    failed.current = undefined
    setConfirmEnd(false)
    setConfirmMicrophone(false)
    setAnswerStarted(null)
    interruptSpeech()
    stopDevices()
    void stopRecognition()
    move('COMPLETED')
    return true
  }, [interruptSpeech, move, stopDevices, stopRecognition, syncAnswerDrafts])

  const playQuestion = useCallback(async (record: InterviewDetail, next: Question, options: { greeting?: boolean; repeat?: boolean; silent?: boolean } = {}) => {
    const config = record.session.config
    const spoken = !options.silent && (config.devices.voice || options.repeat)
    const key = ++utteranceCycle.current
    if (spoken) {
      if (!move(options.greeting ? 'GREETING' : 'ASKING_QUESTION')) return
      await stopRecognition()
      if (key !== utteranceCycle.current) return
      if (options.greeting) {
        await speak(`Hi, I'm ${characterNames[config.interviewer]}. I'll be your virtual interviewer today. You can use your microphone or type your answers. Let's get started.`, {
          character: config.interviewer, language: config.language, voiceURI: config.devices.voiceURI, rate: config.devices.rate,
        })
        if (key !== utteranceCycle.current) return
        move('ASKING_QUESTION')
      }
      await speak(options.repeat || !next.acknowledgment ? next.text : `${next.acknowledgment} ${next.text}`, {
        character: config.interviewer, language: config.language, voiceURI: config.devices.voiceURI, rate: config.devices.rate,
      })
    }
    if (key === utteranceCycle.current) enterListening(record)
  }, [enterListening, move, speak, stopRecognition])

  useEffect(() => {
    const controller = new AbortController()
    requestScope.current = controller
    async function load() {
      try {
        move('INITIALIZING')
        setMessage(undefined)
        let record = await api<InterviewDetail>(endpoint, { signal: controller.signal })
        if (controller.signal.aborted) return
        if (finishIfClosed(record)) return
        move('PRELOADING_ASSETS')
        const nextRecord = record.session.status === 'in-progress' && !currentQuestion(record) && record.answers.length < record.session.config.questionCount
          ? api<InterviewDetail>(`${endpoint}/resume`, { method: 'POST', idempotencyKey: crypto.randomUUID(), signal: controller.signal })
          : Promise.resolve(record)
        const [loaded] = await Promise.all([nextRecord, preloadAvatar(record.session.config.interviewer)])
        if (controller.signal.aborted) return
        record = loaded
        if (finishIfClosed(record)) return
        showRecord(record)
        const next = currentQuestion(record)
        if (syncAnswerDrafts(record)) {
          setMessage('Saved progress changed. You can continue from the current question.')
        }
        if (record.session.status === 'paused') { move('PAUSED'); return }
        if (initialCamera && record.session.config.devices.camera && !cameraWasRequested.current) {
          cameraWasRequested.current = true
          void startCamera()
        }
        if (!next) {
          if (record.answers.length === record.session.config.questionCount) { move('LISTENING'); return }
          throw new Error('The next question is unavailable. Try reloading your saved interview.')
        }
        const silent = navigator.userActivation?.hasBeenActive === false
        void playQuestion(record, next, { greeting: !record.answers.length, silent })
      } catch (error) {
        if (controller.signal.aborted) return
        move('ERROR')
        setMessage(error instanceof Error ? error.message : 'The interview could not be loaded. Try again.')
      }
    }
    void load()
    return () => {
      controller.abort()
      interruptSpeech()
      micWanted.current = false
    }
  }, [endpoint, finishIfClosed, initialCamera, interruptSpeech, move, playQuestion, refresh, showRecord, startCamera, syncAnswerDrafts])

  useEffect(() => {
    if (!detail) return
    let checking = false
    let listening = true
    const shown = detail

    async function checkSession() {
      const signal = requestScope.current?.signal
      const phase = phaseRef.current
      if (!signal || signal.aborted || document.hidden || checking || inFlight.current ||
        ['IDLE', 'INITIALIZING', 'PRELOADING_ASSETS', 'COMPLETING', 'COMPLETED', 'ERROR'].includes(phase)) return
      checking = true
      const version = actionVersion.current
      try {
        const record = await api<InterviewDetail>(endpoint, { signal })
        // A room action may have saved newer state while the read was in flight.
        if (!listening || signal.aborted || inFlight.current || version !== actionVersion.current) return
        if (finishIfClosed(record)) return

        const next = currentQuestion(record)
        if (record.session.status === 'in-progress' && !next && record.answers.length < record.session.config.questionCount) return
        showRecord(record)
        if (record.session.status === shown.session.status && next?.id === currentQuestion(shown)?.id) return

        interruptSpeech()
        pauseAnswerClock()
        stopDevices()
        void stopRecognition()
        setConfirmEnd(false)
        setConfirmMicrophone(false)
        setMessage(syncAnswerDrafts(record) ? 'Saved progress changed. Your unsent draft is available below.' : undefined)
        if (record.session.status === 'paused') move('PAUSED')
        else enterListening(record)
      } catch {
        // Keep the room usable if a background check fails. Room actions still reconcile with the server.
      } finally {
        checking = false
      }
    }

    const onReturn = () => { void checkSession() }
    window.addEventListener('focus', onReturn)
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      listening = false
      window.removeEventListener('focus', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [detail, endpoint, enterListening, finishIfClosed, interruptSpeech, move, pauseAnswerClock, showRecord, stopDevices, stopRecognition, syncAnswerDrafts])

  const run = async (initial: Operation, snapshot: InterviewDetail) => {
    const signal = requestScope.current?.signal
    if (!signal || signal.aborted || inFlight.current) return
    inFlight.current = true
    actionVersion.current++
    let operation = initial
    let record = snapshot
    const phases: Partial<Record<Action, RoomPhase>> = { answer: 'PROCESSING_ANSWER', skip: 'PROCESSING_ANSWER', pause: 'PAUSED', complete: 'COMPLETING' }
    try {
      setMessage(undefined)
      setCountdown(null)
      interruptSpeech()
      pauseAnswerClock()
      const target = phases[operation.action]
      if (target) move(target)
      if (operation.action === 'pause' || operation.action === 'complete') stopDevices()
      await stopRecognition()
      if (signal.aborted) return

      if (operation.action !== 'complete') {
        record = await api<InterviewDetail>(`${endpoint}/${operation.action}`, {
          method: 'POST', body: operation.body, idempotencyKey: operation.key, signal,
        })
        if (signal.aborted) return
        const submittedQuestionId = operation.action === 'answer' || operation.action === 'skip'
          ? (operation.body as Pick<AnswerInput, 'questionId'>).questionId : undefined
        // Keep unsent text if a skip returns an interview that closed in another tab.
        if (finishIfClosed(record, operation.action === 'answer' ? submittedQuestionId : undefined)) return

        syncAnswerDrafts(record, submittedQuestionId)
        showRecord(record)
        if (record.session.status === 'paused') {
          stopDevices()
          move('PAUSED')
          failed.current = undefined
          return
        }
        if (record.answers.length >= record.session.config.questionCount) {
          operation = createOperation('complete', { early: false })
          move('COMPLETING')
          stopDevices()
        } else {
          const next = currentQuestion(record)
          if (!next) throw new Error('The next question could not be opened. Retry to recover your saved answer.')
          failed.current = undefined
          if (operation.action === 'answer' || operation.action === 'skip') move('GENERATING_QUESTION')
          void playQuestion(record, next)
          return
        }
      }

      const config = record.session.config
      const closing = config.devices.voice
        ? speak('Thank you for practicing with me today. Your interview is finished.', {
          character: config.interviewer, language: config.language, rate: config.devices.rate, voiceURI: config.devices.voiceURI,
        })
        : Promise.resolve()
      const [completed] = await Promise.all([
        api<InterviewDetail>(`${endpoint}/complete`, {
          method: 'POST', body: operation.body, idempotencyKey: operation.key, signal,
        }),
        closing,
      ])
      if (signal.aborted) return
      if (!finishIfClosed(completed)) throw new Error('The interview is still open. Try ending it again.')
    } catch (error) {
      if (signal.aborted) return
      interruptSpeech()
      const updatingAnswer = operation.action === 'answer' || operation.action === 'skip'
      if (updatingAnswer && error instanceof ApiError && [400, 413, 422].includes(error.status)) {
        failed.current = undefined
        releaseMicrophone()
        setAutoCancelled(true)
        setMessage(error.message)
        enterListening(snapshot)
        return
      }
      stopDevices()
      move('ERROR')
      if (error instanceof ApiError &&
        ([401, 403, 404, 410].includes(error.status) || (error.status === 409 && staleSessionCodes.has(error.code ?? '')))) {
        failed.current = undefined
        setAutoCancelled(true)
        setDetail(undefined)
        setRefresh(previous => previous + 1)
        return
      }
      failed.current = operation
      setMessage(error instanceof Error ? error.message : 'The connection was interrupted. Retry to continue.')
    } finally {
      if (!signal.aborted) inFlight.current = false
    }
  }

  const submit = (skip = false) => {
    if (!detail || !question || !canAnswer || !skip && (!answer.trim() || recognition.interim)) return
    const elapsed = answerStarted === null ? 0 : (Date.now() - answerStarted) / 1_000
    const durationSeconds = Math.min(7_200, Math.floor(answerBase + elapsed))
    const method = activeDraft.current?.method ?? 'text'
    const measured = method === 'voice' && !restoredAnswer.current && answer.length < maxAnswerLength ? speechDuration() : undefined
    const measuredSpeech = measured !== undefined && measured <= durationSeconds ? { speechDurationSeconds: measured } : {}
    const common = { questionId: question.id, durationSeconds }
    void run(createOperation(skip ? 'skip' : 'answer', skip ? common : { ...common, text: answer, method, ...measuredSpeech }), detail)
  }

  const submitCurrent = useRef(submit)
  useEffect(() => { submitCurrent.current = submit })
  const quiet = level < 0.16
  const canAutoSubmit = Boolean(detail?.session.config.devices.autoSubmit && canAnswer && !confirmEnd && quiet && mic.stream && audioMeterAvailable &&
    recognition.status === 'listening' && voiceCaptured && !recognition.interim && answer.trim() && !autoCancelled)
  useEffect(() => {
    if (!canAutoSubmit) { setCountdown(null); return }
    let timer: number | undefined
    function reset() {
      window.clearInterval(timer)
      setCountdown(null)
      if (document.hidden) return
      const silenceEnds = performance.now() + 4_000
      let countdownEnds: number | undefined
      timer = window.setInterval(() => {
        if (document.hidden) { reset(); return }
        const now = performance.now()
        if (now < silenceEnds) return
        countdownEnds ??= now + 3_000
        const remaining = Math.ceil((countdownEnds - now) / 1_000)
        setCountdown(remaining > 0 ? remaining : null)
        if (remaining <= 0) {
          window.clearInterval(timer)
          submitCurrent.current()
        }
      }, 200)
    }
    reset()
    document.addEventListener('visibilitychange', reset)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [canAutoSubmit, answer])

  const toggleMic = async (transcriptionConfirmed = false) => {
    if (mic.stream || mic.pending) {
      releaseMicrophone()
      await stopRecognition()
      return
    }
    if (!detail || !canAnswer || !recognition.supported) return
    if (!transcriptionAllowed.current && !transcriptionConfirmed) {
      setConfirmMicrophone(true)
      return
    }
    transcriptionAllowed.current = true
    const connected = await startMic()
    if (!connected) return
    if (!['LISTENING', 'ANSWER_REVIEW'].includes(phaseRef.current)) { stopMic(); return }
    micWanted.current = true
    startRecognition(detail.session.config.language)
  }

  const retry = () => {
    if (failed.current && detail) void run(failed.current, detail)
    else setRefresh((value) => value + 1)
  }

  const end = (early: boolean) => {
    if (!detail) return
    setConfirmEnd(false)
    void run(createOperation('complete', { early }), detail)
  }

  const status = recognition.status === 'listening' && canAnswer ? 'Listening to your answer' : roomActivity[phase].label
  const questionCount = detail?.session.config.questionCount
  const activeNumber = question?.number ?? (detail?.answers.length || 1)
  const showFinish = Boolean(detail && !question && detail.answers.length >= detail.session.config.questionCount && canAnswer)
  const busy = ['PROCESSING_ANSWER', 'GENERATING_QUESTION', 'COMPLETING', 'INITIALIZING', 'PRELOADING_ASSETS'].includes(phase)
  const warning = message ?? mic.error ?? recognition.error ?? camera.error ?? speech.error

  if (phase === 'COMPLETED') {
    if (!answer.trim() && !recoveredDrafts.length) return <Navigate to={results} replace/>
    return <main className="ph-room">
      <section className="ph-answer-panel ph-ended-panel" aria-labelledby="ph-ended-title">
        <div className="ph-answer-heading">
          <div><h1 id="ph-ended-title">Interview ended</h1><p>Copy your unsent draft before opening the report.</p></div>
        </div>
        {answer.trim() && <DraftCopy label="Answer draft" text={answer}/>}
        {recoveredDrafts.map(draft => <DraftCopy key={draft.questionId} label="Draft from the previous question" text={draft.text}/>)}
        <div className="ph-answer-actions"><Link to={results} replace className="ph-primary">View results</Link></div>
      </section>
    </main>
  }

  return (
    <main className="ph-room">
      <header className="ph-room-header">
        <div className="ph-room-heading">
          <Link to="/dashboard" className="ph-room-back" aria-label="Back to dashboard"><ArrowLeft size={18} /></Link>
          <div>
            <div className="ph-room-brand"><AudioLines size={16} aria-hidden="true" /><strong>PixelHire</strong><span>Interview studio</span></div>
            <h1>{detail?.session.jobPosition ?? 'Practice interview'}</h1>
            {detail && <p>{detail.session.careerField} <span aria-hidden="true">·</span> <span className="ph-capitalize">{detail.session.config.interviewType} interview</span></p>}
          </div>
        </div>
        {detail && <div className="ph-room-progress">
          <span className="ph-room-clock"><Clock3 size={15} /> {formatClock(practiceDuration)}</span>
          <span>Question {Math.min(activeNumber, questionCount ?? 1)} of {questionCount}</span>
          <progress max={questionCount} value={Math.min(activeNumber, questionCount ?? 1)} aria-label="Interview question progress" />
        </div>}
      </header>

      {warning && (
        <div className="ph-room-notice" role={phase === 'ERROR' || message ? 'alert' : 'status'}>
          {warning}
          {phase === 'ERROR' && <button type="button" className="ph-secondary" onClick={retry}>Try again</button>}
        </div>
      )}

      <div className="ph-room-grid">
        <section className="ph-stage" aria-label="Virtual interviewer">
          <div className="ph-stage-scene">
            <InterviewerAvatar character={interviewer} state={roomActivity[phase].avatar} speaking={speech.speaking}
              reducedMotion={detail?.session.config.devices.reducedMotion} className="ph-stage-portrait" />
            <span className="ph-stage-frame" aria-hidden="true" />
            <span className="ph-stage-status" role="status"><i data-active={canAnswer || speech.speaking || undefined} />{status}</span>
            <span className="ph-stage-name">{name} <span>Virtual interviewer</span></span>
            <div className="ph-self-view" data-camera={camera.stream ? 'on' : 'off'}>
              {camera.stream ? <CameraPreview stream={camera.stream} /> : <UserRound size={27} aria-hidden="true" />}
              <span>You {recognition.status === 'listening' ? <Mic size={13} /> : <MicOff size={13} />}</span>
            </div>
            {phase === 'PAUSED' && (
              <div className="ph-stage-overlay">
                <Pause size={24} aria-hidden="true" />
                <strong>Interview paused</strong>
                <button type="button" className="ph-primary" disabled={inFlight.current} onClick={() => detail && void run(createOperation('resume'), detail)}>
                  <Play size={16} /> Resume interview
                </button>
              </div>
            )}
          </div>

          <div className={`ph-question ${subtitles ? '' : 'ph-question-hidden'}`} aria-live="polite">
            <div className="ph-question-meta">
              <span>{question ? `Question ${question.number}` : status}</span>
              {question && <span className="ph-question-category">{question.category}{question.isFollowUp ? ' follow-up' : ''}</span>}
              {question?.source === 'bank' && <span className="ph-question-source">Question bank</span>}
            </div>
            {question && <>
              {question.acknowledgment && <span className="ph-question-ack">{question.acknowledgment}</span>}
              <p>{question.text}</p>
            </>}
          </div>
          {!subtitles && question && <button type="button" className="ph-subtitle-reveal" onClick={() => setSubtitlesOverride(true)}>Show question text</button>}
          {detail?.notice && <p className="ph-room-source-notice">{detail.notice}</p>}
        </section>

        <section className="ph-answer-panel" aria-labelledby="ph-answer-title">
          <div className="ph-answer-heading">
            <div className="ph-answer-icon"><AudioLines size={20} aria-hidden="true" /></div>
            <div><h2 id="ph-answer-title">Your answer</h2><p>{detail?.session.config.devices.microphone ? 'Speak or type your response.' : 'Type your response or enable your microphone.'}</p></div>
          </div>
          <div className="ph-answer-content">
            <label htmlFor="ph-answer-field">Answer transcript</label>
            <textarea id="ph-answer-field" value={answer} maxLength={maxAnswerLength} readOnly={!canAnswer || !question} rows={8}
              placeholder="Your answer will appear here. You can also type it yourself."
              onFocus={() => { if (phase === 'LISTENING') move('ANSWER_REVIEW') }}
              onChange={(event) => {
                const draft = activeDraft.current
                if (!draft) return
                typed.current = true
                rememberAnswer({ ...draft, text: event.target.value, method: draft.method === 'voice' ? 'mixed' : draft.method })
              }} aria-describedby="ph-answer-hint" />
            {recognition.interim && <p className="ph-interim" aria-live="off"><em>{recognition.interim}</em></p>}
            <div className="ph-answer-meta"><span id="ph-answer-hint">{recognition.interim ? 'Listening for the rest of your answer…' : 'Review your answer before submitting.'}</span><span>{answer.length.toLocaleString()} / 5,000</span></div>
            {recoveredDrafts.map(draft => <details key={draft.questionId} className="ph-recovered-draft">
              <summary>Draft from the previous question</summary>
              <p>{draft.text}</p>
            </details>)}
            <div className="ph-audio-row">
              <span className="ph-audio-meter" role="img" data-active={Boolean(mic.stream) || undefined} aria-label={mic.stream ? !audioMeterAvailable ? 'Microphone active' : quiet ? 'Microphone quiet' : 'Sound detected' : 'Microphone muted'}>
                {Array.from({ length: 13 }, (_, index) => <i key={index} style={{ height: `${6 + (index % 4) * 2 + Math.max(0, level * 22 - Math.abs(index - 6) * 2)}px` }} />)}
              </span>
              <span>{formatClock(answerDisplay)}</span>
            </div>
            {detail?.session.config.devices.microphone && recognition.supported && !mic.stream && canAnswer && question &&
              <button type="button" className="ph-start-mic" disabled={mic.pending} onClick={() => void toggleMic()}>
                <Mic size={15} /> {mic.pending ? 'Opening microphone…' : 'Start microphone'}
              </button>}
            {!recognition.supported && <p className="ph-device-help">Speech recognition is unavailable in this browser. You can type your answer.</p>}
            {detail?.session.config.devices.voice && !speech.supported && <p className="ph-device-help">Voice playback is unavailable. Read the interview question to continue.</p>}
            {countdown !== null && <div className="ph-auto-submit" role="status">Submitting in {countdown}s <button type="button" onClick={() => setAutoCancelled(true)}>Cancel auto-submit</button></div>}
          </div>
          <div className="ph-answer-actions">
            {showFinish ? <button className="ph-primary" type="button" onClick={() => end(false)}>View results</button> : (
              <button className="ph-primary" type="button" disabled={!canAnswer || !question || !answer.trim() || Boolean(recognition.interim)} onClick={() => submit()}>
                {busy ? <LoaderCircle className="ph-spinner" size={17} /> : <Send size={17} />}
                {phase === 'PROCESSING_ANSWER' ? 'Saving answer…' : 'Submit answer'}
              </button>
            )}
          </div>
        </section>
      </div>

      <nav className="ph-room-controls" aria-label="Interview controls">
        <div className="ph-controls-primary">
          <RoomControl label={mic.pending ? 'Cancel microphone request' : mic.stream ? 'Mute microphone' : 'Enable microphone'} text="Mic" pressed={Boolean(mic.stream)}
            disabled={!recognition.supported || (!canAnswer && !mic.stream)} onClick={() => void toggleMic()}>
            {mic.stream ? <Mic size={19} /> : <MicOff size={19} />}
          </RoomControl>
          <RoomControl label={camera.pending ? 'Cancel camera request' : camera.stream ? 'Disable camera' : 'Enable camera'} text="Camera" pressed={Boolean(camera.stream)}
            disabled={!detail || phase === 'PAUSED' || phase === 'COMPLETING' || phase === 'ERROR'} onClick={() => camera.stream || camera.pending ? stopCamera() : void startCamera()}>
            {camera.stream ? <Video size={19} /> : <VideoOff size={19} />}
          </RoomControl>
          <RoomControl label="Toggle subtitles" text="Subtitles" pressed={subtitles} onClick={() => setSubtitlesOverride(!subtitles)}><Captions size={19} /></RoomControl>
        </div>
        <div className="ph-controls-secondary">
          <RoomControl label="Repeat question" text="Repeat" disabled={!canAnswer || !question || !speech.supported}
            onClick={() => {
              if (!detail || !question) return
              pauseAnswerClock()
              void playQuestion(detail, question, { repeat: true })
            }}><RotateCcw size={19} /></RoomControl>
          <RoomControl label="Skip question" text="Skip" disabled={!canAnswer || !question} onClick={() => submit(true)}><SkipForward size={19} /></RoomControl>
          {phase === 'PAUSED' ? (
            <RoomControl label="Resume interview from toolbar" text="Resume" onClick={() => detail && void run(createOperation('resume'), detail)}><Play size={19} /></RoomControl>
          ) : (
            <RoomControl label="Pause interview" text="Pause" disabled={!detail || !canPause}
              onClick={() => void (detail && run(createOperation('pause'), detail))}><Pause size={19} /></RoomControl>
          )}
          <RoomControl label="End interview" text="End" danger disabled={!detail || busy || phase === 'ERROR'} onClick={() => setConfirmEnd(true)}><Square size={17} /></RoomControl>
        </div>
      </nav>
      {confirmEnd && <RoomDialog id="ph-end" title="End this interview?"
        description="Your submitted answers will be saved. You can copy an unsent draft before opening the report."
        cancelLabel="Keep practicing" confirmLabel="End and view results" danger
        close={() => setConfirmEnd(false)} confirm={() => end(true)} />}
      {confirmMicrophone && <RoomDialog id="ph-transcription" title="Use the microphone?"
        description="Your browser may send microphone audio to its speech recognition service for transcription. PixelHire saves the answer text you submit. You can also type your answer."
        cancelLabel="Keep typing" confirmLabel="Use microphone" close={() => setConfirmMicrophone(false)}
        confirm={() => { setConfirmMicrophone(false); void toggleMic(true) }} />}
    </main>
  )
}

export default function InterviewRoom({ sessionId }: { sessionId: string }) {
  const location = useLocation()
  const navigation = useNavigationType()
  return <SessionRoom key={sessionId} sessionId={sessionId} initialCamera={navigation === 'PUSH' && location.state?.autoStartCamera === true} />
}
