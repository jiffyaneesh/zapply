import { useCallback, useEffect, useState } from 'react'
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
    <div className="panel" style={{ marginBottom: 16 }}>
      <div className="meta" style={{ marginBottom: 10 }}>
        <strong>Agent batch</strong>
        <span className="muted">One job at a time. Watch each orb — fill never submits.</span>
      </div>
      {error && <p className="toast danger">{error}</p>}

      {activeBatch && (
        <div className="field">
          <label>
            {activeBatch.kind} · {activeBatch.state} ({activeBatch.done}/{activeBatch.total})
            {activeBatch.abort_reason ? ` — ${activeBatch.abort_reason}` : ''}
          </label>
          {isRunning && <div className="working-bar" />}
          <div className="jobs" style={{ marginTop: 10 }}>
            {activeBatch.items.map((item) => {
              const working = firstPending === item.job_id
              const st = working
                ? 'working'
                : agentStateFromStatus(item.status === 'pending' ? 'idle' : item.status)
              return (
                <article key={item.job_id} className={`job ${working ? 'working' : ''}`}>
                  <AgentOrb state={st} label={item.status} />
                  <div>
                    <h3>Job {item.job_id}</h3>
                    <div className="meta">
                      <span className={`pill ${working ? 'live' : ''}`}>{item.status}</span>
                      {item.detail && <span>{item.detail}</span>}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
          {isRunning && (
            <button className="btn" style={{ marginTop: 10 }} onClick={cancel}>
              Cancel after current job
            </button>
          )}
        </div>
      )}

      <div className="field">
        <label>Fill candidates (score ≥ 60, not yet filled)</label>
        {candidates.length === 0 && <small className="muted">None. Crawl and score first.</small>}
        {candidates.map((c) => (
          <label key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
            <input
              type="checkbox"
              checked={fillPick.has(c.id)}
              onChange={() => setFillPick(toggled(fillPick, c.id))}
            />
            <span>
              <strong>{c.score}</strong> · {c.company} — {c.title}{' '}
              <span className="pill">{c.ats}</span>
            </span>
          </label>
        ))}
        <button className="btn primary" disabled={isRunning || fillPick.size === 0} onClick={startFill}>
          Auto-fill {fillPick.size || ''} selected
        </button>
      </div>

      <div className="field">
        <label>Ready to submit — review screenshots, then confirm</label>
        {readyToSubmit.length === 0 && <small className="muted">No fully answered sessions.</small>}
        {readyToSubmit.map((a) => (
          <label key={a.job_id} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
            <input
              type="checkbox"
              checked={submitPick.has(a.job_id)}
              onChange={() => setSubmitPick(toggled(submitPick, a.job_id))}
            />
            <span>
              {a.company} — {a.title} <span className="pill">{a.ats}</span>{' '}
              <a href={api.screenshotUrl(a.job_id)} target="_blank" rel="noreferrer">
                screenshot
              </a>
            </span>
          </label>
        ))}
        <button className="btn primary" disabled={isRunning || submitPick.size === 0} onClick={startSubmit}>
          Submit {submitPick.size || ''} reviewed
        </button>
      </div>
    </div>
  )
}
