import { AlertCircle, Check, Clock, Loader2 } from 'lucide-react'

type AgentState = 'idle' | 'working' | 'done' | 'fail'

const LABEL: Record<AgentState, string> = {
  idle: 'Idle',
  working: 'Working',
  done: 'Done',
  fail: 'Failed',
}

export function agentStateFromStatus(status?: string | null): AgentState {
  if (!status) return 'idle'
  if (['pending', 'running', 'filling', 'tailoring', 'submitting', 'queued'].includes(status)) return 'working'
  if (['submitted', 'done', 'approved', 'ready_submit'].includes(status)) return 'done'
  if (['failed', 'error', 'aborted', 'skipped'].includes(status)) return 'fail'
  return 'idle'
}

export default function AgentOrb({ state, label }: { state: AgentState; label?: string }) {
  const title = label || LABEL[state]
  return (
    <div className={`agent-orb ${state}`} title={title} aria-label={title}>
      {state === 'working' && <Loader2 size={16} className="orb-spin" />}
      {state === 'done' && <Check size={16} />}
      {state === 'fail' && <AlertCircle size={16} />}
      {state === 'idle' && <Clock size={15} />}
    </div>
  )
}
