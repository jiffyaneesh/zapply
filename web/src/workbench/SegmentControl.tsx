import { motion } from 'framer-motion'
import type { RoleSegment } from './types'

const SEGMENTS: Array<{ id: RoleSegment; label: string }> = [
  { id: 'match', label: 'Match' },
  { id: 'fill', label: 'Fill plan' },
  { id: 'resume', label: 'Resume' },
  { id: 'letter', label: 'Letter' },
  { id: 'trace', label: 'Trace' },
]

type Props = {
  value: RoleSegment
  onChange: (seg: RoleSegment) => void
  counts?: Partial<Record<RoleSegment, number>>
}

export function SegmentControl({ value, onChange, counts }: Props) {
  return (
    <div className="wb-segments" role="tablist" aria-label="Role sections" data-tour="role-segments">
      {SEGMENTS.map((seg) => {
        const count = counts?.[seg.id]
        const active = value === seg.id
        return (
          <button
            key={seg.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`wb-seg-btn ${active ? 'active' : ''}`}
            onClick={() => onChange(seg.id)}
          >
            {active && (
              <motion.span
                layoutId="wb-seg-pill"
                className="wb-seg-pill"
                aria-hidden="true"
                transition={{ type: 'spring', stiffness: 480, damping: 36 }}
              />
            )}
            <span className="wb-seg-label">{seg.label}</span>
            {count != null && count > 0 && <span className="wb-seg-count">{count}</span>}
          </button>
        )
      })}
    </div>
  )
}
