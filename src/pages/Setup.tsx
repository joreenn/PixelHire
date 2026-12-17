import { useCallback, useEffect, useRef, useState } from 'react'
import { AudioLines, BriefcaseBusiness, Check, ChevronLeft, ClipboardCheck, HeartPulse, CodeXml, GraduationCap, Hotel, Plus, Search, Settings2, Sparkles, UserRound, Wrench } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { categories, devicesSchema, difficulties, experienceLevels, interviewConfigSchema, interviewTypes, languages, personalities, questionCounts, type CareerField, type InterviewConfig, type InterviewDetail, type JobPosition } from '../../shared/contracts'
import { api, ApiError } from '../lib/api'
import { firebaseAuth } from '../lib/firebase'
import { useSession } from '../lib/session'
import { devicesFrom, loadAccountPreferences } from '../lib/preferences'
import { setupDraftKey, suggestedPractice } from '../lib/practice'
import { DeviceTest } from '../interview/DeviceTest'
import { useVoices } from '../interview/speech'
import { PageHeading, Problem, Spinner, title, useQuery } from '../ui'
import './workspace.css'

type Draft = InterviewConfig
type Devices = Draft['devices']
type StartAttempt = { fingerprint: string; key: string }
type SavedDraft = { draft: Draft; step: number; customField: boolean; customPosition: boolean; startAttempt?: StartAttempt | null }
const steps = [
  [BriefcaseBusiness, 'Career', 'Choose your career'],
  [Settings2, 'Format', 'Configure your interview'],
  [UserRound, 'Interviewer', 'Choose your interviewer'],
  [AudioLines, 'Devices', 'Set up your devices'],
  [ClipboardCheck, 'Review', 'Review and start'],
] as const
const defaultDraft: Draft = {
  specialization: '', description: '', experience: 'fresh-graduate', interviewType: 'mixed',
  difficulty: 'intermediate', questionCount: 5, interviewer: 'alex', personality: 'professional',
  language: 'en-PH', mode: 'basic', consent: false, devices: devicesSchema.parse({}),
}
const fieldIcons: Record<string, typeof BriefcaseBusiness> = {
  code: CodeXml, laptop: CodeXml, 'heart-pulse': HeartPulse, stethoscope: HeartPulse,
  wrench: Wrench, 'graduation-cap': GraduationCap, hotel: Hotel,
}

export default function Setup() {
  const [params] = useSearchParams()
  const { session } = useSession()
  const storageKey = setupDraftKey(session?.user.id)
  const sourceId = params.get('from')
  if (!sourceId) return <SetupWizard key={storageKey} storageKey={storageKey}/>

  const suggested = params.get('suggested') === '1'
  const sourceKey = `${storageKey}/${encodeURIComponent(sourceId)}/${suggested ? 'suggested' : 'repeat'}`
  return <SavedSetup key={sourceKey} storageKey={sourceKey} sourceId={sourceId} suggested={suggested}/>
}

function SavedSetup({ storageKey, sourceId, suggested }: { storageKey: string; sourceId: string; suggested: boolean }) {
  const { aiAvailable } = useSession()
  const path = `/interviews/${encodeURIComponent(sourceId)}`
  const saved = useQuery(signal => api<InterviewDetail>(path, { signal }), path)

  if (saved.loading) return <Spinner text="Loading saved interview settings…"/>
  if (saved.error || !saved.data) {
    return <div className="workspace-stack workspace-setup"><PageHeading title="New interview"/>
      <Problem error={saved.error || 'Could not load the saved interview.'} retry={saved.reload}/>
      <div className="actions"><Link className="button secondary" to="/interview/setup">Start a New Interview</Link></div>
    </div>
  }

  const { session, evaluation, evaluationAvailability } = saved.data
  const recommendation = suggested ? suggestedPractice(evaluation) : null
  const previous: InterviewConfig = {
    ...session.config,
    interviewType: recommendation?.interviewType ?? session.config.interviewType,
    mode: aiAvailable && evaluationAvailability?.status !== 'disabled' ? session.config.mode : 'basic',
    consent: false,
  }
  return <SetupWizard storageKey={storageKey} previous={previous}/>
}

function SetupWizard({ storageKey, previous }: { storageKey: string; previous?: InterviewConfig }) {
  const navigate = useNavigate()
  const { session, preview, aiAvailable } = useSession()
  const [restored] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as SavedDraft | null } catch { return null }
  })
  const [draft, setDraft] = useState<Draft>(() => ({
    ...defaultDraft, mode: aiAvailable ? 'ai' : 'basic', ...previous, ...restored?.draft,
    devices: devicesSchema.parse(restored?.draft.devices ?? previous?.devices ?? {}),
  }))
  const [step, setStep] = useState(Math.min(steps.length - 1, Math.max(0, restored?.step ?? 0)))
  const [customField, setCustomField] = useState(restored?.customField ?? Boolean(previous?.customCareer))
  const [customPosition, setCustomPosition] = useState(restored?.customPosition ?? Boolean(previous?.customPosition))
  const [fieldSearch, setFieldSearch] = useState('')
  const [jobSearch, setJobSearch] = useState('')
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const operation = useRef<StartAttempt | null>(restored?.startAttempt ?? null)
  const request = useRef<AbortController | null>(null)
  const edited = useRef(new Set<keyof Draft>())
  const editedDevices = useRef(new Set<keyof Devices>())
  const userId = session?.user.id
  const voices = useVoices()
  const fields = useQuery(signal => api<CareerField[]>('/careers', { signal }), 'careers')
  const fieldId = draft.careerFieldId
  const positions = useQuery(signal => fieldId ? api<JobPosition[]>(`/careers/${fieldId}/positions`, { signal }) : Promise.resolve([]), `positions-${fieldId}`)
  const currentPositions = (positions.data ?? []).filter(position => position.careerFieldId === fieldId)
  const selectedField = fields.data?.find(field => field.id === fieldId)
  const selectedPosition = currentPositions.find(position => position.id === draft.jobPositionId)

  useEffect(() => {
    if (restored || previous) return
    const controller = new AbortController()
    void loadAccountPreferences(userId, 'there', controller.signal).then(({ settings, profile }) => {
      if (controller.signal.aborted || operation.current) return
      const defaults: Partial<Draft> = {
        careerFieldId: profile.preferred_career_field_id || undefined,
        jobPositionId: profile.preferred_career_field_id ? profile.preferred_job_position_id || undefined : undefined,
        specialization: profile.preferred_specialization,
        experience: profile.experience_level, interviewer: settings.preferred_interviewer,
        personality: settings.preferred_personality, interviewType: settings.preferred_interview_type,
        difficulty: settings.preferred_difficulty, questionCount: settings.preferred_question_count,
        language: settings.preferred_language,
      }
      for (const key of edited.current) delete defaults[key]
      const deviceDefaults: Partial<Devices> = devicesFrom(settings)
      for (const key of editedDevices.current) delete deviceDefaults[key]
      setDraft(value => ({ ...value, ...defaults, devices: { ...value.devices, ...deviceDefaults } }))
    }).catch(() => {})
    return () => controller.abort()
  }, [previous, restored, userId])

  const persistDraft = useCallback(() => {
    if (userId && firebaseAuth?.currentUser?.uid !== userId) return
    const saved: SavedDraft = { draft, step, customField, customPosition, startAttempt: operation.current }
    sessionStorage.setItem(storageKey, JSON.stringify(saved))
  }, [customField, customPosition, draft, step, storageKey, userId])
  useEffect(persistDraft, [persistDraft])
  useEffect(() => () => request.current?.abort(), [])

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    edited.current.add(key)
    setError('')
    setDraft(current => ({ ...current, [key]: value }))
  }

  function updateCareer(values: Partial<Draft>) {
    for (const key of ['careerFieldId', 'jobPositionId', 'specialization'] as const) edited.current.add(key)
    setError('')
    setDraft(current => ({ ...current, ...values }))
  }

  function updateDevice<K extends keyof Devices>(key: K, value: Devices[K]) {
    editedDevices.current.add(key)
    setDraft(current => ({ ...current, devices: { ...current.devices, [key]: value } }))
    setError('')
  }

  function move(next: number) {
    if (next > 0 && !validCareer()) { setError('Choose a career field and position, or enter your own.'); return }
    setError('')
    setStep(next)
  }

  function validCareer() {
    return Boolean((customField ? draft.customCareer?.trim() && draft.customCareer.trim().length >= 2 : selectedField) &&
      (customField || customPosition ? draft.customPosition?.trim() && draft.customPosition.trim().length >= 2 : draft.jobPositionId && (!positions.data || selectedPosition)))
  }

  async function start() {
    if (request.current) return
    const parsed = interviewConfigSchema.safeParse({ ...draft, mode: aiAvailable ? draft.mode : 'basic', careerFieldId: customField ? undefined : draft.careerFieldId,
      customCareer: customField ? draft.customCareer : undefined, jobPositionId: customField || customPosition ? undefined : draft.jobPositionId,
      customPosition: customField || customPosition ? draft.customPosition : undefined })
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Check your interview configuration.'); return }
    const controller = new AbortController()
    const { signal } = controller
    request.current = controller
    const fingerprint = JSON.stringify(parsed.data)
    if (operation.current?.fingerprint !== fingerprint) operation.current = { fingerprint, key: crypto.randomUUID() }
    setWorking(true)
    setError('')
    try {
      persistDraft()
      const interview = await api<InterviewDetail>('/interviews/start', {
        method: 'POST', body: parsed.data, idempotencyKey: operation.current.key, signal,
      })
      if (signal.aborted) return
      const { id } = interview.session
      if (!id) throw new Error('Could not open your interview. Try again.')
      sessionStorage.removeItem(storageKey)
      navigate(`/interview/${id}`, { state: { autoStartCamera: parsed.data.devices.camera } })
    } catch (cause) {
      if (signal.aborted) return
      if (cause instanceof ApiError && cause.code === 'interview_not_found') {
        operation.current = null
        persistDraft()
      }
      setError(cause instanceof Error ? cause.message : 'Could not start your interview.')
    } finally {
      request.current = null
      if (!signal.aborted) setWorking(false)
    }
  }

  return <div className="workspace-stack workspace-setup"><PageHeading title="New interview">Build a practice session around the role you want.</PageHeading>
    {preview && <div className="notice demo-notice">Local demo · Use the question bank, try the interview controls, and review your transcript. Demo records reset when the server restarts.</div>}
    <ol className="stepper" aria-label="Setup steps">{steps.map(([Icon, name], index) => <li key={name}><button type="button" aria-current={index === step ? 'step' : undefined} className={index === step ? 'current' : index < step ? 'done' : ''} disabled={index > step || working} onClick={() => move(index)}><span>{index < step ? <Check size={17}/> : <Icon size={17}/>}</span>{name}</button></li>)}</ol>
    <section className="panel wizard workspace-wizard" aria-label={steps[step][2]}>
      <div className="wizard-heading"><h2>{steps[step][2]}</h2><span>Step {step + 1} of {steps.length}</span></div>
      {step === 0 && <div className="stack">
        <label>Search career fields<span className="search-field"><Search size={17}/><input value={fieldSearch} onChange={event => setFieldSearch(event.target.value)} placeholder="Try healthcare or engineering"/></span></label>
        {fields.loading && !fields.data ? <Spinner text="Loading careers…"/> : null}
        {fields.error && <Problem error={fields.error} retry={fields.reload}/>}
        <div className="field-grid">{fields.data?.filter(field => `${field.name} ${field.description}`.toLowerCase().includes(fieldSearch.trim().toLowerCase())).map(field => {
          const Icon = fieldIcons[field.icon] || BriefcaseBusiness
          return <button type="button" className="select-card" key={field.id} aria-pressed={!customField && fieldId === field.id} onClick={() => {
            if (fieldId === field.id && !customField) return
            setCustomField(false); setCustomPosition(false); setJobSearch('')
            updateCareer({ careerFieldId: field.id, jobPositionId: undefined, customCareer: undefined, customPosition: undefined, specialization: '', description: '' })
          }}><span className="feature-icon"><Icon size={18}/></span><span><strong>{field.name}</strong><small>{field.description}</small></span></button>
        })}<button type="button" className="select-card workspace-custom-card" aria-pressed={customField} onClick={() => {
          if (customField) return
          setCustomField(true); setCustomPosition(true)
          updateCareer({ careerFieldId: undefined, jobPositionId: undefined, specialization: '', description: '' })
        }}><span className="feature-icon"><Plus size={18}/></span><span><strong>Custom career</strong><small>Enter a field and position.</small></span></button></div>
        {customField && <label>Custom career field<input value={draft.customCareer ?? ''} maxLength={100} onChange={event => update('customCareer', event.target.value)}/></label>}
        {fieldId && !customField && <div className="form-grid">
          <label>Search job positions<span className="search-field"><Search size={17} aria-hidden="true"/><input value={jobSearch} onChange={event => setJobSearch(event.target.value)} placeholder="Filter positions"/></span></label>
          <label>Job position<select disabled={positions.loading && !currentPositions.length} value={customPosition ? 'custom' : draft.jobPositionId ?? ''} onChange={event => {
            const custom = event.target.value === 'custom'
            const jobPositionId = custom ? undefined : event.target.value || undefined
            setCustomPosition(custom)
            updateCareer({ jobPositionId, customPosition: undefined, specialization: '', description: '' })
          }}><option value="">{positions.loading ? 'Loading positions…' : 'Choose a position'}</option>{currentPositions.filter(position => position.id === draft.jobPositionId || position.name.toLowerCase().includes(jobSearch.trim().toLowerCase())).map(position => <option key={position.id} value={position.id}>{position.name}</option>)}<option value="custom">Custom position</option></select></label>
        </div>}
        {fieldId && positions.error && <Problem error={positions.error} retry={positions.reload}/>}
        {(customField || customPosition) && <label>Custom job position<input value={draft.customPosition ?? ''} maxLength={100} onChange={event => update('customPosition', event.target.value)}/></label>}
        {(selectedPosition || customField || customPosition) && <label>Specialization <small>Optional</small><input list="specializations" value={draft.specialization} maxLength={120} onChange={event => update('specialization', event.target.value)}/><datalist id="specializations">{selectedPosition?.suggestedSpecializations.map(value => <option key={value} value={value}/>)}</datalist></label>}
        {(customField || customPosition) && <label>Profession description <small>Optional</small><textarea value={draft.description} maxLength={600} onChange={event => update('description', event.target.value)}/></label>}
      </div>}
      {step === 1 && <div className="form-grid workspace-format">
        <Select label="Experience level" values={experienceLevels} value={draft.experience} change={value => update('experience', value)}/>
        <Select label="Interview type" values={interviewTypes} value={draft.interviewType} change={value => update('interviewType', value)}/>
        <Select label="Difficulty" values={difficulties} value={draft.difficulty} change={value => update('difficulty', value)}/>
        <label>Number of questions<select value={draft.questionCount} onChange={event => update('questionCount', Number(event.target.value) as Draft['questionCount'])}>{questionCounts.map(value => <option key={value} value={value}>{value} questions</option>)}</select></label>
        {categories.includes(draft.interviewType as typeof categories[number]) && <p className="muted">Practice focuses on {title(draft.interviewType).toLowerCase()} questions.</p>}
      </div>}
      {step === 2 && <div className="stack"><div className="interviewer-grid">
        {(['alex', 'sarah'] as const).map(character => <button key={character} type="button" className="interviewer-choice" aria-pressed={draft.interviewer === character} onClick={() => update('interviewer', character)}><span className="character-preview"><img src={`/avatars/${character}/idle.png`} alt=""/></span><strong>{title(character)}</strong></button>)}
      </div><Select label="Interviewer personality" values={personalities} value={draft.personality} change={value => update('personality', value)}/>
      <DeviceTest character={draft.interviewer} language={draft.language} selectedVoice={draft.devices.voiceURI} speechRate={draft.devices.rate} /></div>}
      {step === 3 && <div className="stack">
        <DeviceTest character={draft.interviewer} language={draft.language} selectedVoice={draft.devices.voiceURI} speechRate={draft.devices.rate}/>
        <div className="form-grid">
          <Select label="Interview language" values={languages} value={draft.language} change={value => update('language', value)}/>
          <label>Interviewer voice<select value={draft.devices.voiceURI} onChange={event => updateDevice('voiceURI', event.target.value)}><option value="">Browser default</option>{voices.map(voice => <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} ({voice.lang})</option>)}</select></label>
          <label>Speech rate<select value={draft.devices.rate} onChange={event => updateDevice('rate', Number(event.target.value))}>{[.75, 1, 1.25, 1.5].map(rate => <option key={rate} value={rate}>{rate}×</option>)}</select></label>
        </div>
        <div className="form-grid workspace-device-toggles">{([['voice', 'Voice playback'], ['subtitles', 'Subtitles'], ['microphone', 'Prefer answering by microphone'], ['camera', 'Start with a camera preview'], ['autoSubmit', 'Submit after sustained silence'], ['reducedMotion', 'Reduce animations']] as const).map(([key, label]) => <label className="checkbox-line" key={key}><input type="checkbox" checked={draft.devices[key]} onChange={event => updateDevice(key, event.target.checked)}/>{label}</label>)}</div>
        <p className="muted">Browser speech recognition may process audio through the browser vendor. You can always type or edit your answers.</p>
      </div>}
      {step === 4 && <div className="stack">
        <dl className="summary-grid">{Object.entries({ 'Career field': selectedField?.name ?? draft.customCareer, 'Job position': selectedPosition?.name ?? draft.customPosition,
          Specialization: draft.specialization, Experience: title(draft.experience), Interview: title(draft.interviewType), Difficulty: title(draft.difficulty),
          Interviewer: `${title(draft.interviewer)} · ${title(draft.personality)}`, Questions: draft.questionCount, Language: title(draft.language),
          Devices: `${draft.devices.voice ? 'Voice on' : 'Voice off'} · ${draft.devices.subtitles ? 'Subtitles on' : 'Subtitles off'} · ${draft.devices.microphone ? 'Prefer microphone input' : 'Prefer typed input'} · ${draft.devices.camera ? 'Ask to start camera' : 'Camera off'} · ${draft.devices.autoSubmit ? 'Auto-submit' : 'Manual submit'}`,
        }).filter(([,value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {aiAvailable && <label>Practice mode<select value={draft.mode} onChange={event => update('mode', event.target.value as Draft['mode'])}><option value="basic">Basic question-bank practice</option><option value="ai">AI-powered interview</option></select></label>}
        {draft.mode === 'ai' && aiAvailable ? <label className="checkbox-line consent"><input type="checkbox" checked={draft.consent} onChange={event => update('consent', event.target.checked)}/><span>I understand that questions and submitted answers may be sent to Gemini, and free-tier submissions may be used to improve Google products. <Link to="/privacy" target="_blank">Read the privacy policy</Link>.</span></label> : <p className="muted">Practice uses the question bank and provides a transcript and completion summary.</p>}
        <button type="button" className="text-button align-start" onClick={() => move(0)} disabled={working}>Edit configuration</button>
      </div>}
      {error && <Problem error={error}/>}
      <div className="wizard-footer">{step > 0 ? <button type="button" className="button secondary" disabled={working} onClick={() => move(step - 1)}><ChevronLeft size={17}/> Back</button> : <Link to="/dashboard" className="button secondary">Cancel</Link>}
        {step < 4 ? <button type="button" className="button primary" onClick={() => move(step + 1)}>Continue</button> : <button type="button" className="button primary" disabled={working} onClick={() => void start()}><Sparkles size={16}/>{working ? 'Starting…' : 'Start Interview'}</button>}
      </div>
    </section></div>
}

export function Select<T extends string>({ label, values, value, change }: { label: string; values: readonly T[]; value: T; change: (value: T) => void }) {
  return <label>{label}<select value={value} onChange={event => change(event.target.value as T)}>{values.map(option => <option key={option} value={option}>{title(option)}</option>)}</select></label>
}
