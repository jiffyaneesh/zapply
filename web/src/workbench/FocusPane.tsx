import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import type { ApplySession, Job, Profile, Readiness, Tailor, TraceEntry } from '../api'
import type { StageSnapshot } from '../ui'
import { EmptyState } from './EmptyState'
import { FillPlanSection } from './FillPlanSection'
import { FocusHeader } from './FocusHeader'
import { LetterSection } from './LetterSection'
import { MatchSection } from './MatchSection'
import { ResumeSection } from './ResumeSection'
import { SegmentControl } from './SegmentControl'
import { StageTrack } from './StageTrack'
import { SubmitGate } from './SubmitGate'
import { TraceSection } from './TraceSection'
import type { RoleSegment } from './types'

type Props = {
  job: Job | null
  stage: StageSnapshot | null
  segment: RoleSegment
  onSegmentChange: (seg: RoleSegment) => void
  tailor?: Tailor
  applySession?: ApplySession
  profile: Profile
  readiness: Readiness | null
  traces: TraceEntry[]
  busy: string
  working: boolean
  onPrimaryAction: () => void
  onTailor: () => void
  onApproveTailor: () => void
  onRejectTailor: () => void
  onSaveLetter: (text: string) => Promise<void>
  onPass: () => void
  onScore: () => void
  onPrep: () => void
  onSaveAnswers: (answers: Record<string, string>, prevCount: number) => Promise<void>
  onResolveApply: (submitted: boolean) => void
  onSubmitApply: (approvalCode: string) => void
  onOpenProfile: () => void
  onCloseMobile?: () => void
}

export function FocusPane({
  job,
  stage,
  segment,
  onSegmentChange,
  tailor,
  applySession,
  profile,
  readiness,
  traces,
  busy,
  working,
  onPrimaryAction,
  onTailor,
  onApproveTailor,
  onRejectTailor,
  onSaveLetter,
  onPass,
  onScore,
  onPrep,
  onSaveAnswers,
  onResolveApply,
  onSubmitApply,
  onOpenProfile,
  onCloseMobile,
}: Props) {
  const reduced = useReducedMotion()

  if (!job || !stage) {
    return (
      <EmptyState sentence="Select a role to inspect match, fill plan, resume, letter, and trace." />
    )
  }

  const counts: Partial<Record<RoleSegment, number>> = {
    fill: (applySession?.filled.length ?? 0) + (applySession?.missing.length ?? 0),
    resume: tailor?.diff?.length ?? 0,
    trace: traces.length,
  }

  return (
    <>
      <FocusHeader
        job={job}
        stage={stage}
        busy={busy}
        working={working}
        onPrimaryAction={onPrimaryAction}
        onTailor={onTailor}
        onPass={onPass}
        onCloseMobile={onCloseMobile}
      />
      <div className="wb-focus-scroll">
        <StageTrack
          jobId={job.id}
          stage={stage}
          busy={busy}
          onOpenFillPlan={() => onSegmentChange('fill')}
          onRetry={onPrep}
        />

        <SegmentControl value={segment} onChange={onSegmentChange} counts={counts} />

        <AnimatePresence mode="wait">
          <motion.div
            key={`${job.id}-${segment}`}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.22, ease: [0.2, 0.8, 0.2, 1] }}
          >
            {segment === 'match' && <MatchSection job={job} busy={busy} onScore={onScore} />}
            {segment === 'fill' && (
              <FillPlanSection
                job={job}
                applySession={applySession}
                readiness={readiness}
                busy={busy}
                onPrep={onPrep}
                onSaveAnswers={onSaveAnswers}
                onResolve={onResolveApply}
                onOpenProfile={onOpenProfile}
                submitGate={
                  <SubmitGate
                    applySession={applySession}
                    busy={busy}
                    onSubmit={onSubmitApply}
                  />
                }
              />
            )}
            {segment === 'resume' && (
              <ResumeSection
                tailor={tailor}
                baseProfile={profile}
                busy={busy}
                onTailor={onTailor}
                onApprove={onApproveTailor}
                onReject={onRejectTailor}
              />
            )}
            {segment === 'letter' && (
              <LetterSection
                tailor={tailor}
                busy={busy}
                onTailor={onTailor}
                onSaveLetter={onSaveLetter}
              />
            )}
            {segment === 'trace' && (
              <TraceSection jobId={job.id} refreshSignal={traces.length} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </>
  )
}
