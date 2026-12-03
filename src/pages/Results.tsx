import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ClipboardList, Printer, RotateCcw, Trash2 } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { scoreKeys, type Evaluation, type InterviewDetail, type InterviewConfig } from '../../shared/contracts'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import { duration, Empty, formatDate, PageHeading, Problem, Spinner, title, useQuery } from '../ui'
import { Confirm, useTimezone } from './Practice'

export const skillNames = { relevance: 'Answer relevance', knowledge: 'Professional knowledge', communication: 'Communication clarity', structure: 'Answer structure', completeness: 'Completeness' }
function classification(score: number) {
  if (score >= 90) return 'Excellent'
  if (score >= 80) return 'Very Good'
  if (score >= 70) return 'Good'
  if (score >= 60) return 'Needs Improvement'
  return 'Requires More Practice'
}

export default function Results() {
  const { sessionId } = useParams()
  return <InterviewReport key={sessionId} sessionId={sessionId}/>
}

function InterviewReport({ sessionId }: { sessionId: string | undefined }) {
  const location = useLocation()
  const navigate = useNavigate()
  const path = `/interviews/${sessionId}`
  const result = useQuery(signal => api<InterviewDetail>(path, { signal }), path)
  const timezone = useTimezone()
  const { aiAvailable } = useSession()
  const [updated, setUpdated] = useState<InterviewDetail | null>(null)
  const [working, setWorking] = useState(false)
  const [remove, setRemove] = useState(false)
  const [error, setError] = useState('')
  const transcript = useRef<HTMLElement>(null)
  const request = useRef<AbortController | null>(null)
  const report = updated ?? result.data
  const hasReport = Boolean(report)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (location.hash === '#transcript' && hasReport) transcript.current?.scrollIntoView()
  }, [location.hash, hasReport])

  async function requestReport(method: 'GET' | 'POST' | 'DELETE') {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    setError(''); setWorking(true)
    try {
      if (method === 'DELETE') {
        await api(path, { method, signal })
        if (!signal.aborted) navigate('/history', { replace: true })
      } else {
        const next = method === 'GET' ? await api<InterviewDetail>(path, { signal }) :
          await api<InterviewDetail>(`${path}/evaluate`, { method, body: {}, idempotencyKey: crypto.randomUUID(), signal })
        if (!signal.aborted) setUpdated(next)
      }
    } catch (cause) {
      if (!signal.aborted) setError(cause instanceof Error ? cause.message : 'The request could not be completed.')
    } finally {
      request.current = null
      if (!signal.aborted) setWorking(false)
    }
  }
  if (result.loading && !report) return <Spinner text="Loading interview results…"/>
  if (!report || result.error) return <Problem error={result.error || 'Interview not found.'} retry={result.reload}/>
  const { session, questions, answers, evaluation } = report
  const active = session.status === 'in-progress' || session.status === 'paused'
  const answered = answers.filter(answer => !answer.skipped).length
  const skipped = answers.filter(answer => answer.skipped).length
  const unanswered = session.config.questionCount - answered - skipped
  const completion = Math.round(100 * answered / session.config.questionCount)
  const score = evaluation?.overallScore ?? null
  const evaluationStatus = !active && session.config.mode === 'ai' && evaluation?.status !== 'completed'
    ? report.evaluationAvailability?.status ?? (aiAvailable ? undefined : 'disabled')
    : undefined
  const action = evaluationStatus === 'available' || evaluationStatus === 'provider-retry' ? 'POST' :
    evaluationStatus === 'daily-limit' ? 'GET' : undefined
  const actionLabel = action === 'GET' ? 'Check Evaluation Availability' : 'Retry Evaluation'
  const pendingLabel = action === 'GET' ? 'Checking…' : 'Evaluating…'
  const practiceConfig: InterviewConfig = {
    ...session.config,
    mode: aiAvailable && evaluationStatus !== 'disabled' ? session.config.mode : 'basic',
    consent: false,
  }
  const overviewHeading = score !== null ? classification(score) : active ? 'Interview in progress' :
    session.config.mode === 'basic' || evaluationStatus === 'disabled' ? 'Practice summary' : 'AI score unavailable'

  return <article className="report workspace-stack workspace-report"><PageHeading title={session.jobPosition} actions={<Link className="button primary" to={active ? `/interview/${session.id}` : '/interview/setup'} state={active ? undefined : { config: practiceConfig }}>{active ? 'Resume Interview' : 'Practice Again'}</Link>}>
    {session.careerField}{session.config.specialization ? ` · ${session.config.specialization}` : ''}</PageHeading>
    {error && !remove && <Problem error={error}/>}
    {report.notice && <div role="status" className="notice">{report.notice}</div>}
    <section className="panel content-panel report-overview"><div className="score-wrap">
      <div className="score-ring" aria-label={score === null ? 'Score unavailable' : `${score} out of 100`}>
        <svg viewBox="0 0 108 108" aria-hidden="true"><circle cx="54" cy="54" r="48"/><circle cx="54" cy="54" r="48" pathLength="100" strokeDasharray={`${score ?? 0} 100`}/></svg><strong>{score === null ? '—' : score}<small>{score === null ? 'No score' : '/100'}</small></strong>
      </div></div><div><h2>{overviewHeading}</h2>
      {evaluationStatus ? <p role="status">{availabilityMessage(evaluationStatus, report.evaluationAvailability?.resetsAt, timezone)}</p> :
        <p>{evaluation?.summary || 'Your submitted answers and skipped questions appear in the transcript.'}</p>}
      <div className="report-metrics"><span><CheckCircle2 size={15} aria-hidden="true"/>{answered} answered</span><span>{skipped} skipped</span>{unanswered > 0 && <span>{unanswered} unanswered</span>}<span>{completion}% answered</span></div>
      {action && answered > 0 && <button type="button" className="button secondary" disabled={working} onClick={() => void requestReport(action)}><RotateCcw size={17}/>{working ? pendingLabel : actionLabel}</button>}
    </div></section>
    <section className="panel content-panel workspace-report-details" aria-label="Interview details"><dl className="summary-grid">{Object.entries({
      Status: title(session.status), Interviewer: title(session.config.interviewer), Interview: title(session.config.interviewType), Difficulty: title(session.config.difficulty),
      Experience: title(session.config.experience), Date: formatDate(session.startedAt, timezone), Duration: duration(session.durationSeconds),
    }).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl></section>
    {evaluation && <EvaluationSections evaluation={evaluation}/>}
    {evaluation?.status === 'completed' && evaluation.coverage.length > 0 && <NextPractice evaluation={evaluation} config={practiceConfig}/>}
    <section className="panel content-panel workspace-transcript" id="transcript" ref={transcript}><div className="row-heading"><h2><ClipboardList size={20} aria-hidden="true"/> Question-by-question review</h2></div>
      {questions.length ? questions.map(question => {
        const answer = answers.find(item => item.questionId === question.id)
        const feedback = evaluation?.questionFeedback.find(item => item.questionId === question.id)
        return <details key={question.id} className="question-review"><summary><span><small>Question {question.number} · {title(question.category)}{question.source === 'bank' ? ' · Question bank' : question.isFollowUp ? ' · Follow-up' : ''}</small><strong>{question.text}</strong></span>{feedback?.score !== null && feedback?.score !== undefined && <span>{feedback.score}/100</span>}</summary>
          <div>{question.competency && <p><strong>Competency</strong> {question.competency}</p>}<p><strong>Your answer</strong></p><p className="answer-copy">{answer?.skipped ? 'Skipped' : answer?.text ?? 'Unanswered'}</p>
            {feedback && <dl className="feedback-list">{Object.entries({ 'What worked': feedback.effective, 'What was missing': feedback.missing, 'How to improve': feedback.improvement, 'Example answer': feedback.example }).filter(([, value]) => value).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
          </div>
        </details>
      }) : <Empty title="No interview questions recorded"/>}
    </section>
    <div className="actions report-actions"><Link className="button secondary" to="/dashboard">Return to Dashboard</Link><Link className="button secondary" to="/history">View Interview History</Link><button className="button secondary" type="button" onClick={() => printReport()}><Printer size={17}/> Print or Save as PDF</button><button className="button secondary danger-text" type="button" onClick={() => { setError(''); setRemove(true) }}><Trash2 size={17}/> Delete Interview</button></div>
    {remove && <Confirm title="Delete this interview?" cancel={() => { setRemove(false); setError('') }} confirm={() => void requestReport('DELETE')} working={working} error={error}>The transcript and evaluation will be removed from your history.</Confirm>}
  </article>
}

function availabilityMessage(status: NonNullable<InterviewDetail['evaluationAvailability']>['status'], resetsAt: string | undefined, timezone: string) {
  switch (status) {
    case 'available':
      return 'AI feedback is available for this interview.'
    case 'disabled':
      return 'This version of PixelHire uses question-bank practice. Your saved answers are available in the transcript.'
    case 'session-limit':
      return 'This interview has reached its lifetime evaluation request limit. Your saved answers are available in the transcript.'
    case 'daily-limit': {
      const reset = resetsAt ? Date.parse(resetsAt) : NaN
      const formatted = Number.isFinite(reset) ? new Intl.DateTimeFormat(undefined, {
        month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone: timezone,
      }).format(reset) : null
      return formatted ? `The daily AI request limit has been reached. Check again after ${formatted}.` :
        'The daily AI request limit has been reached. Check again after the daily reset.'
    }
    case 'provider-retry':
      return 'AI feedback is temporarily unavailable. Your answers are saved, and you can try again later.'
    case 'insufficient-evidence':
      return 'These answers contain too little detail for a reliable score. Review them in the transcript or start another practice.'
  }
}

function NextPractice({ evaluation, config }: { evaluation: Evaluation; config: InterviewConfig }) {
  const focus = [...evaluation.coverage].sort((a, b) => (evaluation.categoryScores[a] ?? 100) - (evaluation.categoryScores[b] ?? 100))[0]
  const interviewType = focus === 'knowledge' ? 'technical' : focus === 'structure' || focus === 'completeness' ? 'behavioral' : 'general'
  return <section className="panel content-panel"><h2>Suggested next interview</h2><p>Practice {title(interviewType).toLowerCase()} questions to work on {skillNames[focus].toLowerCase()}. Keep your role and difficulty for the next session.</p><Link className="button secondary report-next" to="/interview/setup" state={{ config: { ...config, interviewType, consent: false } }}>Set Up This Practice</Link></section>
}

function printReport() {
  const closed = Array.from(document.querySelectorAll<HTMLDetailsElement>('.report details:not([open])'))
  closed.forEach(item => { item.open = true })
  window.print()
  closed.forEach(item => { item.open = false })
}

function EvaluationSections({ evaluation }: { evaluation: Evaluation }) {
  const { statistics, coverage } = evaluation
  const lists = Object.entries({ Strengths: evaluation.strengths, 'Areas for improvement': evaluation.improvementAreas,
    'Recommended study topics': evaluation.recommendedStudyTopics, 'Practice plan': evaluation.practicePlan })
  return <>{evaluation.status === 'completed' && <section className="panel content-panel"><h2>Common skills</h2><div className="skill-grid">
    {scoreKeys.map(key => <div key={key}><span>{skillNames[key]}</span><strong>{evaluation.categoryScores[key] ?? 'Unavailable'}</strong><progress aria-label={skillNames[key]} max={100} value={evaluation.categoryScores[key] ?? 0}/></div>)}
  </div><p className="muted">Scoring coverage includes {coverage.length} of {scoreKeys.length} categories.</p></section>}
    {evaluation.professionalCompetencies.length > 0 && <section className="panel content-panel"><h2>Professional competencies</h2><div className="form-grid">{evaluation.professionalCompetencies.map(item => <article className="mini-panel" key={item.name}><h3>{item.name} <span>{item.score}/100</span></h3><p>{item.feedback}</p></article>)}</div></section>}
    {lists.some(([, values]) => values.length) && <section className="panel content-panel"><div className="form-grid">{lists.filter(([, values]) => values.length).map(([label, values]) => <div key={label}><h2>{label}</h2><ul>{values.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul></div>)}</div></section>}
    <section className="panel content-panel"><h2>Answer statistics</h2><dl className="summary-grid">
      <div><dt>Submitted words</dt><dd>{statistics.words}</dd></div>
      <div><dt>Average answer length</dt><dd>{statistics.answered ? Math.round(statistics.words / statistics.answered) : '—'}</dd></div>
      <div><dt>Answering time</dt><dd>{duration(statistics.answerSeconds)}</dd></div>
      <div><dt>Average answering time</dt><dd>{statistics.answered ? duration(Math.round(statistics.answerSeconds / statistics.answered)) : '—'}</dd></div>
      <div><dt>Estimated speaking pace</dt><dd>{statistics.estimatedWpm === null ? 'Unavailable' : `${statistics.estimatedWpm} words per minute`}</dd></div>
      {statistics.estimatedFillers !== undefined && <div><dt>Estimated “um” and “uh”</dt><dd>{statistics.estimatedFillers}</dd></div>}
    </dl>{statistics.estimatedWpm !== null && <p className="muted speech-estimate-note">Speaking pace uses measured speech in unedited voice answers. Your browser may omit fillers or misrecognize words.</p>}</section>
  </>
}
