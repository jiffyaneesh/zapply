import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe,
  MapPin,
  Send,
  Sparkles,
  X,
} from 'lucide-react'
import type { ApplySession, Job, Tailor, TraceEntry } from '../api'
import TraceTimeline from './TraceTimeline'

const AVATAR_TONES = [
  { bg: 'hsl(220 45% 18%)', fg: '#f8fafc' },
  { bg: 'hsl(215 72% 44%)', fg: '#ffffff' },
  { bg: 'hsl(172 58% 30%)', fg: '#ffffff' },
  { bg: 'hsl(245 48% 42%)', fg: '#ffffff' },
  { bg: 'hsl(28 65% 38%)', fg: '#ffffff' },
  { bg: 'hsl(198 62% 34%)', fg: '#ffffff' },
] as const

function hashStr(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

function isGapReason(reason: string): boolean {
  const lower = reason.toLowerCase()
  return (
    lower.includes('mismatch') ||
    lower.includes('not in') ||
    lower.includes('missing') ||
    lower.includes('exclude') ||
    lower.includes('below')
  )
}

function scoreTone(score: number | null): 'strong' | 'possible' | 'low' | 'none' {
  if (score == null) return 'none'
  if (score >= 75) return 'strong'
  if (score >= 55) return 'possible'
  return 'low'
}

export function CompanyAvatar({ company, size = 32 }: { company: string; size?: number }) {
  const letters = (company || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('')
  const tone = AVATAR_TONES[hashStr(company || 'x') % AVATAR_TONES.length]
  return (
    <span
      className="company-avatar"
      style={{
        width: size,
        height: size,
        background: tone.bg,
        color: tone.fg,
        fontSize: Math.max(10, Math.round(size * 0.36)),
      }}
      aria-hidden="true"
    >
      {letters || '?'}
    </span>
  )
}

type InspectorProps = {
  job: Job | null
  tailor?: Tailor
  applySession?: ApplySession
  traces?: TraceEntry[]
  working: boolean
  busy: string
  canPrep: boolean
  tailorMode: 'off' | 'honest' | 'aggressive'
  onTailor: (job: Job) => void
  onPrep: (job: Job) => void
  onPass: (job: Job) => void
  onOpenReview: (t: Tailor) => void
  onOpenApply: (a: ApplySession) => void
  onCloseMobile?: () => void
}

export function JobInspector({
  job,
  tailor,
  applySession,
  traces = [],
  working,
  busy,
  canPrep,
  tailorMode,
  onTailor,
  onPrep,
  onPass,
  onOpenReview,
  onOpenApply,
  onCloseMobile,
}: InspectorProps) {
  if (!job) {
    return (
      <div className="inspector-empty">
        <Building2 size={24} />
        <strong>Select a role from the queue</strong>
        <span>Use J / K or click any item to inspect fit signals and run the agent.</span>
      </div>
    )
  }

  const tone = scoreTone(job.score)
  const pct = job.score ?? 0
  const signals = job.reasons || []
  const positives = signals.filter((r) => !isGapReason(r))
  const gaps = signals.filter((r) => isGapReason(r))

  const stepIndex =
    applySession?.status === 'submitted'
      ? 4
      : applySession
        ? 3
        : tailor
          ? 2
          : job.score != null
            ? 1
            : 0

  const steps = ['Indexed', 'Scored', 'Tailored', 'Filled', 'Submitted']

  return (
    <div className="inspector">
      <div className="inspector-head">
        <div className="inspector-company-row">
          <CompanyAvatar company={job.company} size={40} />
          <div className="inspector-company-copy">
            <div className="inspector-company-name">
              <strong>{job.company}</strong>
              <span className="tag tag-teal">{job.ats}</span>
              {job.remote && <span className="tag tag-purple">Remote</span>}
            </div>
            <div className="inspector-loc">
              <MapPin size={13} />
              <span>{job.location || 'Location flexible'}</span>
            </div>
          </div>
          {onCloseMobile && (
            <button className="icon-btn mobile-only" onClick={onCloseMobile} aria-label="Close inspector">
              <X size={16} />
            </button>
          )}
        </div>

        <h2 className="inspector-title">{job.title}</h2>

        <div className="triage-bar">
          <button
            className="btn primary"
            disabled={!!busy || !canPrep}
            title={!canPrep ? 'Complete Profile contact fields to enable auto-fill' : 'Tailor & auto-fill form (E)'}
            onClick={() => onPrep(job)}
          >
            <Send size={14} />
            {working && busy === 'prepping' ? 'Prepping…' : 'Prep & fill'}
            <kbd className="kbd on-primary">E</kbd>
          </button>

          <button
            className="btn"
            disabled={!!busy}
            title={`Tailor resume in ${tailorMode} mode (T)`}
            onClick={() => onTailor(job)}
          >
            <Sparkles size={14} />
            {working && busy === 'tailoring' ? 'Tailoring…' : 'Tailor'}
            <kbd className="kbd">T</kbd>
          </button>

          <button className="btn ghost" disabled={!!busy} onClick={() => onPass(job)} title="Skip role (X)">
            Pass
            <kbd className="kbd">X</kbd>
          </button>

          <a
            className="btn ghost"
            href={job.url}
            target="_blank"
            rel="noreferrer"
            style={{ marginLeft: 'auto' }}
          >
            Employer page
            <ExternalLink size={13} />
          </a>
        </div>

        {working && <div className="working-track" />}
      </div>

      <div className="inspector-body">
        <section className="inspector-block">
          <div className="block-head">
            <span className="block-label">Pipeline stage</span>
            <span className="block-meta">{steps[stepIndex]}</span>
          </div>
          <ol className="stepper" aria-label="Application stages">
            {steps.map((label, idx) => (
              <li
                key={label}
                className={`step ${idx < stepIndex ? 'done' : idx === stepIndex ? 'current' : ''}`}
              >
                <span className="step-dot" />
                <span>{label}</span>
              </li>
            ))}
          </ol>

          {(applySession || tailor) && (
            <div className="linked-actions">
              {tailor && (
                <button className="btn sm" onClick={() => onOpenReview(tailor)}>
                  <FileText size={13} />
                  Open tailored resume ({tailor.status})
                </button>
              )}
              {applySession && (
                <button className="btn sm primary" onClick={() => onOpenApply(applySession)}>
                  <Send size={13} />
                  Open fill session ({applySession.status})
                </button>
              )}
            </div>
          )}
        </section>

        <section className="inspector-block">
          <div className="block-head">
            <span className="block-label">Match evaluation</span>
            <span className={`score-pill ${tone}`}>
              {job.score == null ? 'Not scored' : `${pct}% · ${job.verdict || 'scored'}`}
            </span>
          </div>

          <div className="fit-bar-track" aria-hidden="true">
            <div className={`fit-bar-fill ${tone}`} style={{ width: `${pct}%` }} />
          </div>

          {signals.length === 0 ? (
            <p className="field-help" style={{ margin: '0.6rem 0 0' }}>
              Run <strong>Score matches</strong> to evaluate skills, title alignment, and location fit.
            </p>
          ) : (
            <div className="signal-groups">
              {positives.length > 0 && (
                <div className="signal-col">
                  <span className="signal-col-title ok">
                    <CheckCircle2 size={13} />
                    Aligned signals
                  </span>
                  <div className="signal-chips">
                    {positives.map((r) => (
                      <span key={r} className="signal-chip ok">
                        {r}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {gaps.length > 0 && (
                <div className="signal-col">
                  <span className="signal-col-title warn">
                    <AlertTriangle size={13} />
                    Potential gaps
                  </span>
                  <div className="signal-chips">
                    {gaps.map((r) => (
                      <span key={r} className="signal-chip warn">
                        {r}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="inspector-block">
          <div className="block-head">
            <span className="block-label">Role metadata</span>
          </div>
          <dl className="meta-kv">
            <div>
              <dt>Board</dt>
              <dd style={{ textTransform: 'capitalize' }}>{job.ats}</dd>
            </div>
            <div>
              <dt>Work mode</dt>
              <dd>{job.remote ? 'Remote-eligible' : 'On-site / Hybrid'}</dd>
            </div>
            <div>
              <dt>Tailor mode</dt>
              <dd style={{ textTransform: 'capitalize' }}>{tailorMode}</dd>
            </div>
            <div>
              <dt>Source URL</dt>
              <dd>
                <a href={job.url} target="_blank" rel="noreferrer" className="inline-link">
                  <Globe size={12} />
                  {(() => {
                    try {
                      return new URL(job.url).hostname
                    } catch {
                      return job.ats
                    }
                  })()}
                </a>
              </dd>
            </div>
          </dl>
        </section>

        <section className="inspector-block">
          <div className="block-head">
            <span className="block-label">AI Decision Trail</span>
            <span className="block-meta">{traces.length} event(s)</span>
          </div>
          <TraceTimeline
            traces={traces}
            compact
            showJob={false}
            emptyText="No AI decisions yet for this role. Click Tailor or Prep & fill to trace every step."
          />
        </section>
      </div>
    </div>
  )
}

export function CleanJobCard({
  job,
  selected,
  working,
  disabled,
  canPrep,
  onSelect,
  onTailor,
  onPrep,
  onPass,
}: {
  job: Job
  selected: boolean
  working: boolean
  disabled: boolean
  canPrep: boolean
  onSelect: (job: Job) => void
  onTailor: (job: Job) => void
  onPrep: (job: Job) => void
  onPass: (job: Job) => void
}) {
  const tone = scoreTone(job.score)
  const pct = job.score ?? 0
  const signals = (job.reasons || []).slice(0, 2)

  return (
    <article
      className={`clean-card ${selected ? 'selected' : ''} ${working ? 'working' : ''}`}
      onClick={() => onSelect(job)}
    >
      <div className="clean-card-head">
        <div className="company-block">
          <CompanyAvatar company={job.company} size={32} />
          <div className="company-copy">
            <strong>{job.company}</strong>
            <span>{job.location || 'Location flexible'}</span>
          </div>
        </div>
        <span className={`score-pill ${tone}`}>{job.score == null ? 'New' : `${pct}%`}</span>
      </div>

      <h3 className="clean-card-title">{job.title}</h3>

      <div className="clean-card-tags">
        {job.remote && <span className="tag tag-purple">Remote</span>}
        <span className="tag tag-teal">{job.ats}</span>
        {signals.map((s) => (
          <span key={s} className={`tag ${isGapReason(s) ? 'tag-amber' : ''}`}>
            {s}
          </span>
        ))}
      </div>

      <div className="fit-bar-track thin" aria-hidden="true">
        <div className={`fit-bar-fill ${tone}`} style={{ width: `${pct}%` }} />
      </div>

      <div className="clean-card-foot" onClick={(e) => e.stopPropagation()}>
        <button className="btn sm ghost" disabled={disabled} onClick={() => onPass(job)}>
          Pass
        </button>
        <div className="actions">
          <button className="btn sm" disabled={disabled} onClick={() => onTailor(job)}>
            Tailor
          </button>
          <button className="btn sm primary" disabled={disabled || !canPrep} onClick={() => onPrep(job)}>
            Prep &amp; fill
          </button>
        </div>
      </div>
    </article>
  )
}
