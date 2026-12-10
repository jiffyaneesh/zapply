import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import type { Job } from '../api'
import { Button, Chip, ScoreRing, Section } from '../ui'

function isGapReason(reason: string): boolean {
  const lower = reason.toLowerCase()
  return (
    lower.includes('mismatch') ||
    lower.includes('not in') ||
    lower.includes('missing') ||
    lower.includes('exclude') ||
    lower.includes('below') ||
    lower.includes('no ') ||
    lower.includes('lack')
  )
}

function shortLabel(sentence: string): string {
  const clean = sentence.replace(/\.$/, '').trim()
  if (clean.length <= 34) return clean
  const colon = clean.indexOf(':')
  if (colon > 2 && colon <= 30) return clean.slice(0, colon)
  return `${clean.slice(0, 32)}…`
}

type Props = {
  job: Job
  busy: string
  onScore: () => void
}

export function MatchSection({ job, busy, onScore }: Props) {
  const [hovered, setHovered] = useState<string | null>(null)
  const reasons = job.reasons || []
  const aligned = reasons.filter((r) => !isGapReason(r))
  const gaps = reasons.filter((r) => isGapReason(r))

  const verdictLine =
    job.score == null
      ? 'Not scored yet. Score matches to evaluate skills, title alignment, and location fit.'
      : job.verdict
        ? `Scored ${job.score}% (${job.verdict}): ${aligned[0] || reasons[0] || 'evaluated against profile'}`
        : `Scored ${job.score}%: ${aligned[0] || reasons[0] || 'evaluated against profile'}`

  return (
    <Section
      title="Match evaluation"
      actions={
        job.score == null ? (
          <Button size="sm" variant="primary" disabled={!!busy} onClick={onScore}>
            <Sparkles size={13} strokeWidth={1.5} />
            Score role
          </Button>
        ) : undefined
      }
    >
      <div className="wb-match-head">
        <ScoreRing score={job.score} size={56} />
        <p className="wb-match-verdict">{verdictLine}</p>
      </div>

      {reasons.length > 0 && (
        <div className="wb-signal-cols">
          <div className="wb-signal-col">
            <span className="wb-signal-heading">Aligned ({aligned.length})</span>
            <div className="wb-signal-list">
              {aligned.length === 0 ? (
                <span className="wb-field-help">No aligned signals recorded.</span>
              ) : (
                aligned.map((evidence) => (
                  <span
                    key={evidence}
                    className="wb-signal-chip-wrap"
                    onMouseEnter={() => setHovered(evidence)}
                    onMouseLeave={() => setHovered((h) => (h === evidence ? null : h))}
                    onFocus={() => setHovered(evidence)}
                    onBlur={() => setHovered((h) => (h === evidence ? null : h))}
                    tabIndex={0}
                  >
                    <Chip tone="forest">{shortLabel(evidence)}</Chip>
                    {hovered === evidence && (
                      <span className="wb-signal-tooltip" role="tooltip">
                        {evidence}
                      </span>
                    )}
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="wb-signal-col">
            <span className="wb-signal-heading">Gaps ({gaps.length})</span>
            <div className="wb-signal-list">
              {gaps.length === 0 ? (
                <span className="wb-field-help">No gaps flagged.</span>
              ) : (
                gaps.map((evidence) => (
                  <span
                    key={evidence}
                    className="wb-signal-chip-wrap"
                    onMouseEnter={() => setHovered(evidence)}
                    onMouseLeave={() => setHovered((h) => (h === evidence ? null : h))}
                    onFocus={() => setHovered(evidence)}
                    onBlur={() => setHovered((h) => (h === evidence ? null : h))}
                    tabIndex={0}
                  >
                    <Chip tone="amber">{shortLabel(evidence)}</Chip>
                    {hovered === evidence && (
                      <span className="wb-signal-tooltip" role="tooltip">
                        {evidence}
                      </span>
                    )}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </Section>
  )
}
