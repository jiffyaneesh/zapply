import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Layers, Play, Send, Square } from 'lucide-react'
import { api, type ApplySession, type BatchCandidate, type BatchSnapshot } from './api'
import AgentOrb, { agentStateFromStatus } from './components/AgentOrb'

const POLL_MS = 2000

type Props = {
  applies: ApplySession[]
  onChanged: () => Promise<void>
}

function toggled(selected: Set<number>, id: number): Set<number> {
  const next = new Set(selected)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

export default function BatchPanel({ applies, onChanged }: Props) {
  const [candidates, setCandidates] = useState<BatchCandidate[]>([])
  const [fillPick, setFillPick] = useState<Set<number>>(new Set())
  const [submitPick, setSubmitPick] = useState<Set<number>>(new Set())
  const [batch, setBatch] = useState<BatchSnapshot>({ state: 'idle' })
  const [error, setError] = useState('')

  const isRunning = batch.state === 'running'
  const readyToSubmit = applies.filter((a) => a.status === 'ready_submit' && a.approval_code)

  const refreshCandidates = useCallback(async () => {
    setCandidates(await api.batchCandidates())
  }, [])

  useEffect(() => {
    ;(async () => {
      try {
        setBatch(await api.currentBatch())
        await refreshCandidates()
      } catch (e) {
        setError(String(e))
      }
    })()
  }, [refreshCandidates])

  useEffect(() => {
    if (!isRunning) return
    const timer = setInterval(async () => {
      try {
        const snapshot = await api.currentBatch()
        setBatch(snapshot)
        if (snapshot.state !== 'running') {
          await onChanged()
          await refreshCandidates()
        }
      } catch (e) {
        setError(String(e))
      }
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [isRunning, onChanged, refreshCandidates])

  async function start(body: Parameters<typeof api.startBatch>[0]) {
    setError('')
    try {
      setBatch(await api.startBatch(body))
    } catch (e) {
      setError(String(e))
    }
  }

  async function startFill() {
    await start({ kind: 'fill', job_ids: [...fillPick] })
    setFillPick(new Set())
  }

  async function startSubmit() {
    const chosen = readyToSubmit.filter((a) => submitPick.has(a.job_id))
    const names = chosen.map((a) => `${a.company} — ${a.title}`).join('\n')
    if (!window.confirm(`Submit ${chosen.length} real application(s)?\n\n${names}`)) return
    const approvals: Record<number, string> = {}
    for (const a of chosen) approvals[a.job_id] = a.approval_code as string
    await start({ kind: 'submit', job_ids: chosen.map((a) => a.job_id), approvals })
    setSubmitPick(new Set())
  }

  async function cancel() {
    try {
      setBatch(await api.cancelBatch())
      await onChanged()
    } catch (e) {
      setError(String(e))
    }
  }

  const activeBatch = batch.state === 'idle' ? null : batch
  const firstPending = isRunning
    ? activeBatch?.items.find((x) => x.status === 'pending')?.job_id
    : undefined

  return (
    <section className="section">
      <div className="section-head">
        <div>
          <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Layers size={15} />
            Agent batch
          </h2>
          <p className="section-sub">Runs sequentially, one job at a time. Fill never submits without review.</p>
        </div>
        {isRunning && (
          <button className="btn sm danger" onClick={cancel}>
            <Square size={13} />
            Cancel after current
          </button>
        )}
      </div>

      {error && (
        <div className="banner bad" style={{ marginBottom: '0.85rem' }}>
          <div className="banner-body">
            <span>{error}</span>
          </div>
        </div>
      )}

      {activeBatch && (
        <div className="field" style={{ marginBottom: '1rem' }}>
          <label>
            {activeBatch.kind} · {activeBatch.state} ({activeBatch.done}/{activeBatch.total})
            {activeBatch.abort_reason ? ` — ${activeBatch.abort_reason}` : ''}
          </label>
          {isRunning && <div className="working-track" />}
          <div className="row-list" style={{ marginTop: '0.5rem' }}>
            {activeBatch.items.map((item) => {
              const working = firstPending === item.job_id
              const st = working
                ? 'working'
                : agentStateFromStatus(item.status === 'pending' ? 'idle' : item.status)
              return (
                <article key={item.job_id} className={`row-card ${working ? 'working' : ''}`}>
                  <AgentOrb state={st} label={item.status} />
                  <div>
                    <h3 className="row-title">Job #{item.job_id}</h3>
                    <div className="row-meta">
                      <span className={`tag ${working ? 'tag-blue' : st === 'done' ? 'tag-green' : st === 'fail' ? 'tag-red' : ''}`}>
                        {item.status}
                      </span>
                      {item.detail && <span>{item.detail}</span>}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      )}

      <div className="grid-2">
        <div className="field">
          <label>Fill candidates (score ≥ 60, not yet filled)</label>
          {candidates.length === 0 ? (
            <span className="field-help">None available. Crawl and score boards first.</span>
          ) : (
            <div className="pick-list">
              {candidates.map((c) => (
                <label key={c.id} className="pick-row">
                  <input
                    type="checkbox"
                    checked={fillPick.has(c.id)}
                    onChange={() => setFillPick(toggled(fillPick, c.id))}
                  />
                  <span className="pick-score">{c.score}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.company} — {c.title}
                  </span>
                  <span className="tag tag-teal">{c.ats}</span>
                </label>
              ))}
            </div>
          )}
          <div>
            <button className="btn sm primary" disabled={isRunning || fillPick.size === 0} onClick={startFill}>
              <Play size={13} />
              Auto-fill {fillPick.size || ''} selected
            </button>
          </div>
        </div>

        <div className="field">
          <label>Ready to submit — review screenshots first</label>
          {readyToSubmit.length === 0 ? (
            <span className="field-help">No fully answered sessions ready yet.</span>
          ) : (
            <div className="pick-list">
              {readyToSubmit.map((a) => (
                <label key={a.job_id} className="pick-row">
                  <input
                    type="checkbox"
                    checked={submitPick.has(a.job_id)}
                    onChange={() => setSubmitPick(toggled(submitPick, a.job_id))}
                  />
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {a.company} — {a.title}
                  </span>
                  <span className="tag tag-teal">{a.ats}</span>
                  <a
                    href={api.screenshotUrl(a.job_id)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: '0.75rem' }}
                  >
                    Shot <ExternalLink size={11} />
                  </a>
                </label>
              ))}
            </div>
          )}
          <div>
            <button className="btn sm primary" disabled={isRunning || submitPick.size === 0} onClick={startSubmit}>
              <Send size={13} />
              Submit {submitPick.size || ''} reviewed
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
