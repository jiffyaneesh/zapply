import { useState } from 'react'
import { Check, FileText, ShieldAlert, ShieldCheck, Sparkles, X } from 'lucide-react'
import { api, type Profile, type Tailor } from '../api'
import { Button, Chip, Section } from '../ui'

function formatVal(v: unknown): string {
  if (v == null) return '—'
  if (Array.isArray(v)) return v.map(String).join(', ')
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

type Props = {
  tailor?: Tailor
  baseProfile: Profile
  busy: string
  onTailor: () => void
  onApprove: () => void
  onReject: () => void
}

export function ResumeSection({ tailor, baseProfile, busy, onTailor, onApprove, onReject }: Props) {
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [decisions, setDecisions] = useState<Record<string, 'accepted' | 'rejected'>>({})

  if (!tailor) {
    return (
      <Section
        title="Tailored resume"
        subtitle="Tailor to preview CV edits at 60% scale with side-by-side diffs."
        actions={
          <Button size="sm" variant="primary" disabled={!!busy} onClick={onTailor} shortcut="T">
            <Sparkles size={13} strokeWidth={1.5} />
            Tailor resume
          </Button>
        }
      >
        <p className="wb-field-help" style={{ margin: 0 }}>
          No tailored resume generated for this role yet.
        </p>
      </Section>
    )
  }

  const cv = tailor.tailored || baseProfile
  const diffs = tailor.diff || []
  const activeDiff = diffs.find((d) => d.path === selectedPath) || diffs[0] || null
  const summaryDiff = diffs.find((d) => d.path.includes('summary') || d.path.includes('headline'))
  const skillsDiff = diffs.find((d) => d.path.includes('skills'))

  return (
    <Section
      title="Tailored resume"
      subtitle={`${diffs.length} change${diffs.length === 1 ? '' : 's'} · ${tailor.status}`}
      actions={
        <div className="wb-row-inline">
          <Chip tone={tailor.honesty?.ok ? 'forest' : 'red'}>
            {tailor.honesty?.ok ? <ShieldCheck size={12} strokeWidth={1.5} /> : <ShieldAlert size={12} strokeWidth={1.5} />}
            {tailor.honesty?.ok ? 'Honesty verified' : 'Honesty flagged'}
          </Chip>
          {tailor.has_pdf && (
            <a className="ui-btn sm" href={`${api.pdfUrl(tailor.job_id)}?v=${encodeURIComponent(tailor.status)}`} target="_blank" rel="noreferrer">
              <FileText size={13} strokeWidth={1.5} />
              PDF
            </a>
          )}
          <Button size="sm" variant="primary" disabled={!!busy || tailor.status === 'approved'} onClick={onApprove}>
            <Check size={13} strokeWidth={1.5} />
            Approve
          </Button>
          <Button size="sm" variant="danger" disabled={!!busy} onClick={onReject}>
            <X size={13} strokeWidth={1.5} />
            Reject
          </Button>
        </div>
      }
    >
      <div className="wb-cv-stage">
        <div className="wb-cv-frame" aria-label="Rendered CV preview at 60 percent scale">
          <div className="wb-cv-page">
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 22, fontWeight: 500 }}>
                {cv.personal.first_name} {cv.personal.last_name}
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-2)' }}>
                {[cv.headline, cv.personal.email, cv.personal.city].filter(Boolean).join(' · ')}
              </div>
            </div>

            {cv.summary && (
              <div
                className={`wb-cv-section ${summaryDiff ? 'changed' : ''} ${summaryDiff && activeDiff?.path === summaryDiff.path ? 'selected' : ''}`}
                onClick={() => summaryDiff && setSelectedPath(summaryDiff.path)}
              >
                <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-2)' }}>Summary</div>
                <p style={{ margin: '4px 0 0', fontSize: 14 }}>{cv.summary}</p>
              </div>
            )}

            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-2)', marginBottom: 6 }}>Experience</div>
              {(cv.work_experience || []).map((w, i) => {
                const matchDiff = diffs.find(
                  (d) =>
                    d.company?.toLowerCase() === w.company.toLowerCase() ||
                    d.path.includes(`work_experience[${i}]`) ||
                    d.path.includes(`work_experience.${i}`),
                )
                return (
                  <div
                    key={`${w.company}-${i}`}
                    className={`wb-cv-section ${matchDiff ? 'changed' : ''} ${matchDiff && activeDiff?.path === matchDiff.path ? 'selected' : ''}`}
                    onClick={() => matchDiff && setSelectedPath(matchDiff.path)}
                  >
                    <div style={{ fontWeight: 500, fontSize: 15 }}>{w.title} · {w.company}</div>
                    <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13 }}>
                      {(w.bullets || []).slice(0, 4).map((b, bi) => <li key={bi}>{b}</li>)}
                    </ul>
                  </div>
                )
              })}
            </div>

            {(cv.skills || []).length > 0 && (
              <div
                className={`wb-cv-section ${skillsDiff ? 'changed' : ''} ${skillsDiff && activeDiff?.path === skillsDiff.path ? 'selected' : ''}`}
                onClick={() => skillsDiff && setSelectedPath(skillsDiff.path)}
              >
                <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-2)' }}>Skills</div>
                <p style={{ margin: '4px 0 0', fontSize: 13 }}>{cv.skills.join(', ')}</p>
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {diffs.length === 0 ? (
            <p className="wb-field-help" style={{ margin: 0 }}>No textual resume changes were made for this role.</p>
          ) : (
            <>
              <div className="wb-row-inline">
                {diffs.map((d) => {
                  const state = decisions[d.path]
                  return (
                    <Chip
                      key={d.path}
                      active={activeDiff?.path === d.path}
                      tone={state === 'accepted' ? 'forest' : state === 'rejected' ? 'red' : 'neutral'}
                      onClick={() => setSelectedPath(d.path)}
                    >
                      {d.company || d.path}{state ? ` (${state})` : ''}
                    </Chip>
                  )
                })}
              </div>

              {activeDiff && (
                <div className="wb-card-item">
                  <div className="wb-row-inline" style={{ justifyContent: 'space-between' }}>
                    <code>{activeDiff.path}</code>
                    <div className="wb-row-inline">
                      <Button
                        size="sm"
                        variant={decisions[activeDiff.path] === 'accepted' ? 'primary' : 'default'}
                        onClick={() => setDecisions((p) => ({ ...p, [activeDiff.path]: 'accepted' }))}
                      >
                        <Check size={12} strokeWidth={1.5} />
                        Accept
                      </Button>
                      <Button
                        size="sm"
                        variant={decisions[activeDiff.path] === 'rejected' ? 'danger' : 'default'}
                        onClick={() => setDecisions((p) => ({ ...p, [activeDiff.path]: 'rejected' }))}
                      >
                        <X size={12} strokeWidth={1.5} />
                        Reject
                      </Button>
                    </div>
                  </div>
                  <div className="wb-diff-grid">
                    <div className="wb-diff-before">
                      <div className="wb-field-help" style={{ marginBottom: 4 }}>Before</div>
                      {formatVal(activeDiff.before)}
                    </div>
                    <div className="wb-diff-after">
                      <div className="wb-field-help" style={{ marginBottom: 4 }}>After</div>
                      {formatVal(activeDiff.after)}
                    </div>
                  </div>
                  {activeDiff.reason && <div className="wb-field-help">✦ {activeDiff.reason}</div>}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </Section>
  )
}
