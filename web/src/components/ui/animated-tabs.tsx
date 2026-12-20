import type * as React from 'react'
import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'

interface AnimatedTabsProps extends React.ComponentProps<'div'> {
  activeTab: string
  indicatorClassName?: string
}

export function AnimatedTabs({
  activeTab,
  children,
  className,
  indicatorClassName,
  ...props
}: AnimatedTabsProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const indicatorRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const container = containerRef.current
    const indicator = indicatorRef.current
    if (!container || !indicator) return

    const measure = () => {
      const active = container.querySelector<HTMLElement>(`[data-tab="${activeTab}"]`)
      if (!active) {
        indicator.style.width = '0px'
        return
      }
      indicator.style.left = `${active.offsetLeft}px`
      indicator.style.width = `${active.offsetWidth}px`
    }

    const frame = requestAnimationFrame(measure)
    window.addEventListener('resize', measure)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', measure)
    }
  }, [activeTab, children])

  return (
    <div ref={containerRef} className={cn('relative flex', className)} {...props}>
      <span
        ref={indicatorRef}
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute bottom-0 h-0.5 rounded-full bg-primary transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
          indicatorClassName,
        )}
        style={{ left: 0, width: 0 }}
      />
      {children}
    </div>
  )
}
