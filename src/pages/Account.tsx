import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { EmailAuthProvider, reauthenticateWithCredential, signOut, updatePassword } from 'firebase/auth'
import { CircleUserRound, Eye, EyeOff, Save, ShieldCheck, Trash2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { difficulties, experienceLevels, interviewers, interviewTypes, languages, personalities, questionCounts, type CareerField, type JobPosition, type Usage } from '../../shared/contracts'
import { api, ApiError } from '../lib/api'
import { firebaseAuth, firebaseErrorMessage } from '../lib/firebase'
import { defaultProfile, loadAccountPreferences, loadProfile, saveProfile, saveSettings, type Profile as ProfileData, type Settings as SettingsData } from '../lib/preferences'
import { clearSetupDrafts } from '../lib/practice'
import { clearAnswerDrafts } from '../lib/answerDrafts'
import { useSession } from '../lib/session'
import { DeviceTest } from '../interview/DeviceTest'
import { useVoices } from '../interview/speech'
import { PageHeading, Problem, Spinner, useQuery } from '../ui'
import { Select } from './Setup'

export function Profile() {
  const { session, name, preview } = useSession()
  const userId = session?.user.id
  const result = useQuery(signal => loadProfile(userId, name, signal), `profile-${userId}`)
  return <><PageHeading eyebrow="YOUR WORKSPACE" title="Your profile">Update your name, time zone, and career preferences.</PageHeading>
    {result.loading && !result.data && <Spinner text="Loading your profile…"/>}
    {result.error && <Problem error={result.error} retry={result.reload}/>}
    {result.data && <ProfileForm key={userId ?? 'demo'} initial={result.data} email={session?.user.email} userId={userId} preview={preview}/>}
  </>
}

function ProfileForm({ initial, email, userId, preview }: { initial: ProfileData; email?: string; userId?: string; preview: boolean }) {
  const [form, setForm] = useState(initial)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [brokenImage, setBrokenImage] = useState('')
  const fields = useQuery(signal => api<CareerField[]>('/careers', { signal }), 'profile-careers')
  const fieldId = form.preferred_career_field_id
  const positions = useQuery(signal => fieldId ? api<JobPosition[]>(`/careers/${fieldId}/positions`, { signal }) : Promise.resolve([]), `profile-positions-${fieldId}`)
  const roles = positions.data?.filter(position => position.careerFieldId === fieldId) ?? []
  const chosenRole = roles.find(position => position.id === form.preferred_job_position_id)

  function update<K extends keyof ProfileData>(key: K, value: ProfileData[K]) {
    setSaved(false)
    setForm(current => ({ ...current, [key]: value }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true); setError(''); setSaved(false)
    try {
      await saveProfile(userId, { ...form, full_name: form.full_name.trim(), avatar_url: form.avatar_url.trim() })
      setSaved(true)
    } catch (cause) { setError(errorText(cause, 'Your profile could not be saved.')) }
    finally { setSaving(false) }
  }

  const safePicture = form.avatar_url.startsWith('https://') && form.avatar_url !== brokenImage
  return <form className="panel content-panel stack account-form" onSubmit={submit}>
    <div className="profile-heading">
      <div className="profile-picture">{safePicture ? <img src={form.avatar_url} alt="" referrerPolicy="no-referrer" onError={() => setBrokenImage(form.avatar_url)}/> : <CircleUserRound size={30}/>}</div>
      <div><h2>Personal details</h2><p>{preview ? 'Local demo profile' : email}</p></div>
    </div>
    <div className="form-grid">
      <label>Full name<input value={form.full_name} autoComplete="name" maxLength={100} required onChange={event => update('full_name', event.target.value)}/></label>
      <label>Time zone<input value={form.timezone} required placeholder={defaultProfile('').timezone} onChange={event => update('timezone', event.target.value)}/><small>Use an IANA time zone such as Asia/Manila.</small></label>
      <label>Profile picture URL<input type="url" pattern="https://.*" value={form.avatar_url} maxLength={600} placeholder="https://…" onChange={event => update('avatar_url', event.target.value)}/></label>
      <label>Career interest<input value={form.career_interest} maxLength={150} onChange={event => update('career_interest', event.target.value)}/></label>
    </div>
    <h2>Career preferences</h2>
    <div className="form-grid">
      <label>Preferred career field<select value={fieldId} onChange={event => {
        setSaved(false); setForm(current => ({ ...current, preferred_career_field_id: event.target.value, preferred_job_position_id: '', preferred_specialization: '' }))
      }}><option value="">No preference</option>{fieldId && !fields.data?.some(field => field.id === fieldId) && <option value={fieldId}>{fields.loading ? 'Loading career field…' : 'Saved career field (unavailable)'}</option>}{fields.data?.map(field => <option key={field.id} value={field.id}>{field.name}</option>)}</select></label>
      <label>Preferred job position<select value={form.preferred_job_position_id} disabled={!fieldId || positions.loading} onChange={event => {
        setSaved(false); setForm(current => ({ ...current, preferred_job_position_id: event.target.value, preferred_specialization: '' }))
      }}><option value="">No preference</option>{form.preferred_job_position_id && !chosenRole && <option value={form.preferred_job_position_id}>{positions.loading ? 'Loading position…' : 'Saved position (unavailable)'}</option>}{roles.map(position => <option key={position.id} value={position.id}>{position.name}</option>)}</select></label>
      <label>Preferred specialization<input value={form.preferred_specialization} maxLength={120} list="profile-specializations" onChange={event => update('preferred_specialization', event.target.value)}/><datalist id="profile-specializations">{chosenRole?.suggestedSpecializations.map(value => <option key={value} value={value}/>)}</datalist></label>
      <Select label="Experience level" values={experienceLevels} value={form.experience_level} change={value => update('experience_level', value)}/>
    </div>
    {fields.error && <Problem error={fields.error} retry={fields.reload}/>}
    {positions.error && fieldId && <Problem error={positions.error} retry={positions.reload}/>}
    {error && <Problem error={error}/>}
    {saved && <div className="notice" role="status">Profile saved.</div>}
    <div className="actions"><button type="submit" className="button primary" disabled={saving}><Save size={17}/> {saving ? 'Saving…' : 'Save profile'}</button></div>
  </form>
}

export function Settings() {
  const { session, name, preview } = useSession()
  const userId = session?.user.id
  const result = useQuery(signal => loadAccountPreferences(userId, name, signal), `settings-${userId}`)
  const usage = useQuery(signal => api<Usage>('/usage', { signal }), `settings-usage-${userId}`)
  return <><PageHeading eyebrow="YOUR WORKSPACE" title="Settings">Choose defaults for your interviews and manage your account.</PageHeading>
    {result.loading && !result.data && <Spinner text="Loading your settings…"/>}
    {result.error && <Problem error={result.error} retry={result.reload}/>}
    {result.data && <SettingsForm key={userId ?? 'demo'} initial={result.data.settings} userId={userId}/>}
    {usage.data && <section className="panel content-panel"><h2>AI usage</h2>{usage.data.aiAvailable ?
      <dl className="summary-grid"><div><dt>Interviews started</dt><dd>{usage.data.interviewsUsed} of {usage.data.interviewLimit}</dd></div><div><dt>Requests used</dt><dd>{usage.data.requestsUsed} of {usage.data.requestLimit}</dd></div><div><dt>Resets</dt><dd>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: result.data?.profile.timezone ?? 'Asia/Manila' }).format(new Date(usage.data.resetsAt))}</dd></div></dl>
      : <p className="muted">AI practice is unavailable. You can continue with basic question-bank practice.</p>}</section>}
    <section className="panel content-panel"><h2><ShieldCheck size={20}/> Privacy and account</h2><p>Manage your stored data. To delete individual interviews, open your interview history.</p><div className="actions"><Link to="/privacy">Privacy Policy</Link><Link to="/history">Interview history</Link></div>
      {preview ? <p className="muted">Local demo mode uses temporary practice records and browser preferences.</p> : <AccountActions/>}
    </section>
  </>
}

function SettingsForm({ initial, userId }: { initial: SettingsData; userId?: string }) {
  const { setTheme } = useSession()
  const [form, setForm] = useState(initial)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const voices = useVoices()
  function update<K extends keyof SettingsData>(key: K, value: SettingsData[K]) {
    setSaved(false); setForm(current => ({ ...current, [key]: value }))
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true); setError(''); setSaved(false)
    try { await saveSettings(userId, form); setTheme(form.theme); setSaved(true) }
    catch (cause) { setError(errorText(cause, 'Your settings could not be saved.')) }
    finally { setSaving(false) }
  }
  return <form className="panel content-panel stack account-form" onSubmit={submit}>
    <div><h2>Interview defaults</h2><p className="muted">You can change these when you start a new interview.</p></div>
    <div className="form-grid">
      <Select label="Preferred interviewer" values={interviewers} value={form.preferred_interviewer} change={value => update('preferred_interviewer', value)}/>
      <Select label="Interviewer personality" values={personalities} value={form.preferred_personality} change={value => update('preferred_personality', value)}/>
      <Select label="Interview type" values={interviewTypes} value={form.preferred_interview_type} change={value => update('preferred_interview_type', value)}/>
      <Select label="Difficulty" values={difficulties} value={form.preferred_difficulty} change={value => update('preferred_difficulty', value)}/>
      <label>Number of questions<select value={form.preferred_question_count} onChange={event => update('preferred_question_count', Number(event.target.value) as SettingsData['preferred_question_count'])}>{questionCounts.map(value => <option key={value} value={value}>{value} questions</option>)}</select></label>
      <Select label="Language" values={languages} value={form.preferred_language} change={value => update('preferred_language', value)}/>
    </div>
    <h2>Voice and devices</h2>
    <div className="form-grid">
      <label>Interviewer voice<select value={form.selected_voice} onChange={event => update('selected_voice', event.target.value)}><option value="">Browser default</option>{form.selected_voice && !voices.some(voice => voice.voiceURI === form.selected_voice) && <option value={form.selected_voice}>Saved voice (unavailable here)</option>}{voices.map(voice => <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} ({voice.lang})</option>)}</select></label>
      <label>Speech rate<input type="number" min=".6" max="1.5" step=".05" required value={Number.isNaN(form.speech_rate) ? '' : form.speech_rate} onChange={event => update('speech_rate', event.target.valueAsNumber)}/></label>
    </div>
    <div className="form-grid">{([['voice_enabled', 'Play the interviewer’s voice'], ['subtitles_enabled', 'Show subtitles'], ['microphone_enabled', 'Prefer answering by microphone'], ['camera_enabled', 'Start new interviews with a camera preview'], ['automatic_submission', 'Submit after sustained silence']] as const).map(([value, label]) => <label className="checkbox-line" key={value}><input type="checkbox" checked={form[value]} onChange={event => update(value, event.target.checked)}/>{label}</label>)}</div>
    <DeviceTest character={form.preferred_interviewer} language={form.preferred_language} selectedVoice={form.selected_voice} speechRate={form.speech_rate || 1}/>
    <h2>Appearance</h2>
    <div className="form-grid"><Select label="Color theme" values={['system', 'light', 'dark'] as const} value={form.theme} change={value => update('theme', value)}/><label className="checkbox-line"><input type="checkbox" checked={form.reduced_motion} onChange={event => update('reduced_motion', event.target.checked)}/> Reduce interview animations</label></div>
    {error && <Problem error={error}/>}
    {saved && <div className="notice" role="status">Settings saved.</div>}
    <div className="actions"><button type="submit" className="button primary" disabled={saving}><Save size={17}/> {saving ? 'Saving…' : 'Save settings'}</button></div>
  </form>
}

function AccountActions() {
  const [open, setOpen] = useState<'password' | 'delete' | null>(null)
  const [show, setShow] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [pending, setPending] = useState(false)
  const submitting = useRef(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const navigate = useNavigate()
  const { session } = useSession()

  function dismiss() { setOpen(null); setError(''); setShow(false); setConfirmation('') }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const action = open
    const user = firebaseAuth?.currentUser
    if (!firebaseAuth || !user?.email || user.uid !== session?.user.id || !action || submitting.current) return
    const data = new FormData(event.currentTarget)
    const currentPassword = String(data.get('currentPassword') ?? '')
    const password = String(data.get('password') ?? '')
    if (!currentPassword) { setError('Enter your current password.'); return }
    if (action === 'delete' && confirmation !== 'DELETE') return
    if (action === 'password' && (password.length < 12 || password !== data.get('confirm'))) {
      setError('Use at least 12 characters and enter the same password twice.')
      return
    }
    submitting.current = true
    setPending(true); setError(''); setNotice('')
    try {
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword))
      if (action === 'delete') {
        await user.getIdToken(true)
        if (firebaseAuth.currentUser?.uid !== user.uid) throw new ApiError('Your session changed. Sign in again to continue.', 401)
        await api('/account', { method: 'DELETE', body: { confirmation } })
        clearSetupDrafts(user.uid)
        clearAnswerDrafts(user.uid)
        if (firebaseAuth.currentUser?.uid === user.uid) await signOut(firebaseAuth).catch(() => undefined)
        navigate('/login', { replace: true, state: { notice: 'Your account was deleted.' } })
      } else {
        await updatePassword(user, password)
        dismiss()
        setNotice('Password updated.')
      }
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : firebaseErrorMessage(cause))
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return <><div className="actions account-actions">
    <button type="button" className="button secondary" onClick={() => setOpen('password')}>Change password</button>
    <button type="button" className="button secondary danger-text" onClick={() => setOpen('delete')}><Trash2 size={16}/> Delete account</button>
  </div>
  {notice && <div className="notice" role="status">{notice}</div>}
  {open && <Modal heading={open === 'delete' ? 'Delete your account?' : 'Change your password'} close={dismiss} pending={pending}>
    <form onSubmit={submit} className="stack">
      <label>Current password<input name="currentPassword" type="password" autoComplete="current-password" required maxLength={72}/></label>
      {open === 'delete' ? <><p>Your PixelHire profile, practice history, and scores will be removed from the active database.</p><label>Type DELETE to confirm<input value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" required/></label></> :
        <><label>New password<span className="password-input"><input name="password" type={show ? 'text' : 'password'} autoComplete="new-password" required minLength={12} maxLength={72}/><button type="button" className="icon-button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <EyeOff size={18}/> : <Eye size={18}/>}</button></span><small>Use at least 12 characters.</small></label><label>Confirm new password<input name="confirm" type={show ? 'text' : 'password'} autoComplete="new-password" minLength={12} maxLength={72} required/></label></>}
      {error && <Problem error={error}/>}
      <div className="actions"><button type="button" className="button secondary" disabled={pending} onClick={dismiss}>Cancel</button><button type="submit" className={`button ${open === 'delete' ? 'danger' : 'primary'}`} disabled={pending || (open === 'delete' && confirmation !== 'DELETE')}>{pending ? 'Please wait…' : open === 'delete' ? 'Delete account' : 'Update password'}</button></div>
    </form>
  </Modal>}</>
}

function Modal({ heading, children, close, pending }: { heading: string; children: ReactNode; close: () => void; pending: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return <dialog ref={dialog} className="panel confirmation" aria-labelledby="account-confirmation-title" onCancel={event => { event.preventDefault(); if (!pending) close() }}><h2 id="account-confirmation-title">{heading}</h2>{children}</dialog>
}

function errorText(error: unknown, fallback: string) {
  if (error instanceof Error && 'issues' in error && Array.isArray(error.issues)) return error.issues[0]?.message ?? fallback
  return error instanceof Error ? error.message : fallback
}
