import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, RotateCcw } from 'lucide-react'
import { Button, type StageSnapshot } from '../ui'

type Props = {
  jobId: number
  stage: StageSnapshot
  busy: string
  onOpenFillPlan: () => void
  onRetry: () => void
}

export function StageTrack({ jobId, stage, busy, onOpenFillPlan, onRetry }: Props) {
  const sig = `${jobId}:${stage.nodes.map((n) => n.state).join(',')}`
  const prevRef = useRef(sig)
  const [pulseKey, setPulseKey] = useState(0)

  useEffect(() => {
    const prevJob = prevRef.current.split(':')[0]
    if (prevJob === String(jobId) && prevRef.current !== sig) {
      const raf = requestAnimationFrame(() => setPulseKey((k) => k + 1))
      prevRef.current = sig
      return () => cancelAnimationFrame(raf)
    }
    prevRef.current = sig
  }, [jobId, sig])

  const blockedNode = stage.nodes.find((n) => n.state === 'blocked')
  const failedNode = stage.nodes.find((n) => n.state === 'failed')

  return (
    <div className="wb-stage-track" aria-label="Application stage track">
      <div className="wb-stage-nodes">
        {stage.nodes.map((node, idx) => {
          const prevDone = idx > 0 && stage.nodes[idx - 1].state === 'done'
          const lineFilled = prevDone && (node.state === 'done' || node.state === 'active')

          return (
            <div key={node.name} className="wb-stage-step">
              {idx > 0 && (
                <div className="wb-stage-line" aria-hidden="true">
                  <div
                    className="wb-stage-line-fill"
                    style={{ transform: `scaleX(${lineFilled ? 1 : 0})` }}
                  />
                </div>
              )}
              <span
                key={node.state === 'active' ? `${node.name}-${pulseKey}` : node.name}
                className={`wb-stage-dot ${node.state} ${node.state === 'active' && pulseKey > 0 ? 'breathe' : ''}`}
                aria-current={node.state === 'active' ? 'step' : undefined}
              >
                {node.state === 'done' && <Check size={10} strokeWidth={2} color="var(--forest-ink)" />}
              </span>
              <span className={`wb-stage-name ${node.state}`}>{node.name}</span>
            </div>
          )
        })}
      </div>

      {blockedNode?.caption && (
        <div className="wb-stage-caption-bar blocked">
          <span className="wb-row-inline">
            <AlertCircle size={13} strokeWidth={1.5} />
            <span>{blockedNode.caption}</span>
          </span>
          <Button size="sm" onClick={onOpenFillPlan}>
            Resolve in fill plan
          </Button>
        </div>
      )}

      {failedNode?.caption && (
        <div className="wb-stage-caption-bar failed">
          <span className="wb-row-inline">
            <AlertCircle size={13} strokeWidth={1.5} />
            <span>{failedNode.caption}</span>
          </span>
          <Button size="sm" variant="danger" disabled={!!busy} onClick={onRetry}>
            <RotateCcw size={12} strokeWidth={1.5} />
            Retry
          </Button>
        </div>
      )}
    </div>
  )
}
