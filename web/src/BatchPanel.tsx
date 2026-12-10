import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Play, Send, Square } from 'lucide-react'
import { api, type ApplySession, type BatchCandidate, type BatchSnapshot } from './api'
import { Button, Chip, Section } from './ui'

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

  return (
    <Section
      title="Agent batch"
      subtitle="Runs sequentially, one role at a time. Fill never submits without review."
      actions={
        isRunning ? (
          <Button size="sm" variant="danger" onClick={cancel}>
            <Square size={13} strokeWidth={1.5} />
            Cancel after current
          </Button>
        ) : undefined
      }
    >
      {error && <Chip tone="red">{error}</Chip>}

      {activeBatch && (
        <div className="wb-card-item">
          <div className="wb-row-inline">
            <strong className="wb-mono">
              {activeBatch.kind} · {activeBatch.done}/{activeBatch.total}
            </strong>
            <Chip tone={isRunning ? 'forest' : activeBatch.state === 'aborted' ? 'red' : 'slate'}>
              {activeBatch.state}
            </Chip>
            {activeBatch.abort_reason && <span>{activeBatch.abort_reason}</span>}
          </div>
          {activeBatch.items.map((item) => (
            <div key={item.job_id} className="wb-row-inline">
              <span className="wb-mono">#{item.job_id}</span>
              <Chip
                tone={
                  item.status === 'done' || item.status === 'submitted'
                    ? 'forest'
                    : item.status === 'failed'
                      ? 'red'
                      : 'slate'
                }
              >
                {item.status}
              </Chip>
              {item.detail && <span className="wb-field-help">{item.detail}</span>}
            </div>
          ))}
        </div>
      )}

      <div className="wb-grid-2">
        <div className="wb-field">
          <label>Fill candidates (score ≥ 60)</label>
          {candidates.length === 0 ? (
            <span className="wb-field-help">No scored candidates ready for batch fill.</span>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {candidates.map((c) => (
                <label key={c.id} className="wb-card-item" style={{ flexDirection: 'row', alignItems: 'center', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={fillPick.has(c.id)}
                    onChange={() => setFillPick(toggled(fillPick, c.id))}
                  />
                  <span className="wb-mono">{c.score}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.company} — {c.title}
                  </span>
                  <Chip>{c.ats}</Chip>
                </label>
              ))}
            </div>
          )}
          <div>
            <Button size="sm" variant="primary" disabled={isRunning || fillPick.size === 0} onClick={startFill}>
              <Play size={13} strokeWidth={1.5} />
              Fill {fillPick.size || ''} selected
            </Button>
          </div>
        </div>

        <div className="wb-field">
          <label>Ready to submit</label>
          {readyToSubmit.length === 0 ? (
            <span className="wb-field-help">No fully answered sessions ready yet.</span>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {readyToSubmit.map((a) => (
                <label key={a.job_id} className="wb-card-item" style={{ flexDirection: 'row', alignItems: 'center', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={submitPick.has(a.job_id)}
                    onChange={() => setSubmitPick(toggled(submitPick, a.job_id))}
                  />
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {a.company} — {a.title}
                  </span>
                  <a
                    href={api.screenshotUrl(a.job_id)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="wb-row-inline"
                  >
                    Shot <ExternalLink size={11} strokeWidth={1.5} />
                  </a>
                </label>
              ))}
            </div>
          )}
          <div>
            <Button size="sm" variant="primary" disabled={isRunning || submitPick.size === 0} onClick={startSubmit}>
              <Send size={13} strokeWidth={1.5} />
              Submit {submitPick.size || ''} reviewed
            </Button>
          </div>
        </div>
      </div>
    </Section>
  )
}
