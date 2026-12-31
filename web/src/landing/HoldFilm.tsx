import { lazy, Suspense, useEffect, useRef, useState } from 'react'

const DeskScene = lazy(() => import('./DeskScene').then((module) => ({ default: module.DeskScene })))

const FILM_SRC = '/landing/hold-current.mp4'
const AUTHORED_SECONDS = 15
const PROBE_TIMEOUT_MS = 4000
const SEEK_EPSILON = 0.04

const CHAPTERS = [
  { id: 'hero', start: 0, end: 3 },
  { id: 'loop', start: 3, end: 6 },
  { id: 'desk', start: 6, end: 9 },
  { id: 'gate', start: 9, end: 12 },
  { id: 'keys', start: 12, end: 14 },
  { id: 'close', start: 14, end: 15 },
] as const

type FilmMode = 'probe' | 'film' | 'scene'

type HoldFilmProps = {
  reduced: boolean
}

type ChapterRange = {
  start: number
  end: number
  top: number
  bottom: number
}

function chapterRanges(): ChapterRange[] {
  const ranges: ChapterRange[] = []
  for (const chapter of CHAPTERS) {
    const node = document.getElementById(chapter.id)
    if (!node) continue
    const top = node.getBoundingClientRect().top + window.scrollY
    ranges.push({
      start: chapter.start,
      end: chapter.end,
      top,
      bottom: top + node.offsetHeight,
    })
  }
  return ranges
}

function filmTime(duration: number): number {
  const scale = duration / AUTHORED_SECONDS
  const marker = window.scrollY + window.innerHeight * 0.42
  const ranges = chapterRanges()
  if (ranges.length === 0) return 0

  const first = ranges[0]
  if (marker <= first.top) return first.start * scale

  const last = ranges[ranges.length - 1]
  if (marker >= last.bottom) return Math.min(duration - SEEK_EPSILON, last.end * scale)

  for (let index = 0; index < ranges.length; index += 1) {
    const range = ranges[index]
    if (marker >= range.top && marker <= range.bottom) {
      const local = (marker - range.top) / Math.max(range.bottom - range.top, 1)
      return (range.start + (range.end - range.start) * local) * scale
    }
    const next = ranges[index + 1]
    if (next && marker > range.bottom && marker < next.top) {
      const local = (marker - range.bottom) / Math.max(next.top - range.bottom, 1)
      return (range.end + (next.start - range.end) * local) * scale
    }
  }

  return Math.min(duration - SEEK_EPSILON, last.end * scale)
}

function SceneFallback({ reduced }: HoldFilmProps) {
  return (
    <Suspense fallback={<img className="lp-gl-fallback" src="/landing/code.jpg" alt="" />}>
      <DeskScene reduced={reduced} />
    </Suspense>
  )
}

export function HoldFilm({ reduced }: HoldFilmProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [mode, setMode] = useState<FilmMode>('probe')

  useEffect(() => {
    let cancelled = false
    let settled = false
    let timer = 0
    const probe = document.createElement('video')
    probe.preload = 'metadata'
    probe.muted = true
    probe.playsInline = true

    const settle = (next: FilmMode) => {
      if (cancelled || settled) return
      settled = true
      window.clearTimeout(timer)
      setMode(next)
    }
    const fail = () => settle('scene')
    const ready = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) settle('film')
      else fail()
    }

    probe.addEventListener('loadedmetadata', ready)
    probe.addEventListener('error', fail)
    timer = window.setTimeout(fail, PROBE_TIMEOUT_MS)
    probe.src = FILM_SRC

    return () => {
      cancelled = true
      window.clearTimeout(timer)
      probe.removeEventListener('loadedmetadata', ready)
      probe.removeEventListener('error', fail)
      probe.removeAttribute('src')
      probe.load()
    }
  }, [])

  useEffect(() => {
    if (mode !== 'film') return
    const video = videoRef.current
    if (!video) return

    video.pause()
    let frame = 0

    const scrub = () => {
      const duration = video.duration
      if (!document.hidden && Number.isFinite(duration) && duration > 0) {
        const target = reduced
          ? Math.max(0, duration - SEEK_EPSILON)
          : Math.min(duration - SEEK_EPSILON, Math.max(0, filmTime(duration)))
        if (!video.seeking && Math.abs(video.currentTime - target) > SEEK_EPSILON) {
          video.currentTime = target
        }
      }
      frame = window.requestAnimationFrame(scrub)
    }

    frame = window.requestAnimationFrame(scrub)
    return () => window.cancelAnimationFrame(frame)
  }, [mode, reduced])

  if (mode !== 'film') {
    return <SceneFallback reduced={reduced} />
  }

  return (
    <video
      ref={videoRef}
      className="lp-film"
      src={FILM_SRC}
      muted
      playsInline
      preload="auto"
      aria-hidden="true"
      tabIndex={-1}
    />
  )
}
