/** Expandable AI & automation decision trace timeline.
 * Importers: web/src/components/AgentRail.tsx:10, web/src/components/JobCard.tsx:12, web/src/App.tsx:41.
 */
import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  ShieldAlert,
  Sparkles,
} from 'lucide-react'
import type { TraceEntry } from '../api'

const STAGE_LABELS: Record<string, string> = {
  parse_resume: 'Parse Resume',
  score: 'Match Score',
  tailor: 'Resume Tailor',
  honesty_gate: 'Honesty Gate',
  pdf_render: 'PDF Render',
  draft_answer: 'AI Draft',
  fill: 'Form Fill',
  submit: 'Submit',
  human_review: 'Human Review',
  settings: 'Settings',
  llm_test: 'Key Test',
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso)
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    return iso.slice(11, 19)
  }
}

function statusClass(status: string): string {
  if (status === 'ok') return 'tag-green'
  if (status === 'fallback') return 'tag-amber'
  if (status === 'flagged' || status === 'error') return 'tag-red'
  return ''
}

type Props = {
  traces: TraceEntry[]
  compact?: boolean
  showJob?: boolean
  emptyText?: string
}

export default function TraceTimeline({
  traces,
  compact = false,
  showJob = true,
  emptyText = 'No AI decisions recorded yet. Run Score, Tailor, or Prep to inspect every step.',
}: Props) {
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set())

  const toggle = (id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (traces.length === 0) {
    return <p className="sup-empty">{emptyText}</p>
  }

  return (
    <div className={`trace-list ${compact ? 'compact' : ''}`}>
      {traces.map((t) => {
        const isOpen = expanded.has(t.id)
        const decisions = Array.isArray(t.details?.decisions)
          ? (t.details.decisions as Array<{ target?: string; action?: string; reason?: string }>)
          : []
        const reasons = Array.isArray(t.details?.reasons)
          ? (t.details.reasons as string[])
          : []
        const flags = Array.isArray(t.details?.flags) ? (t.details.flags as string[]) : []
        const filledSummary = Array.isArray(t.details?.filled_summary)
          ? (t.details.filled_summary as Array<{ label?: string; source?: string }>)
          : []
        const hasExtra =
          decisions.length > 0 ||
          reasons.length > 0 ||
          flags.length > 0 ||
          filledSummary.length > 0 ||
          Boolean(t.details?.draft_preview) ||
          Boolean(t.details?.fallback_from)

        return (
          <article key={t.id} className={`trace-card status-${t.status}`}>
            <button
              type="button"
              className="trace-head"
              onClick={() => hasExtra && toggle(t.id)}
              style={{ cursor: hasExtra ? 'pointer' : 'default' }}
              aria-expanded={hasExtra ? isOpen : undefined}
            >
              <div className="trace-meta-row">
                <span className="tag tag-blue">{STAGE_LABELS[t.stage] || t.stage}</span>
                <span className={`tag ${statusClass(t.status)}`}>
                  {t.status === 'ok' && <CheckCircle2 size={10} />}
                  {t.status === 'fallback' && <AlertTriangle size={10} />}
                  {(t.status === 'flagged' || t.status === 'error') && <ShieldAlert size={10} />}
                  {t.status}
                </span>
                <span className="trace-provider">
                  <Cpu size={10} />
                  {t.provider}
                  {t.model ? ` · ${t.model}` : ''}
                </span>
                {t.latency_ms > 0 && (
                  <span className="trace-latency">
                    <Clock size={10} />
                    {t.latency_ms}ms
                  </span>
                )}
                <span className="trace-time">{formatTime(t.created_at)}</span>
                {hasExtra && (
                  <span className="trace-chevron">
                    {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  </span>
                )}
              </div>

              {showJob && (t.company || t.job_title) && (
                <div className="trace-job-line">
                  <strong>{t.company || `Job #${t.job_id}`}</strong>
                  {t.job_title ? ` — ${t.job_title}` : ''}
                </div>
              )}

              <div className="trace-summary">{t.summary}</div>

              {t.rationale && (
                <div className="trace-rationale">
                  <Sparkles size={11} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{t.rationale}</span>
                </div>
              )}
            </button>

            {isOpen && hasExtra && (
              <div className="trace-details">
                {Boolean(t.details?.fallback_from) && (
                  <div className="trace-detail-row warn">
                    <strong>Fallback:</strong> switched from {String(t.details.fallback_from)} to {t.provider}
                  </div>
                )}

                {decisions.length > 0 && (
                  <div className="trace-detail-group">
                    <span className="trace-detail-label">AI decisions ({decisions.length})</span>
                    <ul className="trace-bullets">
                      {decisions.map((d, idx) => (
                        <li key={idx}>
                          <code>{d.target || 'resume'}</code>{' '}
                          <span className="tag">{d.action || 'updated'}</span>{' '}
                          <span>{d.reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {reasons.length > 0 && (
                  <div className="trace-detail-group">
                    <span className="trace-detail-label">Signals evaluated</span>
                    <ul className="trace-bullets">
                      {reasons.map((r, idx) => (
                        <li key={idx}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {flags.length > 0 && (
                  <div className="trace-detail-group">
                    <span className="trace-detail-label">Honesty flags</span>
                    <ul className="trace-bullets">
                      {flags.map((f, idx) => (
                        <li key={idx}>{f}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {filledSummary.length > 0 && (
                  <div className="trace-detail-group">
                    <span className="trace-detail-label">Field sources ({filledSummary.length})</span>
                    <div className="signal-chips">
                      {filledSummary.slice(0, 12).map((f, idx) => (
                        <span key={idx} className="tag">
                          {f.label}: <strong>{f.source}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {Boolean(t.details?.draft_preview) && (
                  <div className="trace-detail-group">
                    <span className="trace-detail-label">Drafted preview</span>
                    <p className="trace-quote">{String(t.details.draft_preview)}</p>
                  </div>
                )}
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}
