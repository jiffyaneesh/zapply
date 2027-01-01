import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowUpRight, Moon, ShieldCheck, Sparkles, Terminal, Sun } from 'lucide-react'
import gsap from 'gsap'
import { useSession } from '../auth/session'
import { useDocumentScroll } from '../ui/documentScroll'
import { useTheme } from '../ui/theme'
import { FollowCursor } from './FollowCursor'
import { HoldButton } from './HoldButton'
import {
  APPROVAL_CODE,
  ARCHITECTURE_PILLARS,
  ATS_RADAR,
  DIFF_LINES,
  FILL_FIELDS,
  LOOP,
  ROLE,
  ROLE_SCORE,
  SCORE_REASONS,
  SOURCE_LABEL,
  SOURCE_MARK,
  TELEMETRY_PILLS,
  type ChapterId,
} from './holdMock'
import { WORKBENCH_PATH } from './paths'
import { useLandingMotion } from './useLandingMotion'
import './landing.css'

const AgentCoreScene = lazy(() =>
  import('./AgentCoreScene').then((module) => ({ default: module.AgentCoreScene })),
)

const ABSTRACT_VIDEO_SRC = '/landing/zapply-abstract.mp4'
const ABSTRACT_POSTER_SRC = '/landing/zapply-poster.jpg'
const ABSTRACT_STILL_SRC = '/landing/zapply-still.jpg'

const SCORE_RADIUS = 42
const SCORE_CIRCUMFERENCE = 2 * Math.PI * SCORE_RADIUS

class SceneGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  render() {
    if (this.state.failed) return <div className="lp-gl-fallback" />
    return this.props.children
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduced(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

  return reduced
}

function useDesktopLayout(): boolean {
  const [desktop, setDesktop] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 900px)').matches,
  )

  useEffect(() => {
    const media = window.matchMedia('(min-width: 900px)')
    const sync = () => setDesktop(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

  return desktop
}

export function LandingPage() {
  useDocumentScroll()
  const root = useRef<HTMLDivElement>(null)
  const reduced = usePrefersReducedMotion()
  const desktop = useDesktopLayout()
  const { account, ready } = useSession()
  const { isDark, toggleTheme } = useTheme()
  const signedIn = ready && Boolean(account)

  const progressRef = useRef(reduced || !desktop ? 0.25 : 0)
  const explodeRef = useRef(reduced ? 1 : 0)
  const stampRef = useRef(reduced ? 1 : 0)

  const [chapter, setChapter] = useState<ChapterId>(reduced ? 'approve' : 'discover')
  const [held, setHeld] = useState(reduced)
  const [sceneReady, setSceneReady] = useState(false)

  const onProgress = useCallback((progress: number) => {
    progressRef.current = progress
  }, [])

  const onExplode = useCallback((explode: number) => {
    explodeRef.current = explode
  }, [])

  const onChapter = useCallback((next: ChapterId) => {
    setChapter((current) => (current === next ? current : next))
  }, [])

  useLandingMotion(root, { reduced, desktop, onChapter, onProgress, onExplode })

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setSceneReady(true))
    return () => window.cancelAnimationFrame(frame)
  }, [])

  useEffect(() => {
    if (reduced) {
      progressRef.current = 1
      explodeRef.current = 1
    } else if (!desktop) {
      progressRef.current = 0.25
      explodeRef.current = 0.4
    }
  }, [desktop, reduced])

  const salaryResolved = reduced || (desktop && chapter === 'approve')
  const showFinal = reduced

  const fillFields = useMemo(() => {
    if (!desktop) return FILL_FIELDS
    return FILL_FIELDS.map((field) => {
      if (field.source !== 'missing' || !salaryResolved) return field
      return { ...field, value: 'Saved answer', source: 'answer_bank' as const }
    })
  }, [desktop, salaryResolved])

  const missingBlocksHold = fillFields.some((field) => field.source === 'missing')
  const holdUnlocked = !reduced && !missingBlocksHold && (!desktop || chapter === 'approve')

  const onHoldComplete = useCallback(() => {
    setHeld(true)
    if (reduced) {
      stampRef.current = 1
      return
    }
    const proxy = { value: 0.05 }
    stampRef.current = 0.05
    gsap.to(proxy, {
      value: 1,
      duration: 0.65,
      ease: 'power2.out',
      onUpdate: () => {
        stampRef.current = proxy.value
      },
    })
  }, [reduced])

  const primaryTo = signedIn ? WORKBENCH_PATH : '/signup'
  const primaryLabel = signedIn ? 'Open workbench' : 'Create account'

  return (
    <div
      className={`lp ${reduced ? 'is-reduced' : ''} ${desktop ? 'is-desk' : 'is-static'}`}
      id="top"
      ref={root}
      data-chapter={chapter}
    >
      <FollowCursor enabled={desktop && !reduced} />
      <div className="lp-grain" aria-hidden="true" />

      <a className="lp-skip" href="#desk">
        Skip to the engine
      </a>

      <header className="lp-bar">
        <a className="lp-mark" href="#top">
          <span className="lp-mark-stamp" aria-hidden="true">
            Z
          </span>
          <span>Zapply</span>
          <span className="lp-mark-ver">v2</span>
        </a>
        <nav className="lp-nav" aria-label="Landing">
          <a href="#thesis">Thesis</a>
          <a href="#constellation">Anatomy</a>
          <a href="#loop">Engine</a>
          <a href="#keys">Sovereignty</a>
        </nav>
        <div className="lp-bar-actions">
          <button
            type="button"
            className="lp-icon"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {isDark ? <Sun size={16} strokeWidth={1.5} /> : <Moon size={16} strokeWidth={1.5} />}
          </button>
          {signedIn ? (
            <Link className="lp-btn lp-btn-primary" to={WORKBENCH_PATH}>
              Open workbench
            </Link>
          ) : (
            <>
              <Link className="lp-text-link" to="/login">
                Sign in
              </Link>
              <Link className="lp-btn lp-btn-primary" to="/signup">
                Create account
              </Link>
            </>
          )}
        </div>
      </header>

      {/* Live 3D Spatial WebGL Stage */}
      <div className="lp-stage" aria-hidden="true">
        {sceneReady ? (
          <SceneGuard>
            <Suspense fallback={<div className="lp-gl-fallback" />}>
              <AgentCoreScene
                reduced={reduced}
                still={!desktop || reduced}
                dark={isDark}
                progressRef={progressRef}
                stampRef={stampRef}
                explodeRef={explodeRef}
              />
            </Suspense>
          </SceneGuard>
        ) : (
          <div className="lp-gl-fallback" />
        )}
      </div>

      <main>
        {/* 1. MONUMENTAL 3D-LAYERED HERO */}
        <section className="lp-hero" id="hero" aria-labelledby="lp-title">
          <div className="lp-leak" data-parallax="10" aria-hidden="true" />
          <div className="lp-hero-inner">
            <div className="lp-hero-top">
              <p className="lp-kicker">Self-hosted agentic workbench</p>
              <div className="lp-telemetry-row">
                {TELEMETRY_PILLS.map((pill) => (
                  <div className="lp-telemetry-pill" key={pill.label}>
                    <span className="lp-telemetry-key">{pill.label}</span>
                    <span className="lp-telemetry-val">{pill.value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lp-hero-copy">
              <h1 id="lp-title" className="lp-display" data-split={reduced ? undefined : true}>
                The agent works.
                <span>You see every decision.</span>
              </h1>
              <div className="lp-hero-foot">
                <p className="lp-lead">
                  Zapply crawls public ATS boards, scores semantic fit, drafts honest resume diffs, and maps form fields
                  with full provenance. Nothing submits until you hold.
                </p>
                <div className="lp-hero-actions">
                  <Link className="lp-btn lp-btn-primary" to={primaryTo}>
                    {primaryLabel}
                    <ArrowUpRight size={15} strokeWidth={1.75} />
                  </Link>
                  <a className="lp-btn lp-btn-ghost" href="#desk">
                    Explore the 5-stage core
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. EXPANDING ABSTRACT VIDEO PORTAL (ZettaJoule-style Definition Moment) */}
        <section className="lp-thesis" id="thesis" aria-labelledby="lp-thesis-title">
          <div className="lp-thesis-header">
            <p className="lp-kicker">00 / The Thesis</p>
            <h2 id="lp-thesis-title" className="lp-editorial-title" data-split={reduced ? undefined : true}>
              Autonomous, never blind.
            </h2>
          </div>

          <div className="lp-portal-frame">
            {reduced ? (
              <img className="lp-portal-video" src={ABSTRACT_STILL_SRC} alt="" />
            ) : (
              <video
                className="lp-portal-video"
                src={ABSTRACT_VIDEO_SRC}
                poster={ABSTRACT_POSTER_SRC}
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
              />
            )}
            <div className="lp-portal-scrim" aria-hidden="true" />
            <div className="lp-portal-overlay">
              <p className="lp-portal-quote">
                Every stage is a visible state change on the role—never a chat bubble, never a black box.
              </p>
              <div className="lp-portal-meta">
                <span>STAGE_TRACK: SCORED → TAILORED → REVIEWED → FILLED → SUBMITTED</span>
              </div>
            </div>
          </div>
        </section>

        {/* 3. ASYMMETRIC / RANDOM-PLACEMENT CONSTELLATION */}
        <section className="lp-constellation" id="constellation" aria-labelledby="lp-constellation-title">
          <div className="lp-constellation-head">
            <p className="lp-kicker">01 / Anatomy of a role</p>
            <h2 id="lp-constellation-title" className="lp-editorial-title" data-split={reduced ? undefined : true}>
              Five signals, arranged in depth.
            </h2>
            <p className="lp-constellation-sub">
              Before a single field is touched, the workbench surfaces the board source, the semantic match evidence,
              model routing, and field-level provenance.
            </p>
          </div>

          <div className="lp-scatter-stage">
            {/* Scattered Card 1: ATS Radar */}
            <article className="lp-float-card lp-float-radar" data-parallax-y="48">
              <header className="lp-float-head">
                <span className="lp-float-tag">PUBLIC ATS RADAR</span>
                <span className="lp-dot-live" aria-hidden="true" />
              </header>
              <ul className="lp-radar-list">
                {ATS_RADAR.map((item) => (
                  <li key={item.board}>
                    <strong>{item.board}</strong>
                    <span>{item.status}</span>
                    <code>{item.latency}</code>
                  </li>
                ))}
              </ul>
            </article>

            {/* Scattered Card 2: Match Score Prism */}
            <article className="lp-float-card lp-float-score" data-parallax-y="-36">
              <header className="lp-float-head">
                <span className="lp-float-tag">MATCH PRISM</span>
                <code>≥ 75 FOREST</code>
              </header>
              <div className="lp-mini-score">
                <span className="lp-mini-num">82</span>
                <div>
                  <strong>{ROLE.title}</strong>
                  <p>{ROLE.company} · Strong on systems & deploy pipelines</p>
                </div>
              </div>
            </article>

            {/* Scattered Card 3: LLM Routing */}
            <article className="lp-float-card lp-float-route" data-parallax-y="64">
              <header className="lp-float-head">
                <span className="lp-float-tag">MODEL ROUTING</span>
                <Sparkles size={14} strokeWidth={1.6} />
              </header>
              <p className="lp-route-chain">
                <span>Groq</span>
                <i>→</i>
                <span>Gemini</span>
                <i>→</i>
                <span>Heuristic</span>
              </p>
              <p className="lp-float-note">
                Prefers your Groq key for fast scoring; falls back cleanly to Gemini or deterministic heuristics.
              </p>
            </article>

            {/* Scattered Card 4: Provenance Legend */}
            <article className="lp-float-card lp-float-prov" data-parallax-y="-52">
              <header className="lp-float-head">
                <span className="lp-float-tag">PROVENANCE CHIPS</span>
                <ShieldCheck size={14} strokeWidth={1.6} />
              </header>
              <div className="lp-prov-grid">
                <div>
                  <span>◦</span> profile
                </div>
                <div>
                  <span>▪</span> answer bank
                </div>
                <div>
                  <span>✦</span> AI draft
                </div>
                <div>
                  <span>○</span> missing
                </div>
              </div>
            </article>

            {/* Scattered Card 5: Playwright Trace */}
            <article className="lp-float-card lp-float-dom" data-parallax-y="28">
              <header className="lp-float-head">
                <span className="lp-float-tag">PLAYWRIGHT FILL PROBE</span>
                <Terminal size={14} strokeWidth={1.6} />
              </header>
              <pre className="lp-code-snippet">
                <code>{`apply.fill({ mode: "no_submit", gate: "7K2M" })\n→ 5/6 fields mapped · 1 missing blocks hold`}</code>
              </pre>
            </article>
          </div>
        </section>

        {/* 4. PINNED 5-STAGE EXPLODED ENGINE */}
        <section className="lp-story" id="loop" aria-labelledby="lp-loop-title">
          <div className="lp-pin" id="desk">
            <div className="lp-pin-copy">
              <p className="lp-kicker">02 / Inside the engine</p>
              <h2 id="lp-loop-title">One role, from the board to the hold.</h2>

              <ol className="lp-loop">
                {LOOP.map((step, index) => (
                  <li key={step.name} data-active={chapter === step.name.toLowerCase()}>
                    <span className="lp-loop-index">{String(index + 1).padStart(2, '0')}</span>
                    <div>
                      <h3>{step.name}</h3>
                      <p>{step.line}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <article className="lp-chapter lp-chapter-discover" data-step="discover">
                <p className="lp-trace">01 Discover</p>
                <h3>The card leaves the queue.</h3>
                <p>A public board posts {ROLE.title}. The card travels to the desk.</p>
                <div className="lp-queue" aria-hidden="true">
                  <div className="lp-queue-card" />
                  <div className="lp-queue-card" />
                  <div className="lp-fly-card">
                    <span>{ROLE.company}</span>
                    <strong>{ROLE.title}</strong>
                    <em>{ROLE.board}</em>
                  </div>
                </div>
              </article>

              <article className="lp-chapter lp-chapter-score" data-step="score">
                <p className="lp-trace">02 Score</p>
                <h3>The match is {ROLE_SCORE}.</h3>
                <div className="lp-score-block">
                  <svg className="lp-score-ring" viewBox="0 0 100 100" aria-hidden="true">
                    <circle className="lp-score-track" cx="50" cy="50" r={SCORE_RADIUS} />
                    <circle
                      className="lp-score-fill"
                      cx="50"
                      cy="50"
                      r={SCORE_RADIUS}
                      data-circumference={SCORE_CIRCUMFERENCE}
                      strokeDasharray={SCORE_CIRCUMFERENCE}
                      strokeDashoffset={
                        showFinal || !desktop ? SCORE_CIRCUMFERENCE * (1 - ROLE_SCORE / 100) : SCORE_CIRCUMFERENCE
                      }
                    />
                  </svg>
                  <p className="lp-score-readout">
                    <span className="lp-score-value">{showFinal || !desktop ? ROLE_SCORE : 0}</span>
                    <span>match</span>
                  </p>
                </div>
                <ul className="lp-score-reasons">
                  {SCORE_REASONS.map((reason) => (
                    <li className="lp-score-reason" key={reason}>
                      {reason}
                    </li>
                  ))}
                </ul>
              </article>

              <article className="lp-chapter lp-chapter-tailor" data-step="tailor">
                <p className="lp-trace">03 Tailor</p>
                <h3>The diff stays visible before PDF export.</h3>
                <div className="lp-diff-sheet">
                  <p className="lp-diff-kicker">Tailored resume · honest mode</p>
                  {DIFF_LINES.map((line) => (
                    <p className={`lp-diff-line ${line.kind === 'del' ? 'is-del' : 'is-add'}`} key={line.text}>
                      <span>{line.kind === 'del' ? '−' : '+'}</span>
                      <span className="lp-diff-text">
                        {line.text}
                        {line.kind === 'del' ? <i className="lp-diff-strike" /> : null}
                      </span>
                    </p>
                  ))}
                </div>
              </article>

              <article className="lp-chapter lp-chapter-fill" data-step="fill">
                <p className="lp-trace">04 Fill</p>
                <h3>Each field keeps its source.</h3>
                <ul className="lp-fill">
                  {fillFields.map((field) => (
                    <li
                      className={`lp-fill-row ${field.source === 'missing' ? 'is-missing' : 'is-lit'}`}
                      key={field.label}
                    >
                      <span className="lp-fill-label">{field.label}</span>
                      <span className="lp-fill-value">{field.value}</span>
                      <span className="lp-fill-source">
                        <span aria-hidden="true">{SOURCE_MARK[field.source]}</span> {SOURCE_LABEL[field.source]}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="lp-block-note" role="status">
                  {salaryResolved && desktop
                    ? 'Salary expectation now has a saved answer.'
                    : 'Salary expectation is missing. The hold stays locked.'}
                </p>
              </article>

              <article className="lp-chapter lp-chapter-approve lp-gate-panel" id="gate" data-step="approve">
                <p className="lp-trace">05 Approve</p>
                <h3 id="lp-gate-title">Provenance first. Then the hold.</h3>
                <p className="lp-lead">
                  The approval code is one-shot. The button has to be held for 600 milliseconds. A missing answer blocks
                  that hold.
                </p>
                <p className="lp-gate-code">
                  Approval code <code>{salaryResolved ? APPROVAL_CODE : 'pending'}</code>
                </p>
                <HoldButton unlocked={holdUnlocked} held={held} reduced={reduced} onComplete={onHoldComplete} />
                <p className="lp-gate-note" role="status">
                  {held
                    ? 'Preview only. The real submit needs your code, on your desk.'
                    : holdUnlocked
                      ? 'Hold 600ms to release it.'
                      : 'Submit stays locked until every field has a source.'}
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* 5. ARCHITECTURE & SOVEREIGNTY BENTO */}
        <section className="lp-keys" id="keys" aria-labelledby="lp-keys-title">
          <div className="lp-keys-head">
            <p className="lp-kicker">03 / Architecture & Sovereignty</p>
            <h2 id="lp-keys-title" className="lp-editorial-title" data-split={reduced ? undefined : true}>
              Self-hosted. The desk stays yours.
            </h2>
            <p className="lp-keys-sub">
              Inspired by local-first engineering. Jobs and public boards are shared; profiles, matches, tailors,
              applies, traces, and LLM keys are strictly per account.
            </p>
          </div>

          <div className="lp-bento-grid">
            {ARCHITECTURE_PILLARS.map((pillar) => (
              <article className="lp-bento-card" key={pillar.code}>
                <span className="lp-bento-code">{pillar.code}</span>
                <h3>{pillar.title}</h3>
                <p>{pillar.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* 6. MONUMENTAL CLOSE */}
        <section className="lp-close" id="close" aria-labelledby="lp-close-title">
          <p className="lp-kicker">Ready on localhost</p>
          <h2 id="lp-close-title" className="lp-display-close" data-split={reduced ? undefined : true}>
            Open the desk when you want the work visible.
          </h2>
          <div className="lp-close-actions">
            <Link className="lp-btn lp-btn-primary" to={primaryTo}>
              {primaryLabel}
              <ArrowUpRight size={15} strokeWidth={1.75} />
            </Link>
            <a className="lp-btn lp-btn-ghost" href="#top">
              Back to top
            </a>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-foot-brand">
          <span className="lp-mark-stamp" aria-hidden="true">
            Z
          </span>
          <span>Zapply</span>
        </div>
        <span>Open-source agentic job apply · BYO Groq + Gemini keys · 600ms approval gate</span>
      </footer>
    </div>
  )
}
