import { useCallback, useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { Check } from 'lucide-react'
import { STAGES } from '../ui/helpers'

const HOLD_MS = 600
const BEAT_MS = 1500
const DWELL_MS = 2800
const LAST_BEAT = 5

const FILL_ROWS = [
  { label: 'Full name', value: 'From the profile', source: 'profile' as const },
  { label: 'Work authorization', value: 'Saved answer', source: 'answer_bank' as const },
  { label: 'Why this role', value: 'Draft, waiting for review', source: 'ai_draft' as const },
]

const SOURCE_MARK = {
  profile: '◦',
  answer_bank: '▪',
  ai_draft: '✦',
} as const

const SOURCE_LABEL = {
  profile: 'profile',
  answer_bank: 'answer bank',
  ai_draft: 'AI draft',
} as const

function stageState(index: number, beat: number): 'done' | 'active' | 'pending' {
  if (beat >= 5 && index === 4) return 'active'
  if (beat > index) return 'done'
  if (beat === index + 1) return 'active'
  return 'pending'
}

export function DeskPreview() {
  const reduced = useReducedMotion()
  const [beatState, setBeat] = useState(0)
  const beat = reduced ? LAST_BEAT : beatState
  const [progress, setProgress] = useState(0)
  const [holding, setHolding] = useState(false)
  const [held, setHeld] = useState(false)
  const [paused, setPaused] = useState(false)
  const startRef = useRef<number | null>(null)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    if (reduced || paused || holding) return
    const wait = beat >= LAST_BEAT ? DWELL_MS : BEAT_MS
    const timer = window.setTimeout(() => {
      setBeat((current) => (current >= LAST_BEAT ? 0 : current + 1))
      setHeld(false)
    }, wait)
    return () => window.clearTimeout(timer)
  }, [beat, holding, paused, reduced])

  const stopHold = useCallback(() => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    startRef.current = null
    setHolding(false)
    setProgress(0)
  }, [])

  useEffect(() => stopHold, [stopHold])

  const startHold = useCallback(() => {
    if (beat < LAST_BEAT || held) return
    setHolding(true)
    startRef.current = performance.now()
    const tick = (now: number) => {
      if (startRef.current == null) return
      const ratio = Math.min(1, (now - startRef.current) / HOLD_MS)
      setProgress(ratio)
      if (ratio >= 1) {
        stopHold()
        setHeld(true)
        return
      }
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }, [beat, held, stopHold])

  const drawn = Math.min(1, beat / LAST_BEAT)

  return (
    <figure
      className="lp-desk"
      data-beat={beat}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <figcaption className="lp-desk-cap">
        <span>Preview</span>
        <span>One role, held before submit</span>
      </figcaption>

      <div className="lp-desk-board">
        <div className="lp-stages-wrap">
          <div className="lp-thread" aria-hidden="true">
            <div className="lp-thread-ink" style={{ transform: `scaleX(${drawn})` }} />
          </div>

          <ol className="lp-stages" aria-label="Application stages">
            {STAGES.map((name, index) => {
              const state = stageState(index, beat)
              return (
                <li key={name} className={`lp-stage ${state}`}>
                  <span className="lp-stage-dot" aria-hidden="true">
                    {state === 'done' ? <Check size={10} strokeWidth={2} /> : null}
                  </span>
                  <span>{name}</span>
                </li>
              )
            })}
          </ol>
        </div>

        <div className="lp-desk-grid">
          <article className="lp-role">
            <p className="lp-role-kicker">Northline · sample role</p>
            <h2>Platform engineer</h2>
            <p className="lp-role-meta">
              {beat >= 1 ? (
                <>
                  Match <span className="lp-score">82</span>
                </>
              ) : (
                'Waiting to be scored'
              )}
            </p>
            {beat >= 2 ? (
              <div className="lp-sheet is-in">
                <p className="lp-sheet-kicker">Tailored page</p>
                <p>Built the deploy path the on-call rotation actually uses.</p>
                <p>Cut failed releases by reviewing the diff before merge.</p>
                {beat >= 3 ? <p className="lp-reviewed">Reviewed. Honesty check passed.</p> : null}
              </div>
            ) : null}
          </article>

          <div className="lp-side">
            <ul className={`lp-fill ${beat >= 4 ? 'is-in' : ''}`} hidden={beat < 4}>
              {FILL_ROWS.map((row) => (
                <li key={row.label}>
                  <span className="lp-fill-label">{row.label}</span>
                  <span className="lp-fill-value">{row.value}</span>
                  <span className="lp-fill-source">
                    <span aria-hidden="true">{SOURCE_MARK[row.source]}</span> {SOURCE_LABEL[row.source]}
                  </span>
                </li>
              ))}
            </ul>

            <div className={`lp-gate ${beat >= 5 ? 'is-ready' : ''}`}>
              <p className="lp-gate-code">
                Approval code <code>{beat >= 5 ? '7K2M' : 'pending'}</code>
              </p>
              <button
                type="button"
                className={`lp-stamp ${holding ? 'is-holding' : ''} ${held ? 'is-held' : ''}`}
                disabled={beat < LAST_BEAT}
                aria-label={
                  beat < LAST_BEAT
                    ? 'Hold locked until the form is filled'
                    : held
                      ? 'Preview hold complete. A real submit stays on your desk.'
                      : 'Hold for 600 milliseconds to try the approval hold'
                }
                onPointerDown={startHold}
                onPointerUp={stopHold}
                onPointerLeave={stopHold}
                onPointerCancel={stopHold}
                onKeyDown={(event) => {
                  if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
                    event.preventDefault()
                    startHold()
                  }
                }}
                onKeyUp={(event) => {
                  if (event.key === ' ' || event.key === 'Enter') {
                    event.preventDefault()
                    stopHold()
                  }
                }}
              >
                <span className="lp-stamp-fill" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
                <span className="lp-stamp-ring" aria-hidden="true">
                  Approve
                </span>
              </button>
              <p className="lp-gate-note" role="status">
                {held
                  ? 'Preview only. The real submit needs your code, on your desk.'
                  : beat >= 5
                    ? 'The hold waits. Hold 600ms.'
                    : 'Submit stays locked until the page is filled.'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </figure>
  )
}
