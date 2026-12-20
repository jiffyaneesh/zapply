import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, ChevronRight, PanelRightClose } from 'lucide-react'
import type { TraceEntry } from '../api'
import { Button, Chip } from '../ui'
import { EmptyState } from './EmptyState'

type Props = {
  traces: TraceEntry[]
  activeJobId: number | null
  selectedJobId: number | null
  isActive: boolean
  onSelectJob: (jobId: number) => void
  onCollapse?: () => void
}

type TraceGroup = {
  key: string
  jobId: number | null
  label: string
  sublabel: string
  items: TraceEntry[]
  latest: number
}

function formatShortTime(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function AgentTimeline({
  traces,
  activeJobId,
  selectedJobId,
  isActive,
  onSelectJob,
  onCollapse,
}: Props) {
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set())

  const groups = useMemo<TraceGroup[]>(() => {
    const map = new Map<string, TraceGroup>()
    for (const t of traces) {
      const key = t.job_id == null ? 'workspace' : `job-${t.job_id}`
      const ts = new Date(t.created_at).getTime() || 0
      const existing = map.get(key)
      if (existing) {
        existing.items.push(t)
        if (ts > existing.latest) existing.latest = ts
      } else {
        map.set(key, {
          key,
          jobId: t.job_id,
          label: t.company || (t.job_id == null ? 'Workspace' : `Role #${t.job_id}`),
          sublabel: t.job_title || (t.job_id == null ? 'Board & profile activity' : ''),
          items: [t],
          latest: ts,
        })
      }
    }

    const focusId = activeJobId ?? selectedJobId
    return [...map.values()].sort((a, b) => {
      if (focusId != null) {
        if (a.jobId === focusId && b.jobId !== focusId) return -1
        if (b.jobId === focusId && a.jobId !== focusId) return 1
      }
      return b.latest - a.latest
    })
  }, [traces, activeJobId, selectedJobId])

  const toggleItem = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <>
      <div className="wb-timeline-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <strong style={{ fontSize: 'var(--text-14)' }}>Agent timeline</strong>
          <Chip tone={isActive ? 'forest' : 'neutral'}>{isActive ? 'Live' : 'Idle'}</Chip>
        </div>
        {onCollapse && (
          <Button size="sm" variant="ghost" onClick={onCollapse} aria-label="Collapse agent timeline">
            <PanelRightClose size={15} strokeWidth={1.5} />
          </Button>
        )}
      </div>

      <div className="wb-timeline-body" aria-live="polite">
        {groups.length === 0 ? (
          <EmptyState sentence="Agent events appear here as roles are scored, tailored, and filled." />
        ) : (
          groups.map((group) => {
            const isFocused = group.jobId != null && group.jobId === (activeJobId ?? selectedJobId)
            return (
              <section
                key={group.key}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  paddingBottom: 'var(--space-2)',
                  borderBottom: '1px solid var(--line)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  {group.jobId != null ? (
                    <button
                      type="button"
                      onClick={() => onSelectJob(group.jobId!)}
                      style={{
                        border: 0,
                        background: 'transparent',
                        padding: 0,
                        textAlign: 'left',
                        minWidth: 0,
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 'var(--text-13)',
                          fontWeight: 600,
                          color: isFocused ? 'var(--forest)' : 'var(--ink)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {group.label}
                      </span>
                      {group.sublabel && (
                        <span
                          style={{
                            fontSize: 'var(--text-11)',
                            color: 'var(--ink-muted)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {group.sublabel}
                        </span>
                      )}
                    </button>
                  ) : (
                    <div>
                      <div style={{ fontSize: 'var(--text-13)', fontWeight: 600 }}>{group.label}</div>
                      <div style={{ fontSize: 'var(--text-11)', color: 'var(--ink-muted)' }}>{group.sublabel}</div>
                    </div>
                  )}
                  <span className="wb-mono" style={{ fontSize: 'var(--text-11)', color: 'var(--ink-muted)' }}>
                    {group.items.length}
                  </span>
                </div>

                {group.items.map((t) => {
                  const open = expandedIds.has(t.id)
                  const isFallback = t.status === 'fallback'
                  const isError = t.status === 'error' || t.status === 'failed'
                  return (
                    <div
                      key={t.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 'var(--radius-tight)',
                        background: 'var(--surface-raised)',
                        boxShadow: 'var(--glass-ring)',
                        borderLeft: `2px solid ${isFallback ? 'var(--amber)' : isError ? 'var(--red)' : 'var(--line-strong)'}`,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleItem(t.id)}
                        aria-expanded={open}
                        style={{
                          width: '100%',
                          border: 0,
                          background: 'transparent',
                          padding: 0,
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 6,
                          textAlign: 'left',
                        }}
                      >
                        <span style={{ color: 'var(--ink-muted)', marginTop: 2 }}>
                          {open ? <ChevronDown size={13} strokeWidth={1.5} /> : <ChevronRight size={13} strokeWidth={1.5} />}
                        </span>
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <strong style={{ fontSize: 'var(--text-12)', textTransform: 'capitalize' }}>
                              {t.stage.replace(/_/g, ' ')}
                            </strong>
                            <span
                              className="wb-mono"
                              style={{
                                fontSize: 'var(--text-11)',
                                color: isFallback ? 'var(--amber)' : isError ? 'var(--red)' : 'var(--ink-muted)',
                                marginLeft: 'auto',
                              }}
                            >
                              {t.latency_ms}ms
                            </span>
                          </span>
                          <span
                            style={{
                              display: 'block',
                              fontSize: 'var(--text-12)',
                              color: 'var(--ink-secondary)',
                              marginTop: 2,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: open ? 'normal' : 'nowrap',
                            }}
                          >
                            {t.summary || t.rationale || t.status}
                          </span>
                        </span>
                      </button>

                      <AnimatePresence initial={false}>
                        {open && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
                            style={{ overflow: 'hidden' }}
                          >
                            <div
                              style={{
                                marginTop: 6,
                                paddingTop: 6,
                                borderTop: '1px solid var(--line)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 4,
                                fontSize: 'var(--text-12)',
                              }}
                            >
                              {t.rationale && <div style={{ color: 'var(--ink-secondary)' }}>{t.rationale}</div>}
                              <div className="wb-mono" style={{ fontSize: 'var(--text-11)', color: 'var(--ink-muted)' }}>
                                {t.provider}
                                {t.model ? ` / ${t.model}` : ''} · {formatShortTime(t.created_at)}
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )
                })}
              </section>
            )
          })
        )}
      </div>
    </>
  )
}
