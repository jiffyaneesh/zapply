import { useEffect, useState } from 'react'
import { scoreColorVar } from './helpers'

type Props = {
  score: number | null
  size?: 28 | 56
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  )
}

export function ScoreRing({ score, size = 28 }: Props) {
  const strokeWidth = size >= 48 ? 3.5 : 2.25
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = score == null ? 0 : Math.max(0, Math.min(100, score))
  const targetOffset = circumference - (clamped / 100) * circumference

  const [mounted, setMounted] = useState(prefersReducedMotion)

  useEffect(() => {
    if (mounted) return
    const raf = requestAnimationFrame(() => setMounted(true))
    return () => cancelAnimationFrame(raf)
  }, [mounted])

  const color = scoreColorVar(score)
  const fontSize = size >= 48 ? 15 : 10

  return (
    <span
      className="ui-score-ring"
      style={{ width: size, height: size }}
      aria-label={score == null ? 'Not scored' : `Match score ${score} percent`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          className="ui-score-ring-track"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
        />
        {score != null && (
          <circle
            className="ui-score-ring-fill"
            cx={size / 2}
            cy={size / 2}
            r={radius}
            strokeWidth={strokeWidth}
            stroke={color}
            strokeDasharray={circumference}
            strokeDashoffset={mounted ? targetOffset : circumference}
          />
        )}
      </svg>
      <span className="ui-score-ring-val" style={{ color, fontSize }}>
        {score == null ? '—' : score}
      </span>
    </span>
  )
}
