import type { Application, ApplySession, Job, Readiness, Tailor, TraceEntry } from '../api'
import type { ChipTone, ProvenanceSource } from './Chip'

export const STAGES = ['Scored', 'Tailored', 'Reviewed', 'Filled', 'Submitted'] as const
export type StageName = (typeof STAGES)[number]
export type StageNodeState = 'done' | 'active' | 'blocked' | 'failed' | 'pending'

export type StageSnapshot = {
  nodes: Array<{
    name: StageName
    state: StageNodeState
    caption?: string
  }>
  rowLabel: string
  rowTone: ChipTone
  primaryAction: 'prep' | 'review' | 'submit' | 'complete'
  blockedReason?: string
  failedReason?: string
  failedStage?: StageName
}

export function scoreColorVar(score: number | null): string {
  if (score == null) return 'var(--ink-3)'
  if (score >= 75) return 'var(--forest)'
  if (score >= 60) return 'var(--ink)'
  return 'var(--ink-3)'
}

export function normalizeProvenance(source?: string | null): ProvenanceSource {
  const s = (source || '').toLowerCase()
  if (!s || s === 'missing') return 'missing'
  if (s.includes('bank') || s.includes('answer')) return 'answer_bank'
  if (s.includes('ai') || s.includes('draft') || s.includes('llm')) return 'ai_draft'
  return 'profile'
}

export function deriveRoleStage(params: {
  job: Job
  application?: Application
  tailor?: Tailor
  applySession?: ApplySession
  readiness: Readiness | null
  traces: TraceEntry[]
  activeStage?: string | null
}): StageSnapshot {
  const { job, application, tailor, applySession, readiness, traces, activeStage } = params
  const status = applySession?.status || application?.status || ''
  const latestError = traces.find((t) => t.status === 'error' || t.status === 'flagged')

  const isSubmitted = status === 'submitted'
  const isReadySubmit = status === 'ready_submit'
  const isNeedsInput = status === 'needs_input' || status === 'unconfirmed'
  const isFailed = status === 'failed' || status === 'error' || status === 'aborted'
  const isReviewed = tailor?.status === 'approved' || isReadySubmit || isNeedsInput || isSubmitted
  const isTailored = Boolean(tailor) || isReviewed
  const isScored = job.score != null || isTailored

  const missingReadiness = readiness && !readiness.ready ? readiness.blocking : []
  const missingFields = applySession?.missing || []

  let blockedReason: string | undefined
  if (isNeedsInput && missingFields.length > 0) {
    const first = (missingFields[0].label || missingFields[0].name || 'input').toLowerCase()
    blockedReason =
      missingFields.length === 1 ? `Fill blocked: ${first}` : `Fill blocked: ${missingFields.length} fields`
  } else if (isNeedsInput && status === 'unconfirmed') {
    blockedReason = 'Submit unconfirmed'
  } else if (!applySession && missingReadiness.length > 0) {
    blockedReason = `Fill blocked: ${missingReadiness[0].toLowerCase()}`
  }

  const failedReason = isFailed
    ? applySession?.error || latestError?.summary || 'Fill failed'
    : undefined

  const states: StageNodeState[] = ['pending', 'pending', 'pending', 'pending', 'pending']
  const captions: Array<string | undefined> = [undefined, undefined, undefined, undefined, undefined]

  if (isScored) states[0] = 'done'
  if (isTailored) states[1] = 'done'
  if (isReviewed) states[2] = 'done'
  if (isReadySubmit || isSubmitted) states[3] = 'done'
  if (isSubmitted) states[4] = 'done'

  if (isFailed) {
    const failIdx = isReviewed ? 3 : isTailored ? 2 : 1
    states[failIdx] = 'failed'
    captions[failIdx] = failedReason
  } else if (isNeedsInput) {
    states[3] = 'blocked'
    captions[3] = blockedReason
  } else if (activeStage) {
    const idx =
      activeStage === 'score'
        ? 0
        : activeStage === 'tailor'
          ? 1
          : activeStage === 'fill' || activeStage === 'prep'
            ? 3
            : activeStage === 'submit'
              ? 4
              : 1
    states[idx] = 'active'
  } else if (!isSubmitted) {
    const nextIdx = !isScored ? 0 : !isTailored ? 1 : !isReviewed ? 2 : !isReadySubmit ? 3 : 4
    if (nextIdx === 3 && missingReadiness.length > 0) {
      states[3] = 'blocked'
      captions[3] = `Missing ${missingReadiness.join(', ')}`
    } else {
      states[nextIdx] = 'active'
    }
  }

  let rowLabel = 'Queued'
  let rowTone: ChipTone = 'slate'
  let primaryAction: StageSnapshot['primaryAction'] = 'prep'

  if (activeStage) {
    rowLabel =
      activeStage === 'tailor'
        ? 'Tailoring'
        : activeStage === 'prep' || activeStage === 'fill'
          ? 'Filling form'
          : activeStage === 'submit'
            ? 'Submitting'
            : 'Scoring'
    rowTone = 'forest'
  } else if (isSubmitted) {
    rowLabel = 'Submitted'
    rowTone = 'forest'
    primaryAction = 'complete'
  } else if (isFailed) {
    rowLabel = 'Failed'
    rowTone = 'red'
    primaryAction = 'prep'
  } else if (isReadySubmit) {
    rowLabel = 'Ready to submit'
    rowTone = 'forest'
    primaryAction = 'submit'
  } else if (isNeedsInput) {
    rowLabel = blockedReason || 'Needs input'
    rowTone = 'amber'
    primaryAction = 'review'
  } else if (tailor && tailor.status === 'needs_review') {
    rowLabel = 'Tailored'
    rowTone = 'amber'
    primaryAction = 'review'
  } else if (tailor && tailor.status === 'approved') {
    rowLabel = missingReadiness.length > 0 ? `Fill blocked: ${missingReadiness[0].toLowerCase()}` : 'Reviewed'
    rowTone = missingReadiness.length > 0 ? 'amber' : 'forest'
    primaryAction = 'prep'
  } else if (missingReadiness.length > 0 && isScored) {
    rowLabel = `Fill blocked: ${missingReadiness[0].toLowerCase()}`
    rowTone = 'amber'
    primaryAction = 'prep'
  } else if (isScored) {
    rowLabel = 'Scored'
    rowTone = 'slate'
    primaryAction = 'prep'
  }

  return {
    nodes: STAGES.map((name, i) => ({ name, state: states[i], caption: captions[i] })),
    rowLabel,
    rowTone,
    primaryAction,
    blockedReason,
    failedReason,
    failedStage: isFailed ? STAGES[isReviewed ? 3 : isTailored ? 2 : 1] : undefined,
  }
}
