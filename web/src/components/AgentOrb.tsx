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
  if (['submitted', 'done', 'approved'].includes(status)) return 'done'
  if (status === 'ready_submit') return 'done'
  if (['failed', 'error', 'aborted', 'skipped'].includes(status)) return 'fail'
  if (['needs_input', 'needs_review', 'unconfirmed'].includes(status)) return 'idle'
  return 'idle'
}

/** Importers: App.tsx, BatchPanel.tsx. No API. Schema: status string → AgentState. */
export default function AgentOrb({ state, label }: { state: AgentState; label?: string }) {
  return (
    <div className={`agent-orb ${state}`} title={label || LABEL[state]} aria-label={label || LABEL[state]}>
      <span className="ring" />
      <span className="spark" />
      <span className="core" />
    </div>
  )
}
