import { Check, ExternalLink, Send, Sparkles, X } from 'lucide-react'
import type { Job } from '../api'
import { Button, Chip, Monogram, ScoreRing, Tooltip, TooltipContent, TooltipTrigger, type StageSnapshot } from '../ui'

type Props = {
  job: Job
  stage: StageSnapshot
  busy: string
  working: boolean
  onPrimaryAction: () => void
  onTailor: () => void
  onPass: () => void
  onCloseMobile?: () => void
}

export function FocusHeader({
  job,
  stage,
  busy,
  working,
  onPrimaryAction,
  onTailor,
  onPass,
  onCloseMobile,
}: Props) {
  const primaryLabel =
    working && busy
      ? `${busy[0].toUpperCase()}${busy.slice(1)}…`
      : stage.primaryAction === 'submit'
        ? 'Submit'
        : stage.primaryAction === 'review'
          ? 'Review'
          : stage.primaryAction === 'complete'
            ? 'Submitted'
            : 'Prep & fill'

  const primaryShortcut =
    stage.primaryAction === 'submit'
      ? 'S'
      : stage.primaryAction === 'review'
        ? 'R'
        : stage.primaryAction === 'complete'
          ? undefined
          : 'E'

  return (
    <header className="wb-focus-header">
      <div className="wb-focus-top">
        <div className="wb-focus-id">
          <ScoreRing score={job.score} size={28} />
          <Monogram company={job.company} size={36} />
          <div className="wb-focus-titles">
            <h1 className="wb-focus-title">{job.title}</h1>
            <div className="wb-focus-meta">
              <span>{job.company}</span>
              <span>·</span>
              <span>{job.location || 'Location flexible'}</span>
              {job.remote && <Chip>Remote</Chip>}
              <Chip>{job.ats}</Chip>
            </div>
          </div>

          {onCloseMobile && (
            <Button
              variant="ghost"
              iconOnly
              className="mobile-only"
              onClick={onCloseMobile}
              aria-label="Close role focus"
            >
              <X size={16} strokeWidth={1.5} />
            </Button>
          )}
        </div>

        <div className="wb-focus-actions" data-tour="focus-actions">
          <Button
            variant="primary"
            disabled={!!busy || stage.primaryAction === 'complete'}
            shortcut={primaryShortcut}
            onClick={onPrimaryAction}
          >
            {stage.primaryAction === 'complete' ? (
              <Check size={14} strokeWidth={1.5} />
            ) : (
              <Send size={14} strokeWidth={1.5} />
            )}
            {primaryLabel}
          </Button>

          <Button disabled={!!busy} shortcut="T" onClick={onTailor}>
            <Sparkles size={14} strokeWidth={1.5} />
            Tailor
          </Button>

          <Button variant="ghost" disabled={!!busy} shortcut="X" onClick={onPass}>
            Pass
          </Button>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" iconOnly asChild>
                <a
                  href={job.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Open employer page"
                >
                  <ExternalLink size={15} strokeWidth={1.5} />
                </a>
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Open employer page</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </header>
  )
}
