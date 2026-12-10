import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { api, type TraceEntry } from '../api'
import { Chip, Section } from '../ui'
import { EmptyState } from './EmptyState'

type Props = {
  jobId: number
  refreshSignal: number
}

function formatTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function asStringList(val: unknown): string[] {
  if (!Array.isArray(val)) return []
  return val.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).filter(Boolean)
}

function extractError(details: Record<string, unknown>): string | null {
  for (const key of ['original_error', 'fallback_reason', 'error', 'reason']) {
    const v = details[key]
    if (typeof v === 'string' && v.trim()) return v
  }
  return null
}

export function TraceSection({ jobId, refreshSignal }: Props) {
  const [state, setState] = useState<{
    jobId: number | null
    entries: TraceEntry[]
    error: string | null
  }>({ jobId: null, entries: [], error: null })
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set())

  useEffect(() => {
    let cancelled = false
    api
      .jobTraces(jobId)
      .then((rows) => {
        if (!cancelled) setState({ jobId, entries: rows, error: null })
      })
      .catch((e) => {
        if (!cancelled) setState({ jobId, entries: [], error: String(e) })
      })
    return () => {
      cancelled = true
    }
  }, [jobId, refreshSignal])

  const loading = state.jobId !== jobId
  const entries = state.jobId === jobId ? state.entries : []
  const error = state.jobId === jobId ? state.error : null

  const toggle = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (loading && entries.length === 0) {
    return (
      <Section title="Decision trail">
        <div className="wb-skeleton-lines" style={{ padding: 'var(--space-2) 0' }}>
          <div className="wb-skeleton-line" style={{ width: '72%' }} />
          <div className="wb-skeleton-line" style={{ width: '48%' }} />
        </div>
      </Section>
    )
  }

  if (error) {
    return (
      <Section title="Decision trail">
        <EmptyState sentence={`Could not load traces: ${error}`} />
      </Section>
    )
  }

  if (entries.length === 0) {
    return (
      <Section title="Decision trail">
        <EmptyState sentence="No agent trace recorded for this role yet." />
      </Section>
    )
  }

  return (
    <Section
      title="Decision trail"
      actions={
        <span className="wb-mono" style={{ fontSize: 'var(--text-12)', color: 'var(--ink-muted)' }}>
          {entries.length} {entries.length === 1 ? 'event' : 'events'}
        </span>
      }
    >
      <ol className="wb-trace-list" style={{ listStyle: 'none', margin: 0 }}>
        {entries.map((t) => {
          const isFallback = t.status === 'fallback'
          const isError = t.status === 'error' || t.status === 'failed'
          const open = expandedIds.has(t.id)
          const details = t.details || {}
          const evidence = asStringList(details.evidence)
          const rejected = asStringList(details.rejected || details.rejected_alternatives || details.alternatives)
          const originalErr = extractError(details)
          const hasDetails = Object.keys(details).length > 0

          return (
            <li
              key={t.id}
              className={`wb-trace-node ${isFallback ? 'fallback' : ''} ${isError ? 'error' : ''}`}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 'var(--text-14)', textTransform: 'capitalize' }}>
                  {t.stage.replace(/_/g, ' ')}
                </strong>
                <Chip tone={isFallback ? 'amber' : isError ? 'red' : 'forest'}>{t.status}</Chip>
                <span
                  className="wb-mono"
                  style={{ fontSize: 'var(--text-11)', color: 'var(--ink-muted)', marginLeft: 'auto' }}
                >
                  {t.provider}
                  {t.model ? ` / ${t.model}` : ''} · {t.latency_ms}ms · {formatTime(t.created_at)}
                </span>
              </div>

              {t.summary && <div style={{ fontSize: 'var(--text-13)', color: 'var(--ink)' }}>{t.summary}</div>}
              {t.rationale && (
                <div style={{ fontSize: 'var(--text-13)', color: 'var(--ink-secondary)' }}>{t.rationale}</div>
              )}

              {(isFallback || isError) && originalErr && (
                <div style={{ fontSize: 'var(--text-12)', color: isError ? 'var(--red)' : 'var(--amber)' }}>
                  {isFallback ? 'Fallback reason: ' : 'Error: '}
                  {originalErr}
                </div>
              )}

              {evidence.length > 0 && (
                <div style={{ fontSize: 'var(--text-12)', color: 'var(--ink-secondary)' }}>
                  <strong>Evidence:</strong> {evidence.join(' · ')}
                </div>
              )}

              {rejected.length > 0 && (
                <div style={{ fontSize: 'var(--text-12)', color: 'var(--ink-muted)' }}>
                  <strong>Rejected:</strong> {rejected.join(' · ')}
                </div>
              )}

              {hasDetails && (
                <div>
                  <button
                    type="button"
                    onClick={() => toggle(t.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      border: 0,
                      background: 'transparent',
                      padding: 0,
                      fontSize: 'var(--text-12)',
                      color: 'var(--ink-muted)',
                    }}
                  >
                    {open ? (
                      <ChevronDown size={13} strokeWidth={1.5} />
                    ) : (
                      <ChevronRight size={13} strokeWidth={1.5} />
                    )}
                    {open ? 'Hide details' : 'Details'}
                  </button>
                  {open && (
                    <pre
                      className="wb-mono"
                      style={{
                        margin: '6px 0 0',
                        padding: 'var(--space-2)',
                        borderRadius: 'var(--radius-tight)',
                        background: 'var(--paper)',
                        fontSize: 'var(--text-11)',
                        color: 'var(--ink-secondary)',
                        overflowX: 'auto',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {JSON.stringify(details, null, 2)}
                    </pre>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </Section>
  )
}
