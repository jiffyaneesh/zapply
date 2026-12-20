import { createContext, useContext } from 'react'
import type { ScreenTour } from '@/lib/tour/types'

export interface TourContextValue {
  activeTour: ScreenTour | null
  isRunning: boolean
  isCompleted: boolean
  start: () => void
  stop: () => void
  toggle: () => void
}

export const TourContext = createContext<TourContextValue | undefined>(undefined)

export function useTour(): TourContextValue {
  const ctx = useContext(TourContext)
  if (!ctx) {
    throw new Error('useTour must be used within a TourProvider')
  }
  return ctx
}
