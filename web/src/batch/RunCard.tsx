import { Square } from 'lucide-react'
import type { BatchSnapshot } from '../api'
import { Button, Chip, type ChipTone } from '../ui'

type ActiveBatch = Exclude<BatchSnapshot, { state: 'idle' }>

const STATE_TONE: Record<ActiveBatch['state'], ChipTone> = {
  running: 'forest',
  done: 'slate',
  cancelled: 'slate',
  aborted: 'red',
}

function itemTone(status: string): ChipTone {
  if (status === 'done' || status === 'submitted') return 'forest'
  if (status === 'failed') return 'red'
  return 'slate'
}

export function RunCard({ batch, onCancel }: { batch: ActiveBatch; onCancel: () => void }) {
  const percent = batch.total > 0 ? Math.round((batch.done / batch.total) * 100) : 0

  return (
    <section className="bt-card" aria-label="Current batch run">
      <div className="bt-card-head">
        <div className="bt-run-head">
          <span className="bt-run-title">
            {batch.kind} · {batch.done}/{batch.total}
          </span>
          <Chip tone={STATE_TONE[batch.state]}>{batch.state}</Chip>
          {batch.abort_reason && <span className="bt-help">{batch.abort_reason}</span>}
        </div>
        {batch.state === 'running' && (
          <Button size="sm" variant="danger" onClick={onCancel}>
            <Square size={13} strokeWidth={1.5} />
            Cancel after current
          </Button>
        )}
      </div>
      <div className="bt-progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${percent}%` }} />
      </div>
      <div className="bt-run-items">
        {batch.items.map((item) => (
          <div key={item.job_id} className="bt-run-item">
            <span className="bt-run-title">#{item.job_id}</span>
            <Chip tone={itemTone(item.status)}>{item.status}</Chip>
            {item.detail && <span>{item.detail}</span>}
          </div>
        ))}
      </div>
    </section>
  )
}
