import { useState } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react'
import type { ApplySession, BatchSnapshot, Health, Job, Tailor, TraceEntry } from '../api'
import AgentOrb, { agentStateFromStatus } from './AgentOrb'
import { CompanyAvatar } from './JobCard'
import TraceTimeline from './TraceTimeline'

type Props = {
  open: boolean
  health: Health | null
  busy: string
  busyJob: Job | null
  applies: ApplySession[]
  tailors: Tailor[]
  traces: TraceEntry[]
  batch: BatchSnapshot
  onClose: () => void
  onRefreshTraces: () => void
  onOpenApply: (session?: ApplySession) => void
  onOpenReview: (tailor?: Tailor) => void
  onOpenTracker: () => void
}

export default function AgentRail({
  open,
  health,
  busy,
  busyJob,
  applies,
  tailors,
  traces,
  batch,
  onClose,
  onRefreshTraces,
  onOpenApply,
  onOpenReview,
  onOpenTracker,
}: Props) {
  const [stageFilter, setStageFilter] = useState<'all' | 'tailor' | 'score' | 'apply'>('all')
  if (!open) return null

  const needsYou = applies.filter((a) => ['needs_input', 'ready_submit', 'unconfirmed'].includes(a.status))
  const pendingTailors = tailors.filter((t) => t.status === 'needs_review')
  const isBatchRunning = batch.state === 'running'

  const filteredTraces = traces
    .filter((t) => {
      if (stageFilter === 'all') return true
      if (stageFilter === 'tailor') return ['tailor', 'honesty_gate', 'pdf_render', 'human_review'].includes(t.stage)
      if (stageFilter === 'score') return ['score', 'parse_resume'].includes(t.stage)
      return ['fill', 'draft_answer', 'submit'].includes(t.stage)
    })
    .slice(0, 20)

  return (
    <aside className="supervision-drawer" aria-label="Agent supervision">
      <div className="sup-head">
        <div className="sup-title">
          <Activity size={16} />
          <div>
            <strong>Agent Supervision</strong>
            <span>{busy || isBatchRunning ? 'Active run in progress' : 'Standing by · human-gated'}</span>
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close agent monitor">
          <X size={16} />
        </button>
      </div>

      <div className="sup-body">
        {/* Level 1: Needs Human Judgment */}
        <section className="sup-section">
          <div className="sup-sec-head">
            <span className="sup-label">1 · Needs your decision</span>
            <span className="sup-count">{needsYou.length + pendingTailors.length}</span>
          </div>

          {needsYou.length === 0 && pendingTailors.length === 0 ? (
            <p className="sup-empty">No pending approvals or missing form answers.</p>
          ) : (
            <div className="sup-list">
              {needsYou.map((a) => (
                <button key={a.job_id} className="sup-card" onClick={() => { onOpenApply(a); onClose() }}>
                  <div className="sup-card-top">
                    <CompanyAvatar company={a.company} size={26} />
                    <div className="sup-card-copy">
                      <strong>{a.title}</strong>
                      <span>{a.company}</span>
                    </div>
                    <span className={`tag ${a.status === 'ready_submit' ? 'tag-green' : 'tag-amber'}`}>
                      {a.status === 'ready_submit' ? 'Ready' : a.status === 'needs_input' ? 'Needs input' : a.status}
                    </span>
                  </div>
                  <div className="sup-card-foot">
                    <span>
                      {a.status === 'ready_submit'
                        ? 'Form filled — inspect screenshot & confirm submit'
                        : `${a.missing?.length || 1} question(s) need your answer`}
                    </span>
                    <ArrowRight size={13} />
                  </div>
                </button>
              ))}

              {pendingTailors.map((t) => (
                <button key={`t-${t.job_id}`} className="sup-card" onClick={() => { onOpenReview(t); onClose() }}>
                  <div className="sup-card-top">
                    <CompanyAvatar company={t.company} size={26} />
                    <div className="sup-card-copy">
                      <strong>{t.title}</strong>
                      <span>{t.company}</span>
                    </div>
                    <span className="tag tag-blue">Review resume</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Level 2: Live Activity */}
        <section className="sup-section">
          <div className="sup-sec-head">
            <span className="sup-label">2 · In motion</span>
          </div>

          {!busyJob && !isBatchRunning ? (
            <p className="sup-empty">No agent steps running right now.</p>
          ) : (
            <div className="sup-list">
              {busyJob && (
                <div className="sup-run">
                  <AgentOrb state="working" label={busy} />
                  <div className="sup-card-copy">
                    <strong>{busyJob.company} — {busyJob.title}</strong>
                    <span>Step: {busy}…</span>
                  </div>
                </div>
              )}
              {isBatchRunning && (
                <div className="sup-batch">
                  <div className="sup-sec-head">
                    <strong>Batch {batch.kind}</strong>
                    <span className="sup-count">{batch.done}/{batch.total}</span>
                  </div>
                  <div className="working-track" />
                  <div className="sup-list" style={{ marginTop: '0.5rem' }}>
                    {batch.items.slice(0, 5).map((item) => (
                      <div key={item.job_id} className="sup-run compact">
                        <AgentOrb
                          state={agentStateFromStatus(item.status === 'pending' ? 'idle' : item.status)}
                          label={item.status}
                        />
                        <div className="sup-card-copy">
                          <strong>Job #{item.job_id}</strong>
                          <span>{item.detail || item.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Level 3: Live AI Decision Trace Ledger */}
        <section className="sup-section">
          <div className="sup-sec-head">
            <span className="sup-label">3 · AI Decision Trace ({traces.length})</span>
            <div className="actions" style={{ gap: '0.25rem' }}>
              <button className="icon-btn" onClick={onRefreshTraces} title="Refresh traces" aria-label="Refresh traces" style={{ width: '1.6rem', height: '1.6rem' }}>
                <RefreshCw size={12} />
              </button>
              <button className="btn sm ghost" onClick={() => { onOpenTracker(); onClose() }}>
                Tracker
              </button>
            </div>
          </div>

          <div className="queue-filters" style={{ marginBottom: '0.2rem' }}>
            {(['all', 'tailor', 'score', 'apply'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`chip-pill ${stageFilter === f ? 'active' : ''}`}
                onClick={() => setStageFilter(f)}
                style={{ textTransform: 'capitalize' }}
              >
                {f}
              </button>
            ))}
          </div>

          <TraceTimeline
            traces={filteredTraces}
            compact
            showJob
            emptyText="No AI decisions recorded in this filter yet."
          />
        </section>
      </div>

      <div className="sup-foot">
        <div className="sup-providers">
          <span className={`tag ${health?.llm.groq ? 'tag-green' : ''}`}>
            {health?.llm.groq ? <CheckCircle2 size={11} /> : <AlertCircle size={11} />}
            Groq {health?.llm.groq ? 'ready' : 'off'}
          </span>
          <span className={`tag ${health?.llm.gemini ? 'tag-green' : ''}`}>
            {health?.llm.gemini ? <CheckCircle2 size={11} /> : <AlertCircle size={11} />}
            Gemini {health?.llm.gemini ? 'ready' : 'off'}
          </span>
        </div>
        <div className="sup-guard">
          <ShieldCheck size={14} />
          <span>Human-gated submit enforced</span>
        </div>
      </div>
    </aside>
  )
}
