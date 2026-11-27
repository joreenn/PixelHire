import { motion, useReducedMotion } from 'framer-motion'
import { Activity, AudioLines, BookOpen, BriefcaseBusiness, CodeXml, GraduationCap, HeartPulse, Hotel, Menu, Mic, MicOff, MessageSquareText, ScanFace, Sparkles, VideoOff, X, ChartNoAxesCombined, BadgeCheck } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Brand, ThemeToggle } from '../ui'
import { useSession } from '../lib/session'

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

export function PublicNav() {
  const [expanded, setExpanded] = useState(false)
  const { session, preview, demo, setPreview } = useSession()
  const active = session || preview
  return <header className="public-header"><div className="wrap nav-inner"><Brand/>
    <button className="icon-button mobile-menu" type="button" aria-label={expanded ? 'Close menu' : 'Open menu'} aria-expanded={expanded} aria-controls="primary-nav" onClick={() => setExpanded(!expanded)}>{expanded ? <X/> : <Menu/>}</button>
    <nav id="primary-nav" aria-label="Main navigation" className={expanded ? 'public-nav open' : 'public-nav'}>
      <a href="/#home" onClick={() => setExpanded(false)}>Home</a><a href="/#features" onClick={() => setExpanded(false)}>Features</a><a href="/#how-it-works" onClick={() => setExpanded(false)}>How It Works</a><a href="/#careers" onClick={() => setExpanded(false)}>Careers</a>{!active && <Link className="mobile-sign-in" to="/login">Sign In</Link>}
    </nav>
    <div className="nav-actions"><ThemeToggle/>{active ? <Link className="button primary nav-cta" to="/dashboard">Dashboard</Link> : <><Link className="sign-in" to="/login">Sign In</Link><Link className="button primary nav-cta" to={demo ? '/interview/setup' : '/register'} onClick={() => demo && setPreview(true)}>Get Started</Link></>}</div>
  </div></header>
}

export function Landing() {
  const { demo, setPreview, session, preview } = useSession()
  const reduced = useReducedMotion()
  const start = session || preview || demo ? '/interview/setup' : '/register'
  return <><PublicNav/><main id="home">
    <section className="hero"><div className="wrap hero-grid">
      <motion.div className="hero-copy" initial={reduced ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .45 }}>
        <div className="eyebrow hero-kicker"><Sparkles size={15}/> AI INTERVIEW PRACTICE</div>
        <h1>Your next interview <em>starts here.</em></h1>
        <p>Practice realistic job interviews with a virtual interviewer that adapts to your career, experience, and goals.</p>
        <div className="hero-actions"><Link className="button primary large" to={start} onClick={() => demo && setPreview(true)}>Start Practicing</Link><a className="button secondary large" href="#how-it-works">How It Works</a></div>
        <div className="hero-note"><BadgeCheck size={17}/> Practice Today. Get Hired Tomorrow.</div>
      </motion.div>
      <div className="hero-art">
        <div className="preview-window">
          <div className="preview-header"><span><i/><i/><i/></span><span><span className="preview-online"/> Practice interview</span><VideoOff size={14}/></div>
          <div className="preview-stage">
            <div className="preview-main-person"><img src="/avatars/sarah/idle.png" alt="Sarah, a pixel-art interviewer in a dark blazer"/><span>Sarah</span></div>
            <div className="preview-guest"><img src="/avatars/alex/idle.png" alt="Alex, a pixel-art interviewer in a navy blazer"/><span>Alex</span></div>
            <div className="preview-caption"><AudioLines size={16}/><span>What drew you to this role?</span></div>
          </div>
          <div className="preview-controls" aria-hidden="true"><span><Mic size={15}/></span><span><VideoOff size={15}/></span><span><MessageSquareText size={15}/></span><span className="preview-end"><MicOff size={15}/></span></div>
        </div>
      </div>
    </div></section>
    <section id="careers" className="career-band"><div className="wrap"><div className="career-intro"><h2>Find practice for your field.</h2><p>Choose a supported career or enter your own.</p></div><div className="career-tiles">
      {careerTiles.map(([Icon, label, description, color]) => <a key={label} href={session || preview || demo ? '/interview/setup' : '/register'} onClick={event => { if (demo && !event.defaultPrevented) setPreview(true) }}><span className={`tile-icon ${color}`}><Icon size={20}/></span><span><strong>{label}</strong><small>{description}</small></span></a>)}
    </div></div></section>
    <section id="features" className="wrap landing-section"><div className="section-heading"><span className="eyebrow">THE PRACTICE ROOM</span><h2>Prepare for the conversation.</h2></div><div className="feature-grid">{features.map(([Icon, label, description]) => <article key={label}><span className="feature-icon"><Icon size={22}/></span><h3>{label}</h3><p>{description}</p></article>)}</div></section>
    <section id="how-it-works" className="steps-section"><div className="wrap landing-section"><div className="section-heading"><span className="eyebrow"><BookOpen size={15}/> HOW IT WORKS</span><h2>From your first answer to your next practice.</h2></div><ol className="landing-steps">{['Choose your career', 'Customize your interview', 'Answer out loud or in writing', 'Review your feedback', 'Practice again'].map(step => <li key={step}>{step}</li>)}</ol><Link to={start} onClick={() => demo && setPreview(true)} className="button primary large">Start Practicing</Link></div></section>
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
