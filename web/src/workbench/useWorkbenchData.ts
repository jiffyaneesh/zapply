import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  api,
  type Application,
  type ApplySession,
  type BatchSnapshot,
  type Health,
  type Job,
  type LlmSettings,
  type Profile,
  type Readiness,
  type Tailor,
  type TraceEntry,
} from '../api'
import type { ToastItem } from '../ui'
import { emptyProfile, type RoleSegment, type SortMode, type TailorMode } from './types'

const TIMELINE_KEY = 'zapply-timeline-open'
const SEGMENTS_KEY = 'zapply-role-segments'

function loadBool(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key)
    if (raw === 'true') return true
    if (raw === 'false') return false
  } catch {
    /* ignore */
  }
  return fallback
}

function loadSegments(): Record<number, RoleSegment> {
  try {
    const raw = localStorage.getItem(SEGMENTS_KEY)
    if (raw) return JSON.parse(raw) as Record<number, RoleSegment>
  } catch {
    /* ignore */
  }
  return {}
}

export function useWorkbenchData() {
  const [booted, setBooted] = useState(false)
  const [health, setHealth] = useState<Health | null>(null)
  const [llm, setLlm] = useState<LlmSettings | null>(null)
  const [readiness, setReadiness] = useState<Readiness | null>(null)
  const [profile, setProfile] = useState<Profile>(emptyProfile)
  const [jobs, setJobs] = useState<Job[]>([])
  const [apps, setApps] = useState<Application[]>([])
  const [tailors, setTailors] = useState<Tailor[]>([])
  const [applies, setApplies] = useState<ApplySession[]>([])
  const [traces, setTraces] = useState<TraceEntry[]>([])
  const [batch, setBatch] = useState<BatchSnapshot>({ state: 'idle' })

  const [q, setQ] = useState('')
  const [minScore, setMinScore] = useState(0)
  const [remoteOnly, setRemoteOnly] = useState(false)
  const [atsFilter, setAtsFilter] = useState('')
  const [sortBy, setSortBy] = useState<SortMode>('match')
  const [tailorMode, setTailorMode] = useState<TailorMode>('honest')
  const [passedIds, setPassedIds] = useState<Set<number>>(() => new Set())
  const [showPassed, setShowPassed] = useState(false)

  const [selectedJobId, setSelectedJobId] = useState<number | null>(null)
  const [timelineOpen, setTimelineOpenState] = useState<boolean>(() => loadBool(TIMELINE_KEY, true))
  const [roleSegments, setRoleSegments] = useState<Record<number, RoleSegment>>(loadSegments)

  const [busy, setBusy] = useState('')
  const [busyJobId, setBusyJobId] = useState<number | null>(null)
  const [completedJobId, setCompletedJobId] = useState<number | null>(null)
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const toastIdRef = useRef(1)

  const pushToast = useCallback((item: Omit<ToastItem, 'id'>) => {
    const id = toastIdRef.current++
    setToasts((prev) => [...prev.slice(-2), { ...item, id }])
  }, [])

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const setTimelineOpen = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setTimelineOpenState((prev) => {
      const value = typeof next === 'function' ? next(prev) : next
      try {
        localStorage.setItem(TIMELINE_KEY, String(value))
      } catch {
        /* ignore */
      }
      return value
    })
  }, [])

  const setRoleSegment = useCallback((jobId: number, segment: RoleSegment) => {
    setRoleSegments((prev) => {
      const next = { ...prev, [jobId]: segment }
      try {
        localStorage.setItem(SEGMENTS_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }, [])

  const refreshHealth = useCallback(async () => {
    const [h, r, settings] = await Promise.all([api.health(), api.readiness(), api.getLlmSettings()])
    setHealth(h)
    setReadiness(r)
    setLlm(settings)
  }, [])

  const refreshJobs = useCallback(async () => {
    const data = await api.jobs({
      q: q || undefined,
      min_score: minScore > 0 ? minScore : undefined,
      ats: atsFilter || undefined,
    })
    setJobs(data.items)
  }, [q, minScore, atsFilter])

  const refreshApps = useCallback(async () => {
    setApps(await api.applications())
  }, [])

  const refreshTailors = useCallback(async () => {
    setTailors(await api.tailors())
  }, [])

  const refreshApplies = useCallback(async () => {
    setApplies(await api.applies())
    try {
      setBatch(await api.currentBatch())
    } catch {
      /* ignore */
    }
  }, [])

  const refreshTraces = useCallback(async () => {
    try {
      setTraces(await api.traces({ limit: 120 }))
    } catch {
      /* ignore */
    }
  }, [])

  const refreshAll = useCallback(async () => {
    await Promise.all([
      refreshHealth(),
      refreshJobs(),
      refreshApps(),
      refreshTailors(),
      refreshApplies(),
      refreshTraces(),
    ])
  }, [refreshHealth, refreshJobs, refreshApps, refreshTailors, refreshApplies, refreshTraces])

  useEffect(() => {
    ;(async () => {
      try {
        await Promise.all([refreshAll(), api.getProfile().then(setProfile)])
      } catch (e) {
        pushToast({ text: String(e), error: true })
      } finally {
        setBooted(true)
      }
    })()
  }, [refreshAll, pushToast])

  const run = useCallback(
    async (label: string, fn: () => Promise<string | void>, jobId?: number) => {
      setBusy(label)
      setBusyJobId(jobId ?? null)
      try {
        const message = await fn()
        if (message) pushToast({ text: message })
        if (jobId != null) setCompletedJobId(jobId)
        await refreshAll()
      } catch (e) {
        pushToast({ text: String(e), error: true, traceJobId: jobId })
        await refreshTraces()
      } finally {
        setBusy('')
        setBusyJobId(null)
      }
    },
    [pushToast, refreshAll, refreshTraces],
  )

  const visibleJobs = useMemo(() => {
    const filtered = jobs.filter((j) => {
      if (remoteOnly && !j.remote) return false
      if (!showPassed && passedIds.has(j.id)) return false
      return true
    })
    if (sortBy === 'company') {
      return [...filtered].sort((a, b) => a.company.localeCompare(b.company))
    }
    return [...filtered].sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
  }, [jobs, remoteOnly, showPassed, passedIds, sortBy])

  const selectedJob = useMemo(
    () => visibleJobs.find((j) => j.id === selectedJobId) || visibleJobs[0] || null,
    [visibleJobs, selectedJobId],
  )

  const tailorsByJobId = useMemo(() => new Map(tailors.map((t) => [t.job_id, t])), [tailors])
  const appliesByJobId = useMemo(() => new Map(applies.map((a) => [a.job_id, a])), [applies])
  const appsByJobId = useMemo(() => new Map(apps.map((a) => [a.job_id, a])), [apps])

  const handlePass = useCallback(
    (job: Job) => {
      const idx = visibleJobs.findIndex((j) => j.id === job.id)
      const next = visibleJobs[idx + 1] || visibleJobs[idx - 1] || null
      if (next && next.id !== job.id) setSelectedJobId(next.id)
      setPassedIds((prev) => new Set(prev).add(job.id))
      pushToast({ text: `Passed on ${job.company} — ${job.title}`, undoJobId: job.id })
    },
    [visibleJobs, pushToast],
  )

  const undoPass = useCallback((jobId: number) => {
    setPassedIds((prev) => {
      const next = new Set(prev)
      next.delete(jobId)
      return next
    })
    setSelectedJobId(jobId)
  }, [])

  const isJobActive = Boolean(busy) || batch.state === 'running'

  useEffect(() => {
    if (!isJobActive) return
    const timer = window.setInterval(() => {
      void refreshTraces()
    }, 1500)
    return () => window.clearInterval(timer)
  }, [isJobActive, refreshTraces])

  return {
    booted,
    health,
    llm,
    readiness,
    profile,
    setProfile,
    jobs,
    visibleJobs,
    selectedJob,
    selectedJobId,
    setSelectedJobId,
    apps,
    appsByJobId,
    tailors,
    tailorsByJobId,
    applies,
    appliesByJobId,
    traces,
    batch,
    q,
    setQ,
    minScore,
    setMinScore,
    remoteOnly,
    setRemoteOnly,
    atsFilter,
    setAtsFilter,
    sortBy,
    setSortBy,
    tailorMode,
    setTailorMode,
    passedIds,
    showPassed,
    setShowPassed,
    timelineOpen,
    setTimelineOpen,
    roleSegments,
    setRoleSegment,
    busy,
    busyJobId,
    completedJobId,
    isJobActive,
    toasts,
    pushToast,
    dismissToast,
    run,
    handlePass,
    undoPass,
    refreshAll,
    refreshHealth,
    refreshJobs,
    refreshApplies,
    refreshTraces,
  }
}
