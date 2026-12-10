import type { ReactNode } from 'react'

type Props = {
  sentence: string
  action?: ReactNode
}

export function EmptyState({ sentence, action }: Props) {
  return (
    <div className="wb-empty">
      <svg
        width="76"
        height="40"
        viewBox="0 0 76 40"
        fill="none"
        className="wb-empty-mark"
        aria-hidden="true"
      >
        <circle cx="16" cy="20" r="11" stroke="currentColor" strokeWidth="1.5" opacity="0.45" />
        <line x1="30" y1="20" x2="46" y2="20" stroke="currentColor" strokeWidth="1.5" opacity="0.3" />
        <rect
          x="50"
          y="9"
          width="22"
          height="22"
          rx="6"
          stroke="currentColor"
          strokeWidth="1.5"
          opacity="0.45"
        />
        <text
          x="61"
          y="24"
          textAnchor="middle"
          fill="currentColor"
          fontSize="11"
          fontWeight="600"
          opacity="0.6"
        >
          Z
        </text>
      </svg>
      <p className="wb-empty-text">{sentence}</p>
      {action}
    </div>
  )
}
