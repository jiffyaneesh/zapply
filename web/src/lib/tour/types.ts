import type { NavView } from '@/workbench/types'

export type TourStepSide = 'top' | 'right' | 'bottom' | 'left'
export type TourStepAlign = 'start' | 'center' | 'end'
export type TourEffect = 'pulse' | 'wiggle' | 'bounce' | 'drag'

export interface TourStep {
  id: string
  selector?: string
  title: string
  description: string
  side?: TourStepSide
  align?: TourStepAlign
  effect?: TourEffect
  pointer?: boolean
  action?: string
}

export interface ScreenTour {
  id: NavView
  label: string
  steps: TourStep[]
}
