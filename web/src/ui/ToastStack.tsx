import { useEffect } from 'react'
import { X } from 'lucide-react'
import { Button } from './Button'

export type ToastItem = {
  id: number
  text: string
  error?: boolean
  undoJobId?: number
  traceJobId?: number
}

type Props = {
  toasts: ToastItem[]
  onDismiss: (id: number) => void
  onUndoPass?: (jobId: number) => void
  onOpenTrace?: (jobId: number) => void
}

export function ToastStack({ toasts, onDismiss, onUndoPass, onOpenTrace }: Props) {
  useEffect(() => {
    const timers: number[] = []
    for (const t of toasts) {
      if (t.error) continue
      const timer = window.setTimeout(() => onDismiss(t.id), 4000)
      timers.push(timer)
    }
    return () => timers.forEach((id) => window.clearTimeout(id))
  }, [toasts, onDismiss])

  if (toasts.length === 0) return null

  return (
    <div className="ui-toast-stack" aria-live="polite">
      {toasts.slice(-3).map((t) => (
        <div
          key={t.id}
          className={`ui-toast ${t.error ? 'error' : ''}`}
          role={t.error ? 'alert' : 'status'}
          aria-live={t.error ? 'assertive' : 'polite'}
        >
          <span className="ui-toast-body">{t.text}</span>
          {t.undoJobId != null && onUndoPass && (
            <Button
              size="sm"
              onClick={() => {
                onUndoPass(t.undoJobId!)
                onDismiss(t.id)
              }}
            >
              Undo
            </Button>
          )}
          {t.error && t.traceJobId != null && onOpenTrace && (
            <Button
              size="sm"
              onClick={() => {
                onOpenTrace(t.traceJobId!)
                onDismiss(t.id)
              }}
            >
              View trace
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            iconOnly
            onClick={() => onDismiss(t.id)}
            aria-label="Dismiss notification"
          >
            <X size={14} strokeWidth={1.5} />
          </Button>
        </div>
      ))}
    </div>
  )
}
