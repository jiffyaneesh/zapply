import { Fragment, useState, type ReactNode } from 'react'
import { ExternalLink, Image, Send } from 'lucide-react'
import { api, type ApplySession, type Job, type Readiness } from '../api'
import { Button, Chip, ProvenanceChip, Section } from '../ui'

type Props = {
  job: Job
  applySession?: ApplySession
  readiness: Readiness | null
  busy: string
  onPrep: () => void
  onSaveAnswers: (answers: Record<string, string>, prevCount: number) => Promise<void>
  onResolve: (submitted: boolean) => void
  onOpenProfile: () => void
  submitGate?: ReactNode
}

export function FillPlanSection({
  job,
  applySession,
  readiness,
  busy,
  onPrep,
  onSaveAnswers,
  onResolve,
  onOpenProfile,
  submitGate,
}: Props) {
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  const [diffSummary, setDiffSummary] = useState('')

  const blocking = readiness && !readiness.ready ? readiness.blocking : []
  const filled = applySession?.filled || []
  const missing = applySession?.missing || []

  async function saveAllMissing() {
    const answers: Record<string, string> = {}
    for (const m of missing) {
      const key = (m.label || m.name || '').toLowerCase()
      const val = (drafts[key] ?? m.draft ?? '').trim()
      if (val) answers[key] = val
    }
    const count = Object.keys(answers).length
    if (count === 0) return
    await onSaveAnswers(answers, filled.length)
    setDrafts({})
    setExpandedKey(null)
    setDiffSummary(`${count} field${count === 1 ? '' : 's'} changed`)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Section
        title="Fill plan"
        subtitle="Every form field and its source before submit."
        actions={
          <div className="wb-row-inline">
            {diffSummary && <Chip tone="forest">{diffSummary}</Chip>}
            {applySession && (
              <a
                className="ui-btn sm"
                href={api.screenshotUrl(applySession.job_id)}
                target="_blank"
                rel="noreferrer"
              >
                <Image size={13} strokeWidth={1.5} />
                Screenshot
              </a>
            )}
            <a className="ui-btn sm" href={job.apply_url || job.url} target="_blank" rel="noreferrer">
              <ExternalLink size={13} strokeWidth={1.5} />
              Form
            </a>
            <Button
              size="sm"
              variant="primary"
              disabled={!!busy || blocking.length > 0}
              onClick={onPrep}
            >
              <Send size={13} strokeWidth={1.5} />
              {applySession ? 'Refill form' : 'Fill form'}
            </Button>
          </div>
        }
      >
        {applySession?.error && <Chip tone="red">{applySession.error}</Chip>}

        {['unconfirmed', 'submitting'].includes(applySession?.status || '') && (
          <div className="wb-card-item">
            <span>Submit result unconfirmed. Check the employer site, then record the outcome.</span>
            <div className="wb-row-inline">
              <Button size="sm" variant="primary" disabled={!!busy} onClick={() => onResolve(true)}>
                Mark submitted
              </Button>
              <Button size="sm" variant="danger" disabled={!!busy} onClick={() => onResolve(false)}>
                Discard
              </Button>
            </div>
          </div>
        )}

        {blocking.length === 0 && !applySession ? (
          <p className="wb-field-help" style={{ margin: 0 }}>
            No fill session yet. Run Fill form to inspect every field before submitting.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="wb-fill-table">
              <thead>
                <tr>
                  <th>Question</th>
                  <th>Answer</th>
                  <th>Source</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {blocking.map((field) => (
                  <tr key={`block-${field}`} className="wb-fill-row-missing">
                    <td>{field}</td>
                    <td>
                      <Button size="sm" onClick={onOpenProfile}>
                        Add {field.toLowerCase()} in Profile
                      </Button>
                    </td>
                    <td>
                      <ProvenanceChip source="missing" />
                    </td>
                    <td>
                      <span className="wb-fill-status missing">○ missing</span>
                    </td>
                  </tr>
                ))}

                {missing.map((m) => {
                  const key = (m.label || m.name || '').toLowerCase()
                  const isOpen = expandedKey === key || missing.length <= 3
                  const currentVal = drafts[key] ?? m.draft ?? ''
                  return (
                    <Fragment key={`miss-${key}`}>
                      <tr
                        className="wb-fill-row-missing"
                        onClick={() => setExpandedKey(isOpen ? null : key)}
                        style={{ cursor: 'pointer' }}
                      >
                        <td>{m.label || m.name}</td>
                        <td>{currentVal || '—'}</td>
                        <td>
                          <ProvenanceChip source={m.draft ? 'ai_draft' : 'missing'} />
                        </td>
                        <td>
                          <span className={`wb-fill-status ${m.draft ? 'draft' : 'missing'}`}>
                            {m.draft ? '✦ draft to review' : '○ missing'}
                          </span>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={4}>
                            <div className="wb-fill-inline">
                              {m.reason && <span className="wb-field-help">{m.reason}</span>}
                              {m.options && m.options.length > 0 ? (
                                <select
                                  aria-label={m.label || m.name}
                                  value={drafts[key] ?? ''}
                                  onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                                >
                                  <option value="">Choose an option…</option>
                                  {m.options.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  aria-label={m.label || m.name}
                                  value={currentVal}
                                  onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                                  placeholder="Answer (saved to answer bank)"
                                />
                              )}
                              <div>
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={!!busy}
                                  onClick={() => void saveAllMissing()}
                                >
                                  Save &amp; refill
                                </Button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}

                {filled.map((f) => (
                  <tr key={`fill-${f.name}-${f.label}`}>
                    <td>{f.label || f.name}</td>
                    <td>{String(f.value ?? '—')}</td>
                    <td>
                      <ProvenanceChip source={f.source} />
                    </td>
                    <td>
                      <span className="wb-fill-status ok">✓ filled</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {submitGate}
    </div>
  )
}
