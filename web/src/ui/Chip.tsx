import type { ReactNode } from 'react'
import { normalizeProvenance } from './helpers'

export type ChipTone = 'neutral' | 'forest' | 'amber' | 'red' | 'slate'
export type ProvenanceSource = 'profile' | 'answer_bank' | 'ai_draft' | 'missing'

const PROVENANCE_MAP: Record<ProvenanceSource, { glyph: string; label: string }> = {
  profile: { glyph: '◦', label: 'profile' },
  answer_bank: { glyph: '▪', label: 'answer bank' },
  ai_draft: { glyph: '✦', label: 'AI draft' },
  missing: { glyph: '○', label: 'missing' },
}

type ChipProps = {
  tone?: ChipTone
  active?: boolean
  onClick?: () => void
  title?: string
  className?: string
  children: ReactNode
}

export function Chip({
  tone = 'neutral',
  active = false,
  onClick,
  title,
  className = '',
  children,
}: ChipProps) {
  const classes = [
    'ui-chip',
    tone !== 'neutral' ? tone : '',
    active ? 'active' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  if (onClick) {
    return (
      <button type="button" className={classes} onClick={onClick} title={title} aria-pressed={active}>
        {children}
      </button>
    )
  }

  return (
    <span className={classes} title={title}>
      {children}
    </span>
  )
}

export function ProvenanceChip({ source }: { source?: string | null }) {
  const key = normalizeProvenance(source)
  const meta = PROVENANCE_MAP[key]
  return (
    <span className="ui-chip provenance">
      <span className="ui-chip-glyph" aria-hidden="true">
        {meta.glyph}
      </span>
      <span>{meta.label}</span>
    </span>
  )
}
