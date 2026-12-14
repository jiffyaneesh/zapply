import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Play, Send } from 'lucide-react'
import { api, type ApplySession, type BatchCandidate, type BatchSnapshot } from '../api'
import { Button, Chip } from '../ui'
import { PickList, type PickItem } from './PickList'
import { RunCard } from './RunCard'
import './batch.css'

const POLL_MS = 2000

type Props = {
  applies: ApplySession[]
  onChanged: () => Promise<void>
}

function toggled(selected: ReadonlySet<number>, id: number): Set<number> {
  const next = new Set(selected)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

function allOrNone(selected: ReadonlySet<number>, ids: number[]): Set<number> {
  return selected.size === ids.length ? new Set() : new Set(ids)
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

  const fillItems: PickItem[] = candidates.map((c) => ({
    id: c.id,
    title: c.title,
    subtitle: [c.company, c.location].filter(Boolean).join(' · '),
    lead: <span className="bt-score">{c.score}</span>,
    trailing: <Chip>{c.ats}</Chip>,
  }))

  const submitItems: PickItem[] = readyToSubmit.map((a) => ({
    id: a.job_id,
    title: a.title,
    subtitle: a.company,
    trailing: (
      <a href={api.screenshotUrl(a.job_id)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
        Screenshot <ExternalLink size={11} strokeWidth={1.5} />
      </a>
    ),
  }))

  return (
    <div className="bt-page">
      <header className="bt-header">
        <div>
          <h1 className="bt-title">Batch</h1>
          <p className="bt-subtitle">
            Runs one role at a time. Fill prepares forms without submitting; Submit only sends roles you have reviewed.
          </p>
        </div>
      </header>

      {error && <Chip tone="red">{error}</Chip>}
      {batch.state !== 'idle' && <RunCard batch={batch} onCancel={cancel} />}

      <div className="bt-columns">
        <section className="bt-card">
          <div className="bt-card-head">
            <div>
              <h2 className="bt-card-title">1. Fill</h2>
              <p className="bt-card-sub">Roles scored 60 or higher, ready for automatic form filling.</p>
            </div>
          </div>
          <PickList
            items={fillItems}
            picked={fillPick}
            emptyText="No scored roles are ready. Score roles in the Roles view, then come back."
            onToggle={(id) => setFillPick(toggled(fillPick, id))}
            onToggleAll={() => setFillPick(allOrNone(fillPick, candidates.map((c) => c.id)))}
          />
          <div>
            <Button variant="primary" disabled={isRunning || fillPick.size === 0} onClick={startFill}>
              <Play size={14} strokeWidth={1.5} />
              Fill {fillPick.size || ''} selected
            </Button>
          </div>
        </section>

        <section className="bt-card">
          <div className="bt-card-head">
            <div>
              <h2 className="bt-card-title">2. Submit</h2>
              <p className="bt-card-sub">Fully answered forms you approved. Check the screenshot first.</p>
            </div>
          </div>
          <PickList
            items={submitItems}
            picked={submitPick}
            emptyText="Nothing is ready to submit. Fill a role and review it first."
            onToggle={(id) => setSubmitPick(toggled(submitPick, id))}
            onToggleAll={() => setSubmitPick(allOrNone(submitPick, readyToSubmit.map((a) => a.job_id)))}
          />
          <div>
            <Button variant="primary" disabled={isRunning || submitPick.size === 0} onClick={startSubmit}>
              <Send size={14} strokeWidth={1.5} />
              Submit {submitPick.size || ''} reviewed
            </Button>
          </div>
        </section>
      </div>
    </div>
  )
}
