import { useRef } from 'react'
import { Link } from 'react-router'
import { Moon, Sun } from 'lucide-react'
import { useReducedMotion } from 'framer-motion'
import { useSession } from '../auth/session'
import { useDocumentScroll } from '../ui/documentScroll'
import { useTheme } from '../ui/theme'
import { DeskPreview } from './DeskPreview'
import { HoldFilm } from './HoldFilm'
import { WORKBENCH_PATH } from './paths'
import { useLandingMotion } from './useLandingMotion'
import './landing.css'

const LOOP = [
  { name: 'Discover', line: 'Crawl public ATS boards. No LinkedIn login.' },
  { name: 'Score', line: 'Match the role against your profile, with the reasons kept.' },
  { name: 'Tailor', line: 'Rewrite the page, then show the diff before you approve it.' },
  { name: 'Fill', line: 'Playwright fills the form. Every field keeps its source.' },
  { name: 'Approve', line: 'Submit waits for the approval code and a 600ms hold.' },
] as const

const MARQUEE = ['Discover', 'Score', 'Tailor', 'Fill', 'Hold', 'Review'] as const

export function LandingPage() {
  useDocumentScroll()
  const root = useRef<HTMLDivElement>(null)
  const reduced = Boolean(useReducedMotion())
  const { account, ready } = useSession()
  const { isDark, toggleTheme } = useTheme()
  const signedIn = ready && Boolean(account)
  useLandingMotion(root, reduced)

  return (
    <div className="lp" id="top" ref={root}>
      <HoldFilm reduced={reduced} />
      <div className="lp-rail" aria-hidden="true">
        <div className="lp-rail-ink" />
      </div>

      <a className="lp-skip" href="#desk">
        Skip to the desk
      </a>

      <header className="lp-bar">
        <a className="lp-mark" href="#top">
          <span className="lp-mark-stamp" aria-hidden="true">
            Z
          </span>
          Zapply
        </a>
        <nav className="lp-nav" aria-label="Landing">
          <a href="#loop">The loop</a>
          <a href="#gate">The hold</a>
          <a href="#keys">Your keys</a>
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

      <main>
        <section className="lp-hero" id="hero" aria-labelledby="lp-title">
          <p className="lp-ghost" data-parallax="18" aria-hidden="true">
            Desk
          </p>
          <div className="lp-hero-copy">
            <p className="lp-kicker">Application desk</p>
            <h1 id="lp-title" data-split>
              The agent works.
              <span>You see every decision.</span>
            </h1>
            <p className="lp-lead">
              Zapply scores a role, tailors the page, and fills the form. Nothing is submitted until you hold.
            </p>
            <div className="lp-hero-actions">
              {signedIn ? (
                <Link className="lp-btn lp-btn-primary" to={WORKBENCH_PATH}>
                  Open workbench
                </Link>
              ) : (
                <Link className="lp-btn lp-btn-primary" to="/signup">
                  Create account
                </Link>
              )}
              <a className="lp-btn lp-btn-ghost" href="#desk">
                Watch one role
              </a>
            </div>
          </div>
          <p className="lp-scroll-cue">Scroll the loop</p>
        </section>

        <div className="lp-marquee" aria-hidden="true">
          <div className="lp-marquee-track">
            {[...MARQUEE, ...MARQUEE].map((word, index) => (
              <span key={`${word}-${index}`}>{word}</span>
            ))}
          </div>
        </div>

        <section className="lp-photo-band" aria-label="Hands working on a laptop">
          <img src="/landing/typing.jpg" alt="Hands typing on a laptop beside a notebook" data-parallax="16" />
          <p className="lp-overlay-word" data-drift="12" aria-hidden="true">
            See it
          </p>
        </section>

        <section className="lp-loop-pin" id="loop" aria-labelledby="lp-loop-title">
          <div className="lp-loop-stage">
            <p className="lp-kicker">The loop</p>
            <h2 id="lp-loop-title" data-split-scroll>
              One thread, from the board to the hold.
            </h2>
            <div className="lp-loop-thread" aria-hidden="true">
              <div className="lp-loop-thread-ink" />
            </div>
            <ol className="lp-loop">
              {LOOP.map((step, index) => (
                <li key={step.name}>
                  <span className="lp-loop-index">{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <h3>{step.name}</h3>
                    <p>{step.line}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="lp-desk-chapter" id="desk" aria-label="Role preview">
          <figure className="lp-float-photo">
            <img src="/landing/laptop.jpg" alt="A laptop showing a development workspace on a wooden desk" data-parallax="6" />
          </figure>
          <DeskPreview />
        </section>

        <section className="lp-photo-band lp-photo-band-tall" aria-label="Code on a monitor">
          <img src="/landing/code.jpg" alt="Lines of code on a dark monitor" data-parallax="18" />
          <p className="lp-overlay-word lp-overlay-word-serif" data-drift="6" aria-hidden="true">
            Hold
          </p>
        </section>

        <section className="lp-chapter lp-gate-chapter" id="gate" aria-labelledby="lp-gate-title">
          <div>
            <p className="lp-kicker">The hold</p>
            <h2 id="lp-gate-title" data-anime-split>
              Provenance first. Then the hold.
            </h2>
            <p className="lp-lead">
              Before submit, each filled field shows where it came from: profile, answer bank, or AI draft. A missing
              answer blocks the hold. The approval code is one-shot, and the button has to be held for 600 milliseconds.
            </p>
          </div>
          <div className="lp-gate-side">
            <figure className="lp-stamp-photo">
              <img src="/landing/review.jpg" alt="A developer reviewing code on a tablet" data-parallax="6" />
            </figure>
            <ul className="lp-sources">
              <li>
                <span aria-hidden="true">◦</span>
                <strong>Profile</strong>
                <p>Name, links, and facts you already saved.</p>
              </li>
              <li>
                <span aria-hidden="true">▪</span>
                <strong>Answer bank</strong>
                <p>A reply you wrote once, reused on the next form.</p>
              </li>
              <li>
                <span aria-hidden="true">✦</span>
                <strong>AI draft</strong>
                <p>A suggestion that stays marked until you accept it.</p>
              </li>
            </ul>
          </div>
        </section>

        <section className="lp-keys-band" id="keys" aria-labelledby="lp-keys-title">
          <figure className="lp-keys-photo">
            <img src="/landing/workstation.jpg" alt="A developer working on a laptop in a dark room" data-parallax="6" />
          </figure>
          <div className="lp-keys-copy">
            <p className="lp-kicker">Your keys</p>
            <h2 id="lp-keys-title" data-anime-split>
              Self-hosted. The desk stays yours.
            </h2>
            <div className="lp-keys">
              <p>
                Run Zapply on your own machine. Each account keeps its profile, applications, and approval codes. Groq and
                Gemini keys belong to that account. If no key is set, scoring falls back to a heuristic instead of
                inventing a match.
              </p>
              <p>
                Tailoring can stay honest: the diff is visible, and the PDF is yours to download. The agent narrates
                through stage changes, not a chat window.
              </p>
            </div>
          </div>
        </section>

        <section className="lp-close" id="close" aria-labelledby="lp-close-title">
          <img src="/landing/keys-dark.jpg" alt="" data-parallax="10" />
          <div className="lp-close-copy">
            <p className="lp-ghost lp-ghost-close" data-parallax="14" aria-hidden="true">
              Hold
            </p>
            <h2 id="lp-close-title" data-split>
              Open the desk when you want the work visible.
            </h2>
            {signedIn ? (
              <Link className="lp-btn lp-btn-primary" to={WORKBENCH_PATH}>
                Open workbench
              </Link>
            ) : (
              <Link className="lp-btn lp-btn-primary" to="/signup">
                Create account
              </Link>
            )}
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <span>Zapply</span>
        <span>Self-hosted job applications, with the submit held for you.</span>
        <span className="lp-credits">
          Photographs from Pexels by Solé Gomez, Daniil Komov, Nemuel Sereti, Jakub Zerdzicki, Alicia Christin Gerald, and Pavel Danilyuk.
        </span>
      </footer>
    </div>
  )
}
