import { motion, useReducedMotion } from 'framer-motion'
import { Activity, ArrowDown, ArrowRight, ArrowUpRight, AudioLines, BriefcaseBusiness, CodeXml, GraduationCap, HeartPulse, Hotel, Menu, Mic, MessageSquareText, ScanFace, Sparkles, X, ChartNoAxesCombined } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Brand, ThemeToggle } from '../ui'
import { useSession } from '../lib/session'
import './public.css'

const features = [
  [Mic, 'Practice out loud', 'Use your voice to answer, or type when you need a quieter session.'],
  [BriefcaseBusiness, 'Questions for your role', 'Choose an industry, position, experience level, and interview type.'],
  [ScanFace, 'Meet Alex and Sarah', 'Practice face to face with an animated pixel-art interviewer.'],
  [MessageSquareText, 'Follow-up questions', 'In AI practice, your interviewer can ask you to explain or expand on a previous answer.'],
  [Sparkles, 'Feedback on your answers', 'Review individual answers, see what worked, and get ideas for your next practice.'],
  [ChartNoAxesCombined, 'Track your progress', 'Compare your interview history and skill scores across sessions.'],
] as const

const careerTiles = [
  [CodeXml, 'Technology', 'Software, IT & data', 'technology'],
  [HeartPulse, 'Healthcare', 'Nursing & medical sciences', 'health'],
  [BriefcaseBusiness, 'Business', 'Management, sales & finance', 'business'],
  [GraduationCap, 'Education', 'Teaching & student support', 'education'],
  [Activity, 'Engineering', 'Civil, mechanical & more', 'engineering'],
  [Hotel, 'Hospitality', 'Travel, tourism & service', 'hospitality'],
] as const

const interviewers = {
  sarah: { name: 'Sarah', attire: 'dark blazer', question: 'What drew you to this role?' },
  alex: { name: 'Alex', attire: 'navy blazer', question: 'Tell me about a challenge you solved.' },
}

export function PublicNav() {
  const [expanded, setExpanded] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const { session, preview, demo, setPreview } = useSession()
  const active = session || preview
  return <header className="public-header" onKeyDown={event => {
    if (expanded && event.key === 'Escape') { setExpanded(false); menuButton.current?.focus() }
  }}><div className="wrap nav-inner"><Brand/>
    <button ref={menuButton} className="icon-button mobile-menu" type="button" aria-label={expanded ? 'Close menu' : 'Open menu'} aria-expanded={expanded} aria-controls="primary-nav" onClick={() => setExpanded(!expanded)}>{expanded ? <X/> : <Menu/>}</button>
    <nav id="primary-nav" aria-label="Main navigation" className={expanded ? 'public-nav open' : 'public-nav'}>
      <a href="/#home" onClick={() => setExpanded(false)}>Home</a><a href="/#features" onClick={() => setExpanded(false)}>Features</a><a href="/#how-it-works" onClick={() => setExpanded(false)}>How It Works</a><a href="/#careers" onClick={() => setExpanded(false)}>Careers</a>{!active && <Link className="mobile-sign-in" to="/login">Sign In</Link>}
      <Link className="mobile-cta" to={active ? '/dashboard' : demo ? '/interview/setup' : '/register'} onClick={() => { setExpanded(false); if (demo && !active) setPreview(true) }}>{active ? 'Dashboard' : 'Get Started'}</Link>
    </nav>
    <div className="nav-actions"><ThemeToggle/>{active ? <Link className="button primary nav-cta" to="/dashboard">Dashboard</Link> : <><Link className="sign-in" to="/login">Sign In</Link><Link className="button primary nav-cta" to={demo ? '/interview/setup' : '/register'} onClick={() => demo && setPreview(true)}>Get Started</Link></>}</div>
  </div></header>
}

export function Landing() {
  const { demo, setPreview, session, preview } = useSession()
  const reduced = useReducedMotion()
  const [interviewer, selectInterviewer] = useState<keyof typeof interviewers>('sarah')
  const start = session || preview || demo ? '/interview/setup' : '/register'
  const selected = interviewers[interviewer]
  const startDemo = () => { if (demo) setPreview(true) }
  return <><PublicNav/><main id="home">
    <section className="landing-hero"><div className="wrap landing-hero-grid">
      <motion.div className="landing-copy" initial={reduced ? false : { y: 8 }} animate={{ y: 0 }} transition={{ duration: .38, ease: 'easeOut' }}>
        <div className="landing-kicker"><span aria-hidden="true"/> Interview practice studio</div>
        <h1>Your next<br className="hero-break"/> interview <em>starts here.</em></h1>
        <p>Practice interview questions for your field with a pixel-art interviewer. Speak or type your answers and get feedback for the role you want.</p>
        <div className="landing-hero-actions"><Link className="button primary large" to={start} onClick={startDemo}>Start Practicing <ArrowRight size={17} aria-hidden="true"/></Link><a className="landing-text-link" href="#how-it-works">How It Works <ArrowDown size={16} aria-hidden="true"/></a></div>
      </motion.div>
      <div className="landing-preview">
        <div className="landing-preview-top"><span><ScanFace size={17} aria-hidden="true"/> Studio preview</span><span><span className="landing-preview-dot" aria-hidden="true"/> Sample question</span></div>
        <div className="landing-preview-stage">
          <motion.img key={interviewer} src={`/avatars/${interviewer}/idle.png`} alt={`${selected.name}, a pixel-art interviewer in a ${selected.attire}`} width={128} height={112} initial={reduced ? false : { opacity: .4 }} animate={{ opacity: 1 }} transition={{ duration: .24 }}/>
          <div className="landing-frame-marks" aria-hidden="true"><i/><i/><i/><i/></div>
          <div className="landing-question" aria-live="polite"><AudioLines size={20} aria-hidden="true"/><span>{selected.question}</span></div>
        </div>
        <div className="landing-preview-footer">
          <span>Meet your interviewer</span>
          <div className="landing-interviewers" role="group" aria-label="Preview interviewer">
            {Object.entries(interviewers).map(([key, { name }]) => <button key={key} type="button" aria-pressed={interviewer === key} onClick={() => selectInterviewer(key as keyof typeof interviewers)}><img src={`/avatars/${key}/idle.png`} alt="" width={128} height={112}/>{name}</button>)}
          </div>
        </div>
      </div>
    </div></section>
    <section id="careers" className="landing-careers"><div className="wrap"><div className="landing-section-title"><h2>Find practice for your field.</h2><p>Choose a career or enter your own.</p></div><div className="landing-career-grid">
      {careerTiles.map(([Icon, label, description, color]) => <Link key={label} to={start} onClick={startDemo}><span className={`landing-career-icon ${color}`}><Icon size={21} aria-hidden="true"/></span><span><strong>{label}</strong><small>{description}</small></span><ArrowUpRight className="career-link-arrow" size={15} aria-hidden="true"/></Link>)}
    </div></div></section>
    <section id="features" className="wrap landing-features"><div className="landing-section-title"><h2>Prepare for the conversation.</h2></div><div className="landing-features-grid">{features.map(([Icon, label, description]) => <article key={label}><span className="feature-icon"><Icon size={22} aria-hidden="true"/></span><h3>{label}</h3><p>{description}</p></article>)}</div></section>
    <section id="how-it-works" className="landing-process"><div className="wrap landing-process-grid"><div><span className="landing-kicker"><span aria-hidden="true"/> How it works</span><h2>One interview.<br/>A better next answer.</h2><Link to={start} onClick={startDemo} className="button primary large">Start Practicing <ArrowRight size={17} aria-hidden="true"/></Link></div><ol>{['Choose your career', 'Customize your interview', 'Answer out loud or in writing', 'Review your feedback', 'Practice again'].map(step => <li key={step}>{step}</li>)}</ol></div></section>
  </main><PublicFooter/></>
}

export function PublicFooter() {
  return <footer className="public-footer"><div className="wrap footer-inner"><div><Brand/><p>AI feedback is for interview practice and does not determine hiring outcomes.</p></div><nav aria-label="Footer"><a href="/#features">Features</a><a href="/#careers">Careers</a><Link to="/privacy">Privacy Policy</Link><Link to="/terms">Terms of Use</Link></nav></div></footer>
}

export function Legal({ terms = false }: { terms?: boolean }) {
  return <><PublicNav/><main className="wrap legal"><h1>{terms ? 'Terms of Use' : 'Privacy Policy'}</h1>{terms ? <>
    <h2>Educational use</h2><p>PixelHire provides mock interview practice. Interview questions, feedback, and scores are educational aids. They do not represent an employer, a hiring decision, professional certification, or medical, legal, or financial advice. Verify professional information independently.</p>
    <h2>Appropriate content</h2><p>Use fictional or anonymized examples. Keep actual patient records, employer information, credentials, identity documents, and other people’s personal data out of your answers. Use your own account and respect provider usage limits.</p>
    <h2>Availability</h2><p>Access may be interrupted by browser compatibility, provider availability, or quotas. You can use basic practice when AI feedback is unavailable.</p>
  </> : <>
    <h2>Account and interview data</h2><p>Firebase Authentication handles sign-in. Cloud Firestore stores your profile, preferences, submitted answers, and interview history. Your saved interviews are available until you delete them or delete your account. Account deletion removes the sign-in account and practice records. PixelHire retains a deletion marker to prevent an interrupted request from restoring the records. Providers may retain operational logs or backups under their own policies.</p>
    <h2>Microphone and camera</h2><p>Browser speech recognition can send audio to the browser vendor for transcription. PixelHire stores submitted answer text and does not store raw microphone audio. Camera preview is optional and stays on your device. PixelHire does not upload, record, or analyze camera footage.</p>
    <h2>AI-powered practice</h2><p>If you choose AI practice, PixelHire sends your interview configuration, questions, and submitted answers to Google Gemini. We omit your account email, authentication token, and camera footage. Google handles submissions according to its applicable terms. Free-tier AI services may use submitted data to improve products. Use fictional or anonymized examples and avoid identifying patient or employer information. <a href="https://ai.google.dev/gemini-api/terms">Gemini API terms</a></p>
    <h2>Your choices</h2><p>Choose basic practice to keep interview answers out of Gemini, type your responses instead of using speech recognition, or leave your camera disabled. Delete individual interviews from History or delete your account from Settings.</p>
  </>}</main><PublicFooter/></>
}

export function NotFound() {
  return <><PublicNav/><main className="wrap legal"><h1>Page not found</h1><p>This address doesn’t lead to a PixelHire page.</p><Link to="/" className="button primary">Back to home</Link></main></>
}
