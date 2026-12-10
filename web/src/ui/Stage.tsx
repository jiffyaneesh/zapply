import type { ChipTone } from './Chip'

export function StageBadge({ label, tone }: { label: string; tone: ChipTone }) {
  return <span className={`ui-chip ${tone !== 'neutral' ? tone : ''}`}>{label}</span>
}
