import { useCallback, useEffect, useState } from 'react'
import { api, type ApplySession, type BatchCandidate, type BatchSnapshot } from './api'

const POLL_MS = 2000

type Props = {
  applies: ApplySession[]
  /** Called when batch progress changes server data (sessions, health counters). */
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

  return (
    <div className="panel" style={{ marginBottom: 16 }}>
      <div className="meta" style={{ marginBottom: 8 }}>
        <strong>Batch</strong>
        <span className="muted">
          One job at a time, paced. Fill never submits; submit needs your review and confirmation.
        </span>
      </div>
      {error && <p className="toast" style={{ color: 'var(--danger)' }}>{error}</p>}

      {batch.state !== 'idle' && (
        <div className="field">
          <label>
            {batch.kind} batch {batch.id}: {batch.state} ({batch.done}/{batch.total})
            {batch.abort_reason ? ` — ${batch.abort_reason}` : ''}
          </label>
          <ul className="reasons">
            {batch.items.map((item) => (
              <li key={item.job_id}>
                job {item.job_id}: <span className="pill">{item.status}</span>{' '}
                {item.detail ? <span className="muted">{item.detail}</span> : null}
              </li>
            ))}
          </ul>
          {isRunning && (
            <button className="btn" onClick={cancel}>
              Cancel after current job
            </button>
          )}
        </div>
      )}

      <div className="field">
        <label>Fill candidates (scored ≥ 60, supported ATS, not yet filled)</label>
        {candidates.length === 0 && <small className="muted">None. Crawl and score first.</small>}
        {candidates.map((c) => (
          <label key={c.id} style={{ display: 'block' }}>
            <input
              type="checkbox"
              checked={fillPick.has(c.id)}
              onChange={() => setFillPick(toggled(fillPick, c.id))}
            />{' '}
            {c.score} · {c.company} — {c.title} <span className="pill">{c.ats}</span>
          </label>
        ))}
        <button className="btn primary" disabled={isRunning || fillPick.size === 0} onClick={startFill}>
          Fill {fillPick.size || ''} selected
        </button>
      </div>

      <div className="field">
        <label>Ready to submit (review each screenshot first)</label>
        {readyToSubmit.length === 0 && <small className="muted">No fully answered sessions.</small>}
        {readyToSubmit.map((a) => (
          <label key={a.job_id} style={{ display: 'block' }}>
            <input
              type="checkbox"
              checked={submitPick.has(a.job_id)}
              onChange={() => setSubmitPick(toggled(submitPick, a.job_id))}
            />{' '}
            {a.company} — {a.title} <span className="pill">{a.ats}</span>{' '}
            <a href={api.screenshotUrl(a.job_id)} target="_blank" rel="noreferrer">
              screenshot
            </a>
          </label>
        ))}
        <button className="btn primary" disabled={isRunning || submitPick.size === 0} onClick={startSubmit}>
          Submit {submitPick.size || ''} reviewed
        </button>
      </div>
    </div>
  )
}
