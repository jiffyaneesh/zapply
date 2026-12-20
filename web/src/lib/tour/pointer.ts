import type { TourStepSide } from './types'

const POINTER_ID = 'zapply-guide-pointer'
const GAP = 14
const SIZE = 32

const ARROW_SVG = `
<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M12 4v14m0 0 6-6m-6 6-6-6" stroke="currentColor" stroke-width="2.25"
    stroke-linecap="round" stroke-linejoin="round" />
</svg>`

type PointDir = 'down' | 'up' | 'left' | 'right'

let pointerEl: HTMLDivElement | null = null
let bouncerEl: HTMLDivElement | null = null
let currentTarget: Element | null = null
let currentSide: TourStepSide | undefined
let listenersBound = false

function resolveDirection(side: TourStepSide | undefined): PointDir {
  switch (side) {
    case 'top':
      return 'up'
    case 'left':
      return 'left'
    case 'right':
      return 'right'
    case 'bottom':
    default:
      return 'down'
  }
}

function rotationFor(dir: PointDir): number {
  switch (dir) {
    case 'down':
      return 0
    case 'up':
      return 180
    case 'left':
      return 90
    case 'right':
      return -90
  }
}

function ensurePointer(): HTMLDivElement | null {
  if (typeof document === 'undefined') return null
  if (pointerEl) return pointerEl

  const el = document.createElement('div')
  el.id = POINTER_ID
  el.setAttribute('aria-hidden', 'true')

  const bouncer = document.createElement('div')
  bouncer.className = 'zapply-guide-pointer-bounce'
  bouncer.innerHTML = ARROW_SVG

  el.appendChild(bouncer)
  document.body.appendChild(el)

  pointerEl = el
  bouncerEl = bouncer
  return el
}

function position(): void {
  if (!pointerEl || !currentTarget) return
  const rect = currentTarget.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) {
    pointerEl.style.opacity = '0'
    return
  }

  const dir = resolveDirection(currentSide)
  let left = 0
  let top = 0

  switch (dir) {
    case 'down':
      left = rect.left + rect.width / 2 - SIZE / 2
      top = rect.top - GAP - SIZE
      break
    case 'up':
      left = rect.left + rect.width / 2 - SIZE / 2
      top = rect.bottom + GAP
      break
    case 'right':
      left = rect.left - GAP - SIZE
      top = rect.top + rect.height / 2 - SIZE / 2
      break
    case 'left':
      left = rect.right + GAP
      top = rect.top + rect.height / 2 - SIZE / 2
      break
  }

  left = Math.max(6, Math.min(left, window.innerWidth - SIZE - 6))
  top = Math.max(6, Math.min(top, window.innerHeight - SIZE - 6))

  pointerEl.style.left = `${left}px`
  pointerEl.style.top = `${top}px`
  pointerEl.style.opacity = '1'
  pointerEl.dataset.dir = dir
  if (bouncerEl) {
    const svg = bouncerEl.firstElementChild as HTMLElement | null
    if (svg) svg.style.transform = `rotate(${rotationFor(dir)}deg)`
  }
}

function onReflow(): void {
  requestAnimationFrame(position)
}

function bindListeners(): void {
  if (listenersBound || typeof window === 'undefined') return
  window.addEventListener('scroll', onReflow, true)
  window.addEventListener('resize', onReflow)
  listenersBound = true
}

function unbindListeners(): void {
  if (!listenersBound || typeof window === 'undefined') return
  window.removeEventListener('scroll', onReflow, true)
  window.removeEventListener('resize', onReflow)
  listenersBound = false
}

export function showTourPointer(
  target: Element | null | undefined,
  side: TourStepSide | undefined,
): void {
  try {
    if (!target) {
      hideTourPointer()
      return
    }
    const el = ensurePointer()
    if (!el) return
    currentTarget = target
    currentSide = side
    bindListeners()
    position()
  } catch {
    /* non-critical pointer */
  }
}

export function hideTourPointer(): void {
  try {
    unbindListeners()
    currentTarget = null
    currentSide = undefined
    if (pointerEl) {
      pointerEl.remove()
      pointerEl = null
      bouncerEl = null
    }
  } catch {
    /* ignore */
  }
}
