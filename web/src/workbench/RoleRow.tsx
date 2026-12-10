import type { Application, ApplySession, Job, Readiness, Tailor, TraceEntry } from '../api'
import { Monogram, ScoreRing, StageBadge, deriveRoleStage } from '../ui'

type Props = {
  job: Job
  selected: boolean
  application?: Application
  tailor?: Tailor
  applySession?: ApplySession
  readiness: Readiness | null
  traces: TraceEntry[]
  activeStage?: string | null
  completedRecently?: boolean
  onSelect: () => void
}

export function RoleRow({
  job,
  selected,
  application,
  tailor,
  applySession,
  readiness,
  traces,
  activeStage,
  completedRecently,
  onSelect,
}: Props) {
  const stage = deriveRoleStage({
    job,
    application,
    tailor,
    applySession,
    readiness,
    traces,
    activeStage,
  })

  const latestProvider = activeStage ? traces[0]?.provider || 'llm' : null
  const showThread = Boolean(activeStage) || Boolean(completedRecently)

  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      className={`wb-role-row ${selected ? 'selected' : ''}`}
      onClick={onSelect}
    >
      <ScoreRing score={job.score} size={28} />
      <Monogram company={job.company} size={28} provider={latestProvider} />
      <div className="wb-role-copy">
        <span className="wb-role-title">{job.title}</span>
        <span className="wb-role-sub">
          {job.company} · {job.location || (job.remote ? 'Remote' : job.ats)}
        </span>
      </div>
      <div className="wb-role-state">
        <StageBadge label={stage.rowLabel} tone={stage.rowTone} />
      </div>
      {showThread && (
        <span
          className={`wb-agent-thread ${activeStage ? 'running' : 'done'}`}
          aria-hidden="true"
        >
          <span className="wb-agent-thread-bar" />
        </span>
      )}
    </button>
  )
}
