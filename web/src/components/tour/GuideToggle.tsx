import { Compass } from 'lucide-react'
import { useTour } from '@/context/tour-context'
import { cn } from '@/lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/ui'

export function GuideToggle() {
  const { activeTour, isRunning, isCompleted, toggle } = useTour()

  const screen = activeTour?.label ?? 'this screen'
  const label = isRunning
    ? 'Exit screen guide'
    : isCompleted
      ? `Replay guide: ${screen}`
      : `Guide: ${screen}`

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-tour="guide-toggle"
          onClick={toggle}
          aria-pressed={isRunning}
          aria-label={label}
          className={cn('wb-rail-btn desktop-only', isRunning && 'active')}
        >
          <Compass size={17} strokeWidth={1.5} />
          {!isCompleted && !isRunning && <span className="wb-rail-guide-dot" aria-hidden="true" />}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}
