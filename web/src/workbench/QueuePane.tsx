import { type ReactNode, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { RefreshCw, Search, SlidersHorizontal, Sparkles } from 'lucide-react'
import type { Application, ApplySession, Job, Readiness, Tailor, TraceEntry } from '../api'
import { Button, Chip, Popover } from '../ui'
import { EmptyState } from './EmptyState'
import { RoleRow } from './RoleRow'
import type { SortMode, TailorMode } from './types'

const ATS_LIST = ['greenhouse', 'lever', 'ashby'] as const

type Props = {
  jobs: Job[]
  selectedJobId: number | null
  onSelectJob: (job: Job) => void
  appsByJobId: Map<number, Application>
  tailorsByJobId: Map<number, Tailor>
  appliesByJobId: Map<number, ApplySession>
  traces: TraceEntry[]
  readiness: Readiness | null
  busy: string
  busyJobId: number | null
  completedJobId: number | null
  q: string
  onQChange: (v: string) => void
  onSearchSubmit: () => void
  remoteOnly: boolean
  onRemoteToggle: () => void
  minScore: number
  onMinScoreChange: (v: number) => void
  atsFilter: string
  onAtsFilterChange: (v: string) => void
  sortBy: SortMode
  onSortChange: (v: SortMode) => void
  tailorMode: TailorMode
  onTailorModeChange: (v: TailorMode) => void
  passedCount: number
  showPassed: boolean
  onShowPassedToggle: () => void
  onCrawl: () => void
  onScore: () => void
  checklist?: ReactNode
}

export function QueuePane({
  jobs,
  selectedJobId,
  onSelectJob,
  appsByJobId,
  tailorsByJobId,
  appliesByJobId,
  traces,
  readiness,
  busy,
  busyJobId,
  completedJobId,
  q,
  onQChange,
  onSearchSubmit,
  remoteOnly,
  onRemoteToggle,
  minScore,
  onMinScoreChange,
  atsFilter,
  onAtsFilterChange,
  sortBy,
  onSortChange,
  tailorMode,
  onTailorModeChange,
  passedCount,
  showPassed,
  onShowPassedToggle,
  onCrawl,
  onScore,
  checklist,
}: Props) {
  const [moreOpen, setMoreOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const virtualizer = useVirtualizer({
    count: jobs.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 64,
    overscan: 6,
  })

  const extraCount = (atsFilter ? 1 : 0) + (showPassed ? 1 : 0) + (sortBy !== 'match' ? 1 : 0)

  return (
    <section className="wb-queue" aria-label="Role queue">
      <div className="wb-queue-head">
        <div className="wb-search-row">
          <div className="wb-search-box">
            <Search size={14} strokeWidth={1.5} />
            <input
              value={q}
              onChange={(e) => onQChange(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onSearchSubmit()}
              placeholder="Filter roles…"
              aria-label="Filter roles"
            />
          </div>
          <Button
            size="sm"
            iconOnly
            disabled={!!busy}
            onClick={onCrawl}
            title="Crawl boards"
            aria-label="Crawl boards"
          >
            <RefreshCw size={14} strokeWidth={1.5} />
          </Button>
          <Button size="sm" variant="primary" disabled={!!busy} onClick={onScore}>
            <Sparkles size={13} strokeWidth={1.5} />
            Score
          </Button>
        </div>

        <div className="wb-filter-row">
          <Chip active={remoteOnly} onClick={onRemoteToggle}>
            Remote
          </Chip>
          <Chip active={minScore === 60} onClick={() => onMinScoreChange(minScore === 60 ? 0 : 60)}>
            ≥ 60
          </Chip>
          <Chip active={minScore === 75} onClick={() => onMinScoreChange(minScore === 75 ? 0 : 75)}>
            ≥ 75
          </Chip>
          <Popover
            open={moreOpen}
            onOpenChange={setMoreOpen}
            trigger={
              <Chip active={extraCount > 0} onClick={() => setMoreOpen((o) => !o)}>
                <SlidersHorizontal size={11} strokeWidth={1.5} />
                More{extraCount > 0 ? ` (${extraCount})` : ''}
              </Chip>
            }
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="wb-field">
                <label>ATS board</label>
                <div className="wb-row-inline">
                  {ATS_LIST.map((ats) => (
                    <Chip
                      key={ats}
                      active={atsFilter === ats}
                      onClick={() => onAtsFilterChange(atsFilter === ats ? '' : ats)}
                    >
                      {ats}
                    </Chip>
                  ))}
                </div>
              </div>
              <div className="wb-field">
                <label>Sort order</label>
                <select value={sortBy} onChange={(e) => onSortChange(e.target.value as SortMode)}>
                  <option value="match">Best match</option>
                  <option value="company">Company A–Z</option>
                </select>
              </div>
              <div className="wb-field">
                <label>Tailor mode</label>
                <select value={tailorMode} onChange={(e) => onTailorModeChange(e.target.value as TailorMode)}>
                  <option value="honest">Honest</option>
                  <option value="aggressive">Aggressive</option>
                  <option value="off">Off</option>
                </select>
              </div>
              {passedCount > 0 && (
                <Chip active={showPassed} onClick={onShowPassedToggle}>
                  Show passed ({passedCount})
                </Chip>
              )}
            </div>
          </Popover>
        </div>

        <div className="wb-queue-meta">
          <span className="wb-mono">{jobs.length} roles</span>
          <span>J/K move · Enter open</span>
        </div>
      </div>

      {checklist}

      <div className="wb-queue-scroll" ref={scrollRef} role="listbox" aria-label="Roles">
        {jobs.length === 0 ? (
          <EmptyState
            sentence="No roles match the current filter."
            action={
              <Button size="sm" onClick={onCrawl} disabled={!!busy}>
                Crawl boards
              </Button>
            }
          />
        ) : (
          <div className="wb-queue-inner" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((vRow) => {
              const job = jobs[vRow.index]
              const jobTraces = traces.filter((t) => t.job_id === job.id)
              return (
                <div
                  key={job.id}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${vRow.start}px)`,
                  }}
                >
                  <RoleRow
                    job={job}
                    selected={job.id === selectedJobId}
                    application={appsByJobId.get(job.id)}
                    tailor={tailorsByJobId.get(job.id)}
                    applySession={appliesByJobId.get(job.id)}
                    readiness={readiness}
                    traces={jobTraces}
                    activeStage={busyJobId === job.id ? busy : null}
                    completedRecently={completedJobId === job.id}
                    onSelect={() => onSelectJob(job)}
                  />
                </div>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
