import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { driver, type Driver, type DriveStep } from 'driver.js'
import 'driver.js/dist/driver.css'
import '@/components/tour/guide.css'
import { hideTourPointer, showTourPointer } from '@/lib/tour/pointer'
import { SCREEN_TOURS } from '@/lib/tour/tours'
import type { TourEffect, TourStep } from '@/lib/tour/types'
import type { NavView } from '@/workbench/types'
import { TourContext, type TourContextValue } from './tour-context'

const COMPLETION_STORAGE_KEY = 'zapply:guide:completed:v1'

const EFFECT_CLASS: Record<TourEffect, string> = {
  pulse: 'zapply-guide-pulse',
  wiggle: 'zapply-guide-wiggle',
  bounce: 'zapply-guide-bounce',
  drag: 'zapply-guide-drag',
}

const ALL_EFFECT_CLASSES = Object.values(EFFECT_CLASS)

function readCompleted(): Record<string, string> {
  try {
    const raw = localStorage.getItem(COMPLETION_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function writeCompleted(map: Record<string, string>): void {
  try {
    localStorage.setItem(COMPLETION_STORAGE_KEY, JSON.stringify(map))
  } catch {
    /* ignore storage failures */
  }
}

function clearEffect(el?: Element | null): void {
  if (!el) return
  el.classList.remove(...ALL_EFFECT_CLASSES)
}

function clearAllEffects(): void {
  for (const cls of ALL_EFFECT_CLASSES) {
    document.querySelectorAll(`.${cls}`).forEach((el) => el.classList.remove(cls))
  }
}

function toDriveSteps(steps: TourStep[]): DriveStep[] {
  const result: DriveStep[] = []
  for (const step of steps) {
    if (step.selector) {
      const el = document.querySelector(step.selector)
      if (!el) continue

      const effectClass = EFFECT_CLASS[step.effect ?? 'pulse']
      const withPointer = step.pointer !== false
      const description = step.action
        ? `${step.description}<span class="zapply-guide-action">${step.action}</span>`
        : step.description

      result.push({
        element: step.selector,
        popover: {
          title: step.title,
          description,
          side: step.side,
          align: step.align,
        },
        onHighlightStarted: (element) => {
          if (element) element.classList.add(effectClass)
        },
        onHighlighted: (element) => {
          if (withPointer) showTourPointer(element, step.side)
        },
        onDeselected: (element) => {
          clearEffect(element)
          hideTourPointer()
        },
      })
    } else {
      result.push({
        popover: {
          title: step.title,
          description: step.description,
          side: step.side,
          align: step.align,
        },
        onHighlighted: () => hideTourPointer(),
      })
    }
  }
  return result
}

export function TourProvider({ view, children }: { view: NavView; children: ReactNode }) {
  const [isRunning, setIsRunning] = useState(false)
  const [completed, setCompleted] = useState<Record<string, string>>(() => readCompleted())
  const driverRef = useRef<Driver | null>(null)

  const activeTour = SCREEN_TOURS[view] ?? null

  const stop = useCallback(() => {
    if (driverRef.current) {
      driverRef.current.destroy()
      driverRef.current = null
    }
    hideTourPointer()
    clearAllEffects()
    setIsRunning(false)
  }, [])

  const markCompleted = useCallback((tourId: string) => {
    setCompleted((prev) => {
      const next = { ...prev, [tourId]: new Date().toISOString() }
      writeCompleted(next)
      return next
    })
  }, [])

  const start = useCallback(() => {
    if (!activeTour) return
    if (driverRef.current) {
      driverRef.current.destroy()
      driverRef.current = null
    }

    const steps = toDriveSteps(activeTour.steps)
    if (steps.length === 0) return

    const tourId = activeTour.id
    const instance = driver({
      showProgress: steps.length > 1,
      allowClose: true,
      disableActiveInteraction: false,
      overlayColor: '#0E1210',
      overlayOpacity: 0.52,
      stagePadding: 6,
      stageRadius: 10,
      popoverClass: 'zapply-guide-popover',
      progressText: '{{current}} / {{total}}',
      nextBtnText: 'Next',
      prevBtnText: 'Back',
      doneBtnText: 'Done',
      steps,
      onDestroyed: () => {
        driverRef.current = null
        hideTourPointer()
        clearAllEffects()
        setIsRunning(false)
        markCompleted(tourId)
      },
    })

    driverRef.current = instance
    setIsRunning(true)
    instance.drive()
  }, [activeTour, markCompleted])

  const toggle = useCallback(() => {
    if (isRunning) stop()
    else start()
  }, [isRunning, start, stop])

  useEffect(() => {
    return () => {
      if (driverRef.current) {
        driverRef.current.destroy()
        driverRef.current = null
      }
      hideTourPointer()
      clearAllEffects()
    }
  }, [view])

  const value = useMemo<TourContextValue>(
    () => ({
      activeTour,
      isRunning,
      isCompleted: activeTour ? Boolean(completed[activeTour.id]) : false,
      start,
      stop,
      toggle,
    }),
    [activeTour, isRunning, completed, start, stop, toggle],
  )

  return <TourContext.Provider value={value}>{children}</TourContext.Provider>
}
