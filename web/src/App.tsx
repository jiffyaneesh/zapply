import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Command,
  Compass,
  ExternalLink,
  FileCheck2,
  FileText,
  Image,
  Kanban,
  LayoutGrid,
  Moon,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  UserRound,
  X,
  Zap,
} from 'lucide-react'
import {
  api,
  type Application,
  type ApplySession,
  type BatchSnapshot,
  type Health,
  type Job,
  type Profile,
  type Readiness,
  type Tailor,
  type TraceEntry,
} from './api'
import BatchPanel from './BatchPanel'
import AgentOrb, { agentStateFromStatus } from './components/AgentOrb'
import AgentRail from './components/AgentRail'
import CommandPalette from './components/CommandPalette'
import { CleanJobCard, CompanyAvatar, JobInspector } from './components/JobCard'
import ProfileEditor from './components/ProfileEditor'
import TraceTimeline from './components/TraceTimeline'
import './index.css'

type Tab = 'discover' | 'apply' | 'review' | 'tracker' | 'profile'
type JobsViewMode = 'split' | 'cards'
type SortMode = 'match' | 'company'
type TrackerFilter = 'all' | 'ready' | 'needs_input' | 'submitted'

const PAGE_SIZE = 9
const ATS_LIST = ['greenhouse', 'lever', 'ashby'] as const

const TAB_META: Record<Tab, { label: string; title: string; icon: typeof Compass }> = {
  discover: { label: 'Jobs', title: 'Jobs Triage', icon: Compass },
  apply: { label: 'Apply', title: 'Approvals & Apply', icon: Send },
  review: { label: 'Review', title: 'Resume Review', icon: FileCheck2 },
  tracker: { label: 'Tracker', title: 'Pipeline Tracker', icon: Kanban },
  profile: { label: 'Profile', title: 'Profile & Defaults', icon: UserRound },
}

function statusTagClass(status?: string | null): string {
  if (!status) return ''
  if (['approved', 'submitted', 'ready_submit', 'strong', 'done'].includes(status)) return 'tag-green'
  if (['possible', 'needs_input', 'needs_review', 'unconfirmed', 'pending'].includes(status)) return 'tag-amber'
  if (['filling', 'tailoring', 'submitting', 'running'].includes(status)) return 'tag-blue'
  if (['failed', 'error', 'rejected', 'aborted'].includes(status)) return 'tag-red'
  return ''
}

function scoreTone(score: number | null): 'strong' | 'possible' | 'low' | 'none' {
  if (score == null) return 'none'
  if (score >= 75) return 'strong'
  if (score >= 55) return 'possible'
  return 'low'
}

const emptyProfile = (): Profile => ({
  personal: {
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    city: '',
    state: '',
    country: 'United States',
    linkedin_url: '',
    github_url: '',
    website: '',
    address: '',
    zip_code: '',
    current_company: '',
    current_title: '',
    referral_source: '',
    earliest_start: '',
    portfolio_password: 'N/A',
    open_to_hybrid_office: null,
  },
  headline: '',
  summary: '',
  skills: [],
  work_experience: [],
  education: [],
  preferences: {
    titles: [],
    locations: [],
    remote_ok: true,
    min_salary: null,
    work_authorized_us: true,
    needs_sponsorship: false,
    keywords_include: [],
    keywords_exclude: [],
    min_match_score: 60,
  },
  writing_style: {
    cover_letter_policy: 'auto',
    tone: 'Direct, crisp, technical',
    length: 'short',
    structure: 'Hook -> 2 concrete proof points -> Why this team -> Clean close',
    themes: [],
    avoid_phrases: ['passionate about', 'thrilled to apply', 'synergy', 'hit the ground running'],
    custom_instructions: '',
    sample_letter: '',
  },
  cv_style: {
    template: 'modern',
    font: 'helvetica',
    accent_color: 'slate',
    density: 'balanced',
    bullet_style: 'Action verb + measurable outcome + tech stack',
    max_bullets_per_role: 4,
    section_order: ['summary', 'experience', 'skills', 'education'],
    custom_instructions: '',
  },
  answer_bank: {},
  raw_resume_text: '',
})

function formatDiffVal(v: unknown): string {
  if (v == null) return '—'
  if (Array.isArray(v)) return v.map(String).join(', ')
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

export default function App() {
  const [booted, setBooted] = useState(false)
  const [tab, setTab] = useState<Tab>('discover')
  const [jobsView, setJobsView] = useState<JobsViewMode>('split')
  const [sortBy, setSortBy] = useState<SortMode>('match')
  const [page, setPage] = useState(1)
  const [trackerFilter, setTrackerFilter] = useState<TrackerFilter>('all')
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const [bannerDismissed, setBannerDismissed] = useState(false)
  const [supOpen, setSupOpen] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false)

  const [health, setHealth] = useState<Health | null>(null)
  const [readiness, setReadiness] = useState<Readiness | null>(null)
  const [profile, setProfile] = useState<Profile>(emptyProfile())
  const [jobs, setJobs] = useState<Job[]>([])
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null)
  const [apps, setApps] = useState<Application[]>([])
  const [tailors, setTailors] = useState<Tailor[]>([])
  const [selectedTailor, setSelectedTailor] = useState<Tailor | null>(null)
  const [coverEdits, setCoverEdits] = useState<Record<number, string>>({})
  const [applies, setAppliesList] = useState<ApplySession[]>([])
  const [selectedApply, setSelectedApply] = useState<ApplySession | null>(null)
  const [traces, setTraces] = useState<TraceEntry[]>([])
  const [batch, setBatch] = useState<BatchSnapshot>({ state: 'idle' })

  const [answerDraft, setAnswerDraft] = useState<Record<string, string>>({})
  const [tailorMode, setTailorMode] = useState<'off' | 'honest' | 'aggressive'>('honest')
  const [q, setQ] = useState('')
  const [minScore, setMinScore] = useState(0)
  const [remoteOnly, setRemoteOnly] = useState(false)
  const [atsFilter, setAtsFilter] = useState<string>('')
  const [passedIds, setPassedIds] = useState<Set<number>>(() => new Set())
  const [showPassed, setShowPassed] = useState(false)

  const [busy, setBusy] = useState('')
  const [busyJobId, setBusyJobId] = useState<number | null>(null)
  const [toast, setToast] = useState<{ text: string; danger?: boolean; undoJobId?: number } | null>(null)

  const toggleTheme = useCallback(() => {
    setDark((prev) => {
      const next = !prev
      document.documentElement.classList.toggle('dark', next)
      try {
        localStorage.setItem('zapply-theme', next ? 'dark' : 'light')
      } catch {
        /* ignore storage errors */
      }
      return next
    })
  }, [])

  const refreshHealth = useCallback(async () => {
    setHealth(await api.health())
    setReadiness(await api.readiness())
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
    const rows = await api.tailors()
    setTailors(rows)
    setSelectedTailor((prev) => {
      if (!prev) return rows[0] || null
      return rows.find((t) => t.job_id === prev.job_id) || rows[0] || null
    })
  }, [])

  const refreshApplies = useCallback(async () => {
    const rows = await api.applies()
    setAppliesList(rows)
    setSelectedApply((prev) => {
      if (!prev) return rows[0] || null
      return rows.find((a) => a.job_id === prev.job_id) || rows[0] || null
    })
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

  const coverDraft = selectedTailor
    ? (coverEdits[selectedTailor.job_id] ?? selectedTailor.cover_letter ?? '')
    : ''

  useEffect(() => {
    ;(async () => {
      try {
        await Promise.all([
          refreshHealth(),
          api.getProfile().then(setProfile),
          refreshJobs(),
          refreshApps(),
          refreshTailors(),
          refreshApplies(),
          refreshTraces(),
        ])
      } catch (e) {
        setToast({ text: String(e), danger: true })
      } finally {
        setBooted(true)
      }
    })()
  }, [refreshHealth, refreshJobs, refreshApps, refreshTailors, refreshApplies, refreshTraces])

  const run = useCallback(
    async (label: string, fn: () => Promise<unknown>, jobId?: number) => {
      setBusy(label)
      setBusyJobId(jobId ?? null)
      setToast(null)
      try {
        const result = await fn()
        setToast({ text: typeof result === 'string' ? result : JSON.stringify(result) })
        await Promise.all([
          refreshHealth(),
          refreshJobs(),
          refreshApps(),
          refreshTailors(),
          refreshApplies(),
          refreshTraces(),
        ])
      } catch (e) {
        setToast({ text: String(e), danger: true })
        await refreshTraces()
      } finally {
        setBusy('')
        setBusyJobId(null)
      }
    },
    [refreshHealth, refreshJobs, refreshApps, refreshTailors, refreshApplies, refreshTraces],
  )

  const handleCrawl = useCallback(
    () =>
      run('crawl', async () => {
        const r = await api.crawl()
        return `Crawled ${r.companies} boards → ${r.jobs_upserted} jobs`
      }),
    [run],
  )

  const handleScore = useCallback(
    () =>
      run('score', async () => {
        const r = await api.score(40)
        return `Scored ${r.scored} roles`
      }),
    [run],
  )

  const handleTailor = useCallback(
    (job: Job) =>
      run(
        'tailoring',
        async () => {
          const t = await api.tailor(job.id, tailorMode)
          setTab('review')
          setSelectedTailor(t)
          setMobileInspectorOpen(false)
          return `Tailored resume for ${job.company}`
        },
        job.id,
      ),
    [run, tailorMode],
  )

  const handlePrep = useCallback(
    (job: Job) =>
      run(
        'prepping',
        async () => {
          const r = await api.prep(job.id, tailorMode)
          setTab('apply')
          setSelectedApply(r.apply)
          setMobileInspectorOpen(false)
          return `Prepped ${job.company} → ${r.apply.status}`
        },
        job.id,
      ),
    [run, tailorMode],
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

  const handlePass = useCallback(
    (job: Job) => {
      const idx = visibleJobs.findIndex((j) => j.id === job.id)
      const nextJob = visibleJobs[idx + 1] || visibleJobs[idx - 1] || null
      if (nextJob && nextJob.id !== job.id) setSelectedJobId(nextJob.id)
      setPassedIds((prev) => new Set(prev).add(job.id))
      setToast({ text: `Passed on ${job.company} — ${job.title}`, undoJobId: job.id })
    },
    [visibleJobs],
  )

  const tailorsByJobId = useMemo(() => new Map(tailors.map((t) => [t.job_id, t])), [tailors])
  const appliesByJobId = useMemo(() => new Map(applies.map((a) => [a.job_id, a])), [applies])

  // Global Cmd/Ctrl+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Keyboard triage in Jobs Split view (Linear / Superhuman ergonomics)
  useEffect(() => {
    if (tab !== 'discover' || jobsView !== 'split' || cmdOpen || visibleJobs.length === 0) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      const currentIdx = selectedJob ? visibleJobs.findIndex((j) => j.id === selectedJob.id) : 0
      const key = e.key.toLowerCase()

      if (key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault()
        const next = visibleJobs[Math.min(visibleJobs.length - 1, currentIdx + 1)]
        if (next) setSelectedJobId(next.id)
      } else if (key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault()
        const prev = visibleJobs[Math.max(0, currentIdx - 1)]
        if (prev) setSelectedJobId(prev.id)
      } else if (key === 'e' && selectedJob && readiness?.ready && !busy) {
        e.preventDefault()
        handlePrep(selectedJob)
      } else if (key === 't' && selectedJob && !busy) {
        e.preventDefault()
        handleTailor(selectedJob)
      } else if (key === 'x' && selectedJob && !busy) {
        e.preventDefault()
        handlePass(selectedJob)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tab, jobsView, cmdOpen, visibleJobs, selectedJob, readiness?.ready, busy, handlePrep, handleTailor, handlePass])

  const totalPages = Math.max(1, Math.ceil(visibleJobs.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedJobs = visibleJobs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const activeFilterCount =
    (remoteOnly ? 1 : 0) + (minScore > 0 ? 1 : 0) + (atsFilter ? 1 : 0) + (q.trim() ? 1 : 0)

  const readyToSubmitCount = applies.filter((a) => a.status === 'ready_submit').length
  const needsInputCount = applies.filter((a) => ['needs_input', 'unconfirmed'].includes(a.status)).length
  const pendingTailorCount = tailors.filter((t) => t.status === 'needs_review').length
  const attentionCount = readyToSubmitCount + needsInputCount + pendingTailorCount
  const busyJob = jobs.find((j) => j.id === busyJobId) || null
  const isBatchRunning = batch.state === 'running'

  const filteredApps = useMemo(() => {
    if (trackerFilter === 'all') return apps
    if (trackerFilter === 'ready') return apps.filter((a) => a.status === 'ready_submit')
    if (trackerFilter === 'needs_input') return apps.filter((a) => ['needs_input', 'unconfirmed'].includes(a.status))
    return apps.filter((a) => a.status === 'submitted')
  }, [apps, trackerFilter])

  const topbarStat = useMemo(() => {
    if (tab === 'discover') {
      const scoredCount = jobs.filter((j) => j.score != null).length
      return `${health?.jobs ?? jobs.length} roles · ${scoredCount} scored`
    }
    if (tab === 'apply') return `${applies.length} sessions · ${readyToSubmitCount} ready`
    if (tab === 'review') return `${tailors.length} drafts · ${pendingTailorCount} pending`
    if (tab === 'tracker') return `${apps.length} tracked`
    return readiness?.ready ? 'Ready to auto-fill' : `${readiness?.blocking.length ?? 0} blocking`
  }, [tab, health?.jobs, jobs, applies.length, readyToSubmitCount, tailors.length, pendingTailorCount, apps.length, readiness])

  const clearFilters = () => {
    setQ('')
    setMinScore(0)
    setRemoteOnly(false)
    setAtsFilter('')
    setPage(1)
  }

  if (!booted) {
    return (
      <div className="splash-screen">
        <div className="splash-inner">
          <div className="splash-brand">
            <div className="brand-mark">
              <Zap size={16} />
            </div>
            <span>Zapply</span>
          </div>
          <div className="splash-spinner" />
          <span className="splash-label">Loading workbench…</span>
        </div>
      </div>
    )
  }

  const railTabs: { id: Tab; badge?: number; alert?: boolean }[] = [
    { id: 'discover' },
    { id: 'apply', badge: needsInputCount + readyToSubmitCount || applies.length, alert: needsInputCount > 0 },
    { id: 'review', badge: pendingTailorCount || tailors.length },
    { id: 'tracker', badge: apps.length },
    { id: 'profile', badge: readiness && !readiness.ready ? readiness.blocking.length : 0, alert: !!readiness && !readiness.ready },
  ]

  return (
    <div className="workbench-shell">
      {/* Slim Left Icon Rail (bottom tab bar on mobile) */}
      <aside className="icon-rail" aria-label="Workspace navigation">
        <div className="brand-mark" title="Zapply">
          <Zap size={16} />
        </div>

        <nav className="rail-nav">
          {railTabs.map(({ id, badge, alert }) => {
            const meta = TAB_META[id]
            const Icon = meta.icon
            return (
              <button
                key={id}
                className={`rail-btn ${tab === id ? 'active' : ''}`}
                onClick={() => {
                  setTab(id)
                  setMobileInspectorOpen(false)
                }}
                title={meta.title}
                aria-label={meta.title}
                aria-current={tab === id ? 'page' : undefined}
              >
                <Icon size={18} />
                <span className="rail-btn-label">{meta.label}</span>
                {!!badge && badge > 0 && (
                  <span className={`rail-badge ${alert ? 'alert' : ''}`}>{badge > 99 ? '99' : badge}</span>
                )}
              </button>
            )
          })}
        </nav>

        <div className="rail-foot">
          <button
            className="rail-btn"
            onClick={() => setCmdOpen(true)}
            title="Command palette (⌘K)"
            aria-label="Open command palette"
          >
            <Command size={17} />
          </button>
          <button
            className="rail-btn"
            onClick={toggleTheme}
            title={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {dark ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </aside>

      <div className="workbench-body">
        {/* Compact Unified Topbar */}
        <header className="workbench-topbar">
          <div className="topbar-left">
            <h1 className="topbar-title">{TAB_META[tab].title}</h1>
            <span className="topbar-stat">{topbarStat}</span>
          </div>

          <button className="cmd-trigger" onClick={() => setCmdOpen(true)} aria-label="Open command palette">
            <Search size={14} />
            <span>Search roles or commands…</span>
            <kbd className="kbd">⌘K</kbd>
          </button>

          <div className="topbar-right">
            <button
              className={`sup-toggle ${supOpen ? 'open' : ''}`}
              onClick={() => setSupOpen((o) => !o)}
              aria-expanded={supOpen}
              aria-label="Toggle agent supervision drawer"
            >
              <span
                className={`live-dot ${busy || isBatchRunning ? 'busy' : attentionCount > 0 ? 'warn' : ''}`}
                aria-hidden="true"
              />
              <span>
                {busy
                  ? `${busy}…`
                  : isBatchRunning
                    ? `Batch ${batch.done}/${batch.total}`
                    : 'Agent idle'}
              </span>
              {attentionCount > 0 && <span className="sup-pill-count">{attentionCount}</span>}
            </button>
          </div>
        </header>

        <div className="workbench-workspace">
          <main className="workbench-stage">
            {!bannerDismissed && readiness && !readiness.ready && tab !== 'profile' && (
              <div className="readiness-strip">
                <div className="readiness-strip-left">
                  <AlertCircle size={15} />
                  <span>
                    Missing <strong>{readiness.blocking.join(', ')}</strong> — complete Profile to unlock auto-fill.
                  </span>
                </div>
                <div className="actions">
                  <button className="btn sm primary" onClick={() => setTab('profile')}>
                    Complete profile
                  </button>
                  <button
                    className="icon-btn"
                    onClick={() => setBannerDismissed(true)}
                    aria-label="Dismiss readiness notice"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            )}

            {/* ── TAB 1: JOBS TRIAGE (Master-Detail Split + Warm Slate Cards) ── */}
            {tab === 'discover' && jobsView === 'split' && (
              <div className="triage-split">
                <section className="queue-pane" aria-label="Role queue">
                  <div className="queue-controls">
                    <div className="queue-search">
                      <Search size={14} />
                      <input
                        placeholder="Filter title, company, location…"
                        value={q}
                        onChange={(e) => {
                          setQ(e.target.value)
                          setPage(1)
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && refreshJobs()}
                      />
                    </div>

                    <div className="queue-filters">
                      <button
                        className={`chip-pill ${remoteOnly ? 'active' : ''}`}
                        onClick={() => {
                          setRemoteOnly((r) => !r)
                          setPage(1)
                        }}
                      >
                        Remote
                      </button>
                      <button
                        className={`chip-pill ${minScore === 60 ? 'active' : ''}`}
                        onClick={() => {
                          setMinScore((s) => (s === 60 ? 0 : 60))
                          setPage(1)
                        }}
                      >
                        ≥ 60
                      </button>
                      <button
                        className={`chip-pill ${minScore === 75 ? 'active' : ''}`}
                        onClick={() => {
                          setMinScore((s) => (s === 75 ? 0 : 75))
                          setPage(1)
                        }}
                      >
                        ≥ 75
                      </button>
                      {ATS_LIST.map((ats) => (
                        <button
                          key={ats}
                          className={`chip-pill ${atsFilter === ats ? 'active' : ''}`}
                          onClick={() => {
                            setAtsFilter((cur) => (cur === ats ? '' : ats))
                            setPage(1)
                          }}
                          style={{ textTransform: 'capitalize' }}
                        >
                          {ats}
                        </button>
                      ))}
                      <button
                        className="chip-pill"
                        onClick={() =>
                          setTailorMode((m) => (m === 'honest' ? 'aggressive' : m === 'aggressive' ? 'off' : 'honest'))
                        }
                        title="Cycle resume tailoring mode"
                      >
                        Tailor: {tailorMode}
                      </button>
                      {passedIds.size > 0 && (
                        <button
                          className={`chip-pill ${showPassed ? 'active' : ''}`}
                          onClick={() => setShowPassed((s) => !s)}
                        >
                          Passed ({passedIds.size})
                        </button>
                      )}
                      {activeFilterCount > 0 && (
                        <button className="chip-pill" onClick={clearFilters}>
                          Clear <X size={11} />
                        </button>
                      )}
                    </div>

                    <div className="queue-toolbar-row">
                      <div className="actions" style={{ gap: '0.35rem' }}>
                        <span className="queue-count">{visibleJobs.length} roles</span>
                        <select
                          className="inline-select"
                          value={sortBy}
                          onChange={(e) => setSortBy(e.target.value as SortMode)}
                          aria-label="Sort roles"
                        >
                          <option value="match">Best match</option>
                          <option value="company">Company A–Z</option>
                        </select>
                      </div>

                      <div className="actions" style={{ gap: '0.3rem' }}>
                        <div className="view-switcher" role="group" aria-label="View mode">
                          <button
                            className={`view-btn ${jobsView === 'split' ? 'active' : ''}`}
                            onClick={() => setJobsView('split')}
                            title="Split triage view"
                          >
                            <Columns2 size={13} />
                          </button>
                          <button
                            className="view-btn"
                            onClick={() => setJobsView('cards')}
                            title="Card grid view"
                          >
                            <LayoutGrid size={13} />
                          </button>
                        </div>
                        <button
                          className="icon-btn"
                          disabled={!!busy}
                          onClick={handleCrawl}
                          title="Crawl public boards"
                          aria-label="Crawl boards"
                        >
                          <RefreshCw size={14} className={busy === 'crawl' ? 'orb-spin' : ''} />
                        </button>
                        <button
                          className="btn sm primary"
                          disabled={!!busy}
                          onClick={handleScore}
                          title="Score next 40 matches"
                        >
                          <Sparkles size={12} />
                          {busy === 'score' ? 'Scoring…' : 'Score'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="queue-list" role="listbox" aria-label="Job queue">
                    {visibleJobs.length === 0 ? (
                      <div className="empty-state" style={{ margin: '0.5rem' }}>
                        No roles match. Clear filters or click <strong>Crawl</strong>.
                      </div>
                    ) : (
                      visibleJobs.map((job) => {
                        const isSelected = selectedJob?.id === job.id
                        const isWorking = busyJobId === job.id
                        const linkedApply = appliesByJobId.get(job.id)
                        const linkedTailor = tailorsByJobId.get(job.id)
                        const tone = scoreTone(job.score)
                        return (
                          <button
                            key={job.id}
                            role="option"
                            aria-selected={isSelected}
                            className={`queue-item ${isSelected ? 'selected' : ''} ${isWorking ? 'working' : ''}`}
                            onClick={() => {
                              setSelectedJobId(job.id)
                              setMobileInspectorOpen(true)
                            }}
                          >
                            <div className="queue-item-top">
                              <CompanyAvatar company={job.company} size={22} />
                              <span className="queue-item-company">{job.company}</span>
                              <span className={`score-pill ${tone}`}>
                                {job.score == null ? 'New' : `${job.score}%`}
                              </span>
                            </div>
                            <span className="queue-item-title">{job.title}</span>
                            <div className="queue-item-foot">
                              <span className="queue-item-loc">{job.location || 'Location flexible'}</span>
                              {job.remote && <span className="tag tag-purple">Remote</span>}
                              <span className="tag tag-teal">{job.ats}</span>
                              {linkedApply && (
                                <span className={`tag ${statusTagClass(linkedApply.status)}`}>
                                  {linkedApply.status === 'ready_submit' ? 'Filled' : linkedApply.status}
                                </span>
                              )}
                              {!linkedApply && linkedTailor && <span className="tag tag-blue">Tailored</span>}
                            </div>
                          </button>
                        )
                      })
                    )}
                  </div>
                </section>

                <section
                  className={`inspector-pane ${mobileInspectorOpen ? 'mobile-open' : ''}`}
                  aria-label="Role inspector"
                >
                  <JobInspector
                    job={selectedJob}
                    tailor={selectedJob ? tailorsByJobId.get(selectedJob.id) : undefined}
                    applySession={selectedJob ? appliesByJobId.get(selectedJob.id) : undefined}
                    traces={selectedJob ? traces.filter((t) => t.job_id === selectedJob.id) : []}
                    working={!!selectedJob && busyJobId === selectedJob.id}
                    busy={busy}
                    canPrep={!!readiness?.ready}
                    tailorMode={tailorMode}
                    onTailor={handleTailor}
                    onPrep={handlePrep}
                    onPass={handlePass}
                    onOpenReview={(t) => {
                      setSelectedTailor(t)
                      setTab('review')
                    }}
                    onOpenApply={(a) => {
                      setSelectedApply(a)
                      setTab('apply')
                    }}
                    onCloseMobile={() => setMobileInspectorOpen(false)}
                  />
                </section>
              </div>
            )}

            {tab === 'discover' && jobsView === 'cards' && (
              <div className="scroll-stage">
                <div className="stage-container">
                  <div className="cards-toolbar">
                    <div className="cards-toolbar-top">
                      <div className="queue-search" style={{ flex: 1, minWidth: '14rem' }}>
                        <Search size={14} />
                        <input
                          placeholder="Search title, company, or location…"
                          value={q}
                          onChange={(e) => {
                            setQ(e.target.value)
                            setPage(1)
                          }}
                          onKeyDown={(e) => e.key === 'Enter' && refreshJobs()}
                        />
                      </div>

                      <select
                        className="inline-select"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as SortMode)}
                        aria-label="Sort roles"
                      >
                        <option value="match">Sort: Best match</option>
                        <option value="company">Sort: Company A–Z</option>
                      </select>

                      <div className="view-switcher" role="group" aria-label="View mode">
                        <button className="view-btn" onClick={() => setJobsView('split')}>
                          <Columns2 size={13} />
                          Split
                        </button>
                        <button className="view-btn active" onClick={() => setJobsView('cards')}>
                          <LayoutGrid size={13} />
                          Cards
                        </button>
                      </div>

                      <button className="btn sm" disabled={!!busy} onClick={handleCrawl}>
                        <RefreshCw size={13} className={busy === 'crawl' ? 'orb-spin' : ''} />
                        {busy === 'crawl' ? 'Crawling…' : 'Crawl'}
                      </button>
                      <button className="btn sm primary" disabled={!!busy} onClick={handleScore}>
                        <Sparkles size={13} />
                        {busy === 'score' ? 'Scoring…' : 'Score matches'}
                      </button>
                    </div>

                    <div className="queue-filters">
                      <button
                        className={`chip-pill ${remoteOnly ? 'active' : ''}`}
                        onClick={() => {
                          setRemoteOnly((r) => !r)
                          setPage(1)
                        }}
                      >
                        Remote
                      </button>
                      <button
                        className={`chip-pill ${minScore === 60 ? 'active' : ''}`}
                        onClick={() => {
                          setMinScore((s) => (s === 60 ? 0 : 60))
                          setPage(1)
                        }}
                      >
                        Score ≥ 60
                      </button>
                      <button
                        className={`chip-pill ${minScore === 75 ? 'active' : ''}`}
                        onClick={() => {
                          setMinScore((s) => (s === 75 ? 0 : 75))
                          setPage(1)
                        }}
                      >
                        Strong (≥ 75)
                      </button>
                      {ATS_LIST.map((ats) => (
                        <button
                          key={ats}
                          className={`chip-pill ${atsFilter === ats ? 'active' : ''}`}
                          onClick={() => {
                            setAtsFilter((cur) => (cur === ats ? '' : ats))
                            setPage(1)
                          }}
                          style={{ textTransform: 'capitalize' }}
                        >
                          {ats}
                        </button>
                      ))}
                      <button
                        className="chip-pill"
                        onClick={() =>
                          setTailorMode((m) => (m === 'honest' ? 'aggressive' : m === 'aggressive' ? 'off' : 'honest'))
                        }
                      >
                        Tailor: {tailorMode}
                      </button>
                      {activeFilterCount > 0 && (
                        <button className="chip-pill" onClick={clearFilters}>
                          Clear all <X size={11} />
                        </button>
                      )}
                      <span className="queue-count" style={{ marginLeft: 'auto' }}>
                        {visibleJobs.length} roles
                      </span>
                    </div>
                  </div>

                  {visibleJobs.length === 0 ? (
                    <div className="empty-state">
                      No jobs match these filters. Clear filters or click <strong>Crawl</strong> to index boards.
                    </div>
                  ) : (
                    <>
                      <div className="clean-card-grid">
                        {pagedJobs.map((job) => (
                          <CleanJobCard
                            key={job.id}
                            job={job}
                            selected={selectedJob?.id === job.id}
                            working={busyJobId === job.id}
                            disabled={!!busy}
                            canPrep={!!readiness?.ready}
                            onSelect={(j) => {
                              setSelectedJobId(j.id)
                              setJobsView('split')
                              setMobileInspectorOpen(true)
                            }}
                            onTailor={handleTailor}
                            onPrep={handlePrep}
                            onPass={handlePass}
                          />
                        ))}
                      </div>

                      {totalPages > 1 && (
                        <div className="pager">
                          <span className="pager-info">
                            Page {safePage} of {totalPages}
                          </span>
                          <div className="actions">
                            <button
                              className="btn sm"
                              disabled={safePage <= 1}
                              onClick={() => setPage((p) => Math.max(1, p - 1))}
                            >
                              <ChevronLeft size={14} />
                              Previous
                            </button>
                            <button
                              className="btn sm"
                              disabled={safePage >= totalPages}
                              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                            >
                              Next
                              <ChevronRight size={14} />
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* ── TAB 2: APPLY & APPROVALS ── */}
            {tab === 'apply' && (
              <div className="scroll-stage">
                <div className="stage-container">
                  <header className="page-header">
                    <div className="page-header-left">
                      <div className="page-mark">
                        <Send size={18} />
                      </div>
                      <div>
                        <h1>Approvals &amp; agent fills</h1>
                        <p>Inspect filled fields, answer custom questions once, and confirm every submit.</p>
                      </div>
                    </div>
                  </header>

                  <BatchPanel applies={applies} onChanged={refreshApplies} />

                  {applies.length === 0 ? (
                    <div className="empty-state">No fill sessions yet. Select any role in Jobs and press E to prep.</div>
                  ) : (
                    <div className="split-view">
                      <div className="row-list">
                        {applies.map((a) => (
                          <article
                            key={a.job_id}
                            className={`row-card clickable ${busyJobId === a.job_id ? 'working' : ''} ${selectedApply?.job_id === a.job_id ? 'selected' : ''}`}
                            onClick={() => {
                              setSelectedApply(a)
                              setAnswerDraft({})
                            }}
                          >
                            <AgentOrb state={agentStateFromStatus(a.status)} label={a.status} />
                            <div style={{ minWidth: 0 }}>
                              <h3 className="row-title">{a.title}</h3>
                              <div className="row-meta">
                                <span>{a.company}</span>
                                <span className={`tag ${statusTagClass(a.status)}`}>{a.status}</span>
                                <span className="tag tag-teal">{a.ats}</span>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>

                      {selectedApply && (
                        <section className="section" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                          <div className="section-head" style={{ marginBottom: 0 }}>
                            <div>
                              <h2 className="section-title">
                                {selectedApply.title} · {selectedApply.company}
                              </h2>
                              <div className="row-meta" style={{ marginTop: '0.35rem' }}>
                                <span className={`tag ${statusTagClass(selectedApply.status)}`}>
                                  {selectedApply.status}
                                </span>
                                <span className="tag tag-teal">{selectedApply.ats}</span>
                              </div>
                            </div>
                          </div>

                          {selectedApply.error && (
                            <div className="banner bad">
                              <div className="banner-body">
                                <AlertCircle size={16} style={{ marginTop: 1, flexShrink: 0 }} />
                                <span>{selectedApply.error}</span>
                              </div>
                            </div>
                          )}

                          {selectedApply.approval_code && selectedApply.status === 'ready_submit' && (
                            <div className="banner ok">
                              <div className="banner-body">
                                <Check size={16} style={{ marginTop: 1, flexShrink: 0 }} />
                                <div>
                                  <strong>Ready for human-gated submit</strong>
                                  <span>
                                    Approval code: <code>{selectedApply.approval_code}</code>
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}

                          <div className="field">
                            <label>Filled fields ({selectedApply.filled?.length || 0})</label>
                            <ul className="reasons">
                              {(selectedApply.filled || []).slice(0, 16).map((f) => (
                                <li key={`${f.name}-${f.label}`}>
                                  <strong>{f.label || f.name}:</strong> {String(f.value ?? '')}{' '}
                                  {f.source && <span className="tag">{f.source}</span>}
                                </li>
                              ))}
                            </ul>
                          </div>

                          {(selectedApply.missing || []).length > 0 && (
                            <div className="list-card">
                              <div className="list-card-head">
                                <strong>Needs your input ({selectedApply.missing.length})</strong>
                              </div>
                              {(selectedApply.missing || []).map((m) => {
                                const key = (m.label || m.name || '').toLowerCase()
                                return (
                                  <div key={key} className="field">
                                    <label>{m.label || m.name}</label>
                                    {m.draft && <span className="field-help">AI draft — review before saving</span>}
                                    {m.options && m.options.length > 0 ? (
                                      <select
                                        value={answerDraft[key] ?? ''}
                                        onChange={(e) => setAnswerDraft({ ...answerDraft, [key]: e.target.value })}
                                      >
                                        <option value="">Choose…</option>
                                        {m.options.map((option) => (
                                          <option key={option} value={option}>
                                            {option}
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      <input
                                        value={answerDraft[key] ?? m.draft ?? ''}
                                        onChange={(e) => setAnswerDraft({ ...answerDraft, [key]: e.target.value })}
                                        placeholder="Saved to answer bank"
                                      />
                                    )}
                                    {m.reason && <span className="field-help">{m.reason}</span>}
                                  </div>
                                )
                              })}
                              <div>
                                <button
                                  className="btn sm primary"
                                  disabled={!!busy}
                                  onClick={() =>
                                    run(
                                      'answering',
                                      async () => {
                                        const answers: Record<string, string> = {}
                                        for (const m of selectedApply.missing || []) {
                                          const key = (m.label || m.name || '').toLowerCase()
                                          const value = (answerDraft[key] ?? m.draft ?? '').trim()
                                          if (value) answers[key] = value
                                        }
                                        const a = await api.answerApply(selectedApply.job_id, answers)
                                        setSelectedApply(a)
                                        setAnswerDraft({})
                                        return `Refill → ${a.status}`
                                      },
                                      selectedApply.job_id,
                                    )
                                  }
                                >
                                  Save answers &amp; refill
                                </button>
                              </div>
                            </div>
                          )}

                          {['unconfirmed', 'submitting'].includes(selectedApply.status) && (
                            <div className="banner warn">
                              <div className="banner-body">
                                <AlertCircle size={16} style={{ marginTop: 1, flexShrink: 0 }} />
                                <div>
                                  <strong>Result unconfirmed</strong>
                                  <span>Check the employer site, then record the outcome.</span>
                                </div>
                              </div>
                              <div className="actions">
                                <button
                                  className="btn sm"
                                  disabled={!!busy}
                                  onClick={() =>
                                    run('resolve', async () => {
                                      await api.resolveApply(selectedApply.job_id, true)
                                      return 'Recorded as submitted'
                                    })
                                  }
                                >
                                  Submitted
                                </button>
                                <button
                                  className="btn sm danger"
                                  disabled={!!busy}
                                  onClick={() =>
                                    run('resolve', async () => {
                                      await api.resolveApply(selectedApply.job_id, false)
                                      setSelectedApply(null)
                                      return 'Discarded'
                                    })
                                  }
                                >
                                  Discard
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="actions">
                            <a
                              className="btn sm"
                              href={api.screenshotUrl(selectedApply.job_id)}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <Image size={14} />
                              Screenshot
                            </a>
                            <a className="btn sm" href={selectedApply.url} target="_blank" rel="noreferrer">
                              <ExternalLink size={14} />
                              Job page
                            </a>
                            <button
                              className="btn sm primary"
                              disabled={!!busy || selectedApply.status !== 'ready_submit' || !selectedApply.approval_code}
                              onClick={() =>
                                run(
                                  'submitting',
                                  async () => {
                                    const code = selectedApply.approval_code
                                    if (!code) throw new Error('missing approval_code')
                                    const ok = window.confirm(
                                      `Submit real application for ${selectedApply.company}?\nCode: ${code}`,
                                    )
                                    if (!ok) return 'Submit cancelled'
                                    const a = await api.submitApply(selectedApply.job_id, code)
                                    setSelectedApply(a)
                                    return `Submit → ${a.status}`
                                  },
                                  selectedApply.job_id,
                                )
                              }
                            >
                              <Send size={14} />
                              Submit (gated)
                            </button>
                          </div>

                          <div className="field" style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--border)' }}>
                            <label>AI Decision Trail for this application</label>
                            <TraceTimeline
                              traces={traces.filter((t) => t.job_id === selectedApply.job_id)}
                              compact
                              showJob={false}
                              emptyText="No decision traces recorded for this application yet."
                            />
                          </div>
                        </section>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── TAB 3: RESUME REVIEW ── */}
            {tab === 'review' && (
              <div className="scroll-stage">
                <div className="stage-container">
                  <header className="page-header">
                    <div className="page-header-left">
                      <div className="page-mark">
                        <FileCheck2 size={18} />
                      </div>
                      <div>
                        <h1>Resume review &amp; AI decisions</h1>
                        <p>Inspect every before/after edit, why the AI made it, cover letter policy, and honesty checks.</p>
                      </div>
                    </div>
                  </header>

                  {tailors.length === 0 ? (
                    <div className="empty-state">No tailored resumes yet. Select a role in Jobs and press T to tailor.</div>
                  ) : (
                    <div className="split-view">
                      <div className="row-list">
                        {tailors.map((t) => (
                          <article
                            key={t.job_id}
                            className={`row-card clickable ${selectedTailor?.job_id === t.job_id ? 'selected' : ''}`}
                            onClick={() => setSelectedTailor(t)}
                          >
                            <AgentOrb state={agentStateFromStatus(t.status)} label={t.status} />
                            <div style={{ minWidth: 0 }}>
                              <h3 className="row-title">{t.title}</h3>
                              <div className="row-meta">
                                <span>{t.company}</span>
                                <span className={`tag ${statusTagClass(t.status)}`}>{t.status}</span>
                                <span className="tag">{t.mode}</span>
                                <span className={`tag ${t.cover_letter_needed ? 'tag-blue' : ''}`}>
                                  {t.cover_letter_needed ? 'Letter' : 'No letter'}
                                </span>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>

                      {selectedTailor && (
                        <section className="section" style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                          <div className="section-head" style={{ marginBottom: 0 }}>
                            <div>
                              <h2 className="section-title">
                                {selectedTailor.title} · {selectedTailor.company}
                              </h2>
                              <div className="row-meta" style={{ marginTop: '0.35rem' }}>
                                <span className={`tag ${statusTagClass(selectedTailor.status)}`}>
                                  {selectedTailor.status}
                                </span>
                                <span className="tag">Mode: {selectedTailor.mode}</span>
                                {Boolean(selectedTailor.style_snapshot?.cv_style?.template) && (
                                  <span className="tag tag-teal">
                                    CV: {String(selectedTailor.style_snapshot?.cv_style?.template)}
                                    {selectedTailor.style_snapshot?.cv_style?.font
                                      ? ` · ${String(selectedTailor.style_snapshot.cv_style.font)}`
                                      : ''}
                                  </span>
                                )}
                                {Boolean(selectedTailor.style_snapshot?.writing_style?.tone) && (
                                  <span className="tag tag-purple">
                                    Voice: {String(selectedTailor.style_snapshot?.writing_style?.tone)}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="actions">
                              {selectedTailor.has_pdf && (
                                <a
                                  className="btn sm"
                                  href={`${api.pdfUrl(selectedTailor.job_id)}?v=${encodeURIComponent(selectedTailor.status)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <FileText size={14} />
                                  View PDF
                                </a>
                              )}
                              <button
                                className="btn sm primary"
                                disabled={!!busy || selectedTailor.status === 'approved'}
                                onClick={() =>
                                  run('approve', async () => {
                                    const t = await api.approveTailor(selectedTailor.job_id)
                                    setSelectedTailor(t)
                                    return 'Approved tailored resume'
                                  })
                                }
                              >
                                <Check size={14} />
                                Approve
                              </button>
                              <button
                                className="btn sm danger"
                                disabled={!!busy}
                                onClick={() =>
                                  run('reject', async () => {
                                    await api.rejectTailor(selectedTailor.job_id)
                                    return 'Rejected tailored resume'
                                  })
                                }
                              >
                                Reject
                              </button>
                            </div>
                          </div>

                          {selectedTailor.honesty?.ok ? (
                            <div className="banner ok">
                              <div className="banner-body">
                                <ShieldCheck size={16} style={{ marginTop: 1, flexShrink: 0 }} />
                                <div>
                                  <strong>Honesty gate passed</strong>
                                  <span>Every employer, school, and metric matched your master profile.</span>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="banner bad">
                              <div className="banner-body">
                                <AlertCircle size={16} style={{ marginTop: 1, flexShrink: 0 }} />
                                <div>
                                  <strong>Honesty gate flagged</strong>
                                  <span>{(selectedTailor.honesty?.flags || []).join(', ')}</span>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Cover Letter Decision & Editor */}
                          <div className="list-card">
                            <div className="list-card-head">
                              <strong>Cover letter</strong>
                              <span className={`tag ${selectedTailor.cover_letter_needed ? 'tag-blue' : ''}`}>
                                {selectedTailor.cover_letter_needed ? 'Written' : 'Skipped by policy'}
                              </span>
                            </div>
                            {selectedTailor.cover_letter_rationale && (
                              <div className="trace-rationale">
                                <Sparkles size={12} style={{ flexShrink: 0, marginTop: 2 }} />
                                <span>
                                  <strong>Why:</strong> {selectedTailor.cover_letter_rationale}
                                </span>
                              </div>
                            )}
                            <textarea
                              value={coverDraft}
                              onChange={(e) =>
                                setCoverEdits((prev) => ({
                                  ...prev,
                                  [selectedTailor.job_id]: e.target.value,
                                }))
                              }
                              placeholder={
                                selectedTailor.cover_letter_needed
                                  ? 'Edit cover letter…'
                                  : 'Skipped for this role — type here if you want to include one manually.'
                              }
                              rows={selectedTailor.cover_letter_needed ? 6 : 3}
                            />
                            <div className="actions">
                              <button
                                className="btn sm"
                                disabled={!!busy}
                                onClick={() =>
                                  run(
                                    'saving-tailor',
                                    async () => {
                                      const updated = await api.updateTailor(selectedTailor.job_id, {
                                        cover_letter: coverDraft,
                                        rerender_pdf: true,
                                      })
                                      setSelectedTailor(updated)
                                      setCoverEdits((prev) => {
                                        const next = { ...prev }
                                        delete next[selectedTailor.job_id]
                                        return next
                                      })
                                      return 'Saved letter edits & refreshed PDF with latest CV style'
                                    },
                                    selectedTailor.job_id,
                                  )
                                }
                              >
                                <Save size={13} />
                                Save letter &amp; refresh PDF
                              </button>
                            </div>
                          </div>

                          {/* Rich Before -> After Diff Viewer with AI Rationale */}
                          <div className="field">
                            <label>Resume changes ({selectedTailor.diff?.length || 0})</label>
                            {(selectedTailor.diff || []).length === 0 ? (
                              <p className="sup-empty">No textual resume edits were made for this role.</p>
                            ) : (
                              <div className="diff-list">
                                {(selectedTailor.diff || []).map((d) => (
                                  <div key={d.path} className="diff-card">
                                    <div className="diff-head">
                                      <code>{d.path}</code>
                                      {d.company && <span className="tag">{d.company}</span>}
                                    </div>
                                    <div className="diff-grid">
                                      <div className="diff-pane before">
                                        <span className="diff-pane-label">Before</span>
                                        <p>{formatDiffVal(d.before)}</p>
                                      </div>
                                      <div className="diff-pane after">
                                        <span className="diff-pane-label">After</span>
                                        <p>{formatDiffVal(d.after)}</p>
                                      </div>
                                    </div>
                                    {d.reason && (
                                      <div className="diff-reason">
                                        <Sparkles size={11} style={{ flexShrink: 0, marginTop: 2 }} />
                                        <span>{d.reason}</span>
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Explicit AI Decisions List */}
                          {(selectedTailor.decisions || []).length > 0 && (
                            <div className="field">
                              <label>AI decision breakdown ({selectedTailor.decisions.length})</label>
                              <ul className="trace-bullets">
                                {selectedTailor.decisions.map((d, idx) => (
                                  <li key={idx}>
                                    <code>{d.target}</code> <span className="tag">{d.action}</span>{' '}
                                    <span>{d.reason}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Full Per-Job Trace Timeline */}
                          <div className="field" style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--border)' }}>
                            <label>Full AI trace for this role</label>
                            <TraceTimeline
                              traces={traces.filter((t) => t.job_id === selectedTailor.job_id)}
                              compact
                              showJob={false}
                              emptyText="No traces recorded yet for this role."
                            />
                          </div>
                        </section>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── TAB 4: PIPELINE TRACKER ── */}
            {tab === 'tracker' && (
              <div className="scroll-stage">
                <div className="stage-container">
                  <header className="page-header">
                    <div className="page-header-left">
                      <div className="page-mark">
                        <Kanban size={18} />
                      </div>
                      <div>
                        <h1>Pipeline tracker</h1>
                        <p>End-to-end audit trail across tailored, filled, and submitted applications.</p>
                      </div>
                    </div>
                  </header>

                  <div className="status-tabs" role="tablist" aria-label="Filter tracker by status">
                    {(
                      [
                        ['all', `All (${apps.length})`],
                        ['ready', `Ready (${apps.filter((a) => a.status === 'ready_submit').length})`],
                        [
                          'needs_input',
                          `Needs input (${apps.filter((a) => ['needs_input', 'unconfirmed'].includes(a.status)).length})`,
                        ],
                        ['submitted', `Submitted (${apps.filter((a) => a.status === 'submitted').length})`],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        role="tab"
                        aria-selected={trackerFilter === id}
                        className={`chip-pill ${trackerFilter === id ? 'active' : ''}`}
                        onClick={() => setTrackerFilter(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="row-list">
                    {filteredApps.length === 0 && (
                      <div className="empty-state">No tracked applications in this bucket yet.</div>
                    )}
                    {filteredApps.map((a) => (
                      <article key={a.id} className="row-card">
                        <AgentOrb state={agentStateFromStatus(a.status)} label={a.status} />
                        <div style={{ minWidth: 0 }}>
                          <h3 className="row-title">{a.title}</h3>
                          <div className="row-meta">
                            <span style={{ color: 'var(--foreground)', fontWeight: 500 }}>{a.company}</span>
                            <span className={`tag ${statusTagClass(a.status)}`}>{a.status}</span>
                            <span className="tag tag-teal">{a.ats}</span>
                          </div>
                        </div>
                        <div className="row-actions actions">
                          <a className="btn sm ghost" href={a.url} target="_blank" rel="noreferrer">
                            Open <ExternalLink size={13} />
                          </a>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB 5: PROFILE & DEFAULTS ── */}
            {tab === 'profile' && (
              <div className="scroll-stage">
                <div className="stage-container">
                  <ProfileEditor
                    profile={profile}
                    readiness={readiness}
                    busy={busy}
                    onChange={setProfile}
                    onSave={() =>
                      run('save', async () => {
                        const p = await api.putProfile(profile)
                        setProfile(p)
                        return 'Profile saved — answer bank seeded'
                      })
                    }
                    onParse={(text) =>
                      run('parse', async () => {
                        const p = await api.parseResume(text)
                        setProfile(p)
                        return `Parsed resume for ${p.personal.first_name || 'candidate'}`
                      })
                    }
                    onLlmUpdated={() => {
                      void refreshHealth()
                      void refreshTraces()
                    }}
                  />
                </div>
              </div>
            )}
          </main>

          <AgentRail
            open={supOpen}
            health={health}
            busy={busy}
            busyJob={busyJob}
            applies={applies}
            tailors={tailors}
            traces={traces}
            batch={batch}
            onClose={() => setSupOpen(false)}
            onRefreshTraces={() => void refreshTraces()}
            onOpenApply={(session) => {
              if (session) setSelectedApply(session)
              setTab('apply')
            }}
            onOpenReview={(t) => {
              if (t) setSelectedTailor(t)
              setTab('review')
            }}
            onOpenTracker={() => setTab('tracker')}
          />
        </div>
      </div>

      <CommandPalette
        open={cmdOpen}
        dark={dark}
        jobs={visibleJobs}
        onClose={() => setCmdOpen(false)}
        onNavigate={(nextTab) => {
          setTab(nextTab)
          setMobileInspectorOpen(false)
        }}
        onSelectJob={(job) => {
          setSelectedJobId(job.id)
          setTab('discover')
          setJobsView('split')
          setMobileInspectorOpen(true)
        }}
        onCrawl={handleCrawl}
        onScore={handleScore}
        onToggleTheme={toggleTheme}
      />

      {toast && (
        <div className={`floating-toast ${toast.danger ? 'danger' : ''}`} role="status">
          <span style={{ flex: 1 }}>{toast.text}</span>
          {toast.undoJobId != null && (
            <button
              className="btn sm"
              onClick={() => {
                const id = toast.undoJobId!
                setPassedIds((prev) => {
                  const next = new Set(prev)
                  next.delete(id)
                  return next
                })
                setSelectedJobId(id)
                setToast(null)
              }}
            >
              Undo
            </button>
          )}
          <button
            className="floating-toast-close"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  )
}
