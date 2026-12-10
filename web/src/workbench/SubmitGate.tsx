import { useCallback, useEffect, useRef, useState } from 'react'
import { Send } from 'lucide-react'
import type { ApplySession } from '../api'
import { normalizeProvenance } from '../ui'

const HOLD_MS = 600

type Props = {
  applySession?: ApplySession
  busy: string
  onSubmit: (approvalCode: string) => void
}

export function SubmitGate({ applySession, busy, onSubmit }: Props) {
  const [progress, setProgress] = useState(0)
  const [holding, setHolding] = useState(false)
  const startRef = useRef<number | null>(null)
  const rafRef = useRef<number | null>(null)
  const firedRef = useRef(false)

  const canSubmit =
    Boolean(applySession) &&
    applySession!.status === 'ready_submit' &&
    Boolean(applySession!.approval_code) &&
    !busy

  const stopHold = useCallback(() => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    startRef.current = null
    setHolding(false)
    setProgress(0)
  }, [])

  useEffect(() => stopHold, [stopHold])

  const startHold = useCallback(() => {
    if (!canSubmit || !applySession?.approval_code) return
    firedRef.current = false
    setHolding(true)
    startRef.current = performance.now()
    const code = applySession.approval_code

    const tick = (now: number) => {
      if (startRef.current == null) return
      const ratio = Math.min(1, (now - startRef.current) / HOLD_MS)
      setProgress(ratio)
      if (ratio >= 1 && !firedRef.current) {
        firedRef.current = true
        stopHold()
        onSubmit(code)
        return
      }
      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
  }, [canSubmit, applySession, onSubmit, stopHold])

  if (!applySession) return null

  const counts = { profile: 0, answer_bank: 0, ai_draft: 0 }
  for (const f of applySession.filled || []) {
    const src = normalizeProvenance(f.source)
    if (src === 'profile') counts.profile++
    else if (src === 'answer_bank') counts.answer_bank++
    else if (src === 'ai_draft') counts.ai_draft++
  }

  return (
    <div className="wb-submit-gate" aria-label="Submit gate">
      <div className="wb-submit-meta">
        <span>
          Approval code:{' '}
          <code className="wb-mono">{applySession.approval_code || 'pending'}</code>
        </span>
        <span className="wb-mono">
          {applySession.filled.length} filled · ◦ {counts.profile} profile · ▪{' '}
          {counts.answer_bank} answer bank · ✦ {counts.ai_draft} AI draft
        </span>
      </div>

      <button
        type="button"
        className="wb-hold-btn"
        disabled={!canSubmit}
        aria-label={
          canSubmit
            ? `Hold for 600 milliseconds to submit application for ${applySession.company}`
            : 'Resolve missing fields to unlock submit'
        }
        onPointerDown={startHold}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onPointerCancel={stopHold}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault()
            startHold()
          }
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault()
            stopHold()
          }
        }}
      >
        <span
          className="wb-hold-fill"
          style={{ transform: `scaleX(${progress})` }}
          aria-hidden="true"
        />
        <span className="wb-hold-label wb-row-inline">
          <Send size={15} strokeWidth={1.5} />
          {applySession.status === 'submitted'
            ? 'Submitted'
            : holding
              ? 'Keep holding to submit…'
              : canSubmit
                ? 'Hold 600ms to submit application'
                : 'Complete missing fields to unlock submit'}
        </span>
      </button>
    </div>
  )
}
