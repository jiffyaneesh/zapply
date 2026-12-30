import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { api, type Job } from './api'
import { AccountPage } from './auth/AccountPage'
import BatchPanel from './batch/BatchPanel'
import { TourProvider } from './context/tour'
import ProfileEditor from './profile/ProfileEditor'
import { Sheet, ToastStack, TooltipProvider, deriveRoleStage, useTheme } from './ui'
import { AgentTimeline } from './workbench/AgentTimeline'
import { CommandPalette } from './workbench/CommandPalette'
import { FirstRunChecklist } from './workbench/FirstRunChecklist'
import { FocusPane } from './workbench/FocusPane'
import { NavRail } from './workbench/NavRail'
import { QueuePane } from './workbench/QueuePane'
import type { NavView } from './workbench/types'
import { useWorkbenchData } from './workbench/useWorkbenchData'
import './index.css'

export default function App() {
  const wb = useWorkbenchData()
  const { isDark, toggleTheme } = useTheme()
  const [view, setView] = useState<NavView>('workbench')
  const [mobileFocusOpen, setMobileFocusOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const openMobileFocus = useCallback(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches) {
      setMobileFocusOpen(true)
    }
  }, [])

  const handleCrawl = useCallback(
    () =>
      wb.run('crawl', async () => {
        const r = await api.crawl()
        return `Crawled ${r.companies} boards, ${r.jobs_upserted} roles`
      }),
    [wb],
  )

  const handleScore = useCallback(
    () =>
      wb.run('score', async () => {
        const r = await api.score(40)
        return `Scored ${r.scored} roles`
      }),
    [wb],
  )

  const handleTailor = useCallback(
    (job: Job) =>
      wb.run(
        'tailor',
        async () => {
          await api.tailor(job.id, wb.tailorMode)
          wb.setSelectedJobId(job.id)
          wb.setRoleSegment(job.id, 'resume')
          return `Tailored resume for ${job.company}`
        },
        job.id,
      ),
    [wb],
  )

  const handlePrep = useCallback(
    (job: Job) =>
      wb.run(
        'prep',
        async () => {
          const r = await api.prep(job.id, wb.tailorMode)
          wb.setSelectedJobId(job.id)
          wb.setRoleSegment(job.id, 'fill')
          return `Prepped ${job.company}: ${r.apply.status}`
        },
        job.id,
      ),
    [wb],
  )

  useEffect(() => {
    if (paletteOpen || view !== 'workbench' || wb.visibleJobs.length === 0) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      const idx = wb.selectedJob
        ? wb.visibleJobs.findIndex((j) => j.id === wb.selectedJob!.id)
        : 0
      const key = e.key.toLowerCase()

      if (key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault()
        const next = wb.visibleJobs[Math.min(wb.visibleJobs.length - 1, idx + 1)]
        if (next) wb.setSelectedJobId(next.id)
      } else if (key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault()
        const prev = wb.visibleJobs[Math.max(0, idx - 1)]
        if (prev) wb.setSelectedJobId(prev.id)
      } else if (e.key === 'Enter' && wb.selectedJob) {
        e.preventDefault()
        wb.setSelectedJobId(wb.selectedJob.id)
        openMobileFocus()
      } else if (key === 'e' && wb.selectedJob && !wb.busy) {
        e.preventDefault()
        void handlePrep(wb.selectedJob)
      } else if (key === 't' && wb.selectedJob && !wb.busy) {
        e.preventDefault()
        void handleTailor(wb.selectedJob)
      } else if (key === 'a' && wb.selectedJob && !wb.busy) {
        const t = wb.tailorsByJobId.get(wb.selectedJob.id)
        if (t && t.status === 'needs_review') {
          e.preventDefault()
          void wb.run(
            'approve',
            async () => {
              await api.approveTailor(wb.selectedJob!.id)
              return 'Tailor approved'
            },
            wb.selectedJob.id,
          )
        }
      } else if (key === 'x' && wb.selectedJob && !wb.busy) {
        e.preventDefault()
        wb.handlePass(wb.selectedJob)
      } else if (key === ']' ) {
        e.preventDefault()
        wb.setTimelineOpen((o) => !o)
      } else if (wb.selectedJob && ['1', '2', '3', '4', '5'].includes(key)) {
        const segs = ['match', 'fill', 'resume', 'letter', 'trace'] as const
        wb.setRoleSegment(wb.selectedJob.id, segs[Number(key) - 1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [paletteOpen, view, wb, handlePrep, handleTailor, openMobileFocus])

  const attentionCount =
    wb.applies.filter((a) => ['needs_input', 'ready_submit', 'unconfirmed'].includes(a.status)).length +
    wb.tailors.filter((t) => t.status === 'needs_review').length
  const profileAttention = wb.readiness && !wb.readiness.ready ? wb.readiness.blocking.length : 0

  const selectedTailor = wb.selectedJob ? wb.tailorsByJobId.get(wb.selectedJob.id) : undefined
  const selectedApply = wb.selectedJob ? wb.appliesByJobId.get(wb.selectedJob.id) : undefined
  const selectedApp = wb.selectedJob ? wb.appsByJobId.get(wb.selectedJob.id) : undefined
  const selectedTraces = wb.selectedJob ? wb.traces.filter((t) => t.job_id === wb.selectedJob!.id) : []
  const selectedStage = wb.selectedJob
    ? deriveRoleStage({
        job: wb.selectedJob,
        application: selectedApp,
        tailor: selectedTailor,
        applySession: selectedApply,
        readiness: wb.readiness,
        traces: selectedTraces,
        activeStage: wb.busyJobId === wb.selectedJob.id ? wb.busy : null,
      })
    : null

  const handleSaveAnswers = useCallback(
    async (answers: Record<string, string>, prevCount: number) => {
      if (!wb.selectedJob) return
      const jobId = wb.selectedJob.id
      await wb.run(
        'fill',
        async () => {
          const updated = await api.answerApply(jobId, answers)
          const delta = Math.abs((updated.filled?.length || 0) - prevCount)
          return `Refilled form (${delta || Object.keys(answers).length} fields changed)`
        },
        jobId,
      )
    },
    [wb],
  )

  const handleResolveApply = useCallback(
    (submitted: boolean) => {
      if (!wb.selectedJob) return
      const jobId = wb.selectedJob.id
      void wb.run(
        'resolve',
        async () => {
          await api.resolveApply(jobId, submitted)
          return submitted ? 'Recorded as submitted' : 'Discarded session'
        },
        jobId,
      )
    },
    [wb],
  )

  const handleSubmitApply = useCallback(
    (approvalCode: string) => {
      if (!wb.selectedJob) return
      const jobId = wb.selectedJob.id
      void wb.run(
        'submit',
        async () => {
          const updated = await api.submitApply(jobId, approvalCode)
          return `Submitted application: ${updated.status}`
        },
        jobId,
      )
    },
    [wb],
  )

  const handleApproveTailor = useCallback(() => {
    if (!wb.selectedJob) return
    const jobId = wb.selectedJob.id
    void wb.run(
      'approve',
      async () => {
        await api.approveTailor(jobId)
        return 'Tailor approved'
      },
      jobId,
    )
  }, [wb])

  const handleRejectTailor = useCallback(() => {
    if (!wb.selectedJob) return
    const jobId = wb.selectedJob.id
    void wb.run(
      'reject',
      async () => {
        await api.rejectTailor(jobId)
        return 'Tailor rejected'
      },
      jobId,
    )
  }, [wb])

  const handleSaveLetter = useCallback(
    async (text: string) => {
      if (!wb.selectedJob) return
      const jobId = wb.selectedJob.id
      await wb.run(
        'save',
        async () => {
          await api.updateTailor(jobId, { cover_letter: text })
          return 'Cover letter saved'
        },
        jobId,
      )
    },
    [wb],
  )

  const handlePrimaryAction = useCallback(() => {
    if (!wb.selectedJob || !selectedStage) return
    if (selectedStage.primaryAction === 'submit') {
      wb.setRoleSegment(wb.selectedJob.id, 'fill')
      return
    }
    if (selectedStage.primaryAction === 'review') {
      const nextSeg = selectedTailor?.status === 'needs_review' ? 'resume' : 'fill'
      wb.setRoleSegment(wb.selectedJob.id, nextSeg)
      return
    }
    if (selectedStage.primaryAction === 'prep') {
      if (wb.readiness && !wb.readiness.ready) {
        wb.setRoleSegment(wb.selectedJob.id, 'fill')
        return
      }
      void handlePrep(wb.selectedJob)
    }
  }, [wb, selectedStage, selectedTailor, handlePrep])

  if (!wb.booted) {
    return (
      <div className="wb-shell">
        <aside className="wb-rail" aria-hidden="true" />
        <div className="wb-main">
          <div className="wb-queue">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="wb-skeleton-row">
                <div className="wb-skeleton-circle" />
                <div className="wb-skeleton-lines">
                  <div className="wb-skeleton-line" style={{ width: '68%' }} />
                  <div className="wb-skeleton-line" style={{ width: '44%' }} />
                </div>
              </div>
            ))}
          </div>
          <div className="wb-focus wb-focus-desktop" />
        </div>
      </div>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
    <TooltipProvider>
    <TourProvider view={view}>
    <div className="wb-shell">
      <NavRail
        view={view}
        onViewChange={(next) => {
          setView(next)
          setMobileFocusOpen(false)
        }}
        attentionCount={attentionCount}
        profileAttention={profileAttention}
        timelineOpen={wb.timelineOpen}
        onToggleTimeline={() => wb.setTimelineOpen((o) => !o)}
        onOpenPalette={() => setPaletteOpen(true)}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        isActive={wb.isJobActive}
      />

      <div className="wb-main">
        {view === 'workbench' && (
          <>
            <QueuePane
              jobs={wb.visibleJobs}
              selectedJobId={wb.selectedJob?.id ?? null}
              onSelectJob={(job) => {
                wb.setSelectedJobId(job.id)
                openMobileFocus()
              }}
              appsByJobId={wb.appsByJobId}
              tailorsByJobId={wb.tailorsByJobId}
              appliesByJobId={wb.appliesByJobId}
              traces={wb.traces}
              readiness={wb.readiness}
              busy={wb.busy}
              busyJobId={wb.busyJobId}
              completedJobId={wb.completedJobId}
              q={wb.q}
              onQChange={wb.setQ}
              onSearchSubmit={() => void wb.refreshJobs()}
              remoteOnly={wb.remoteOnly}
              onRemoteToggle={() => wb.setRemoteOnly((r) => !r)}
              minScore={wb.minScore}
              onMinScoreChange={wb.setMinScore}
              atsFilter={wb.atsFilter}
              onAtsFilterChange={wb.setAtsFilter}
              sortBy={wb.sortBy}
              onSortChange={wb.setSortBy}
              tailorMode={wb.tailorMode}
              onTailorModeChange={wb.setTailorMode}
              passedCount={wb.passedIds.size}
              showPassed={wb.showPassed}
              onShowPassedToggle={() => wb.setShowPassed((s) => !s)}
              onCrawl={() => void handleCrawl()}
              onScore={() => void handleScore()}
              checklist={
                <FirstRunChecklist
                  health={wb.health}
                  llm={wb.llm}
                  readiness={wb.readiness}
                  busy={wb.busy}
                  onSaveKey={async (provider, key) => {
                    await wb.run('key', async () => {
                      await api.putLlmSettings(
                        provider === 'groq' ? { groq_api_key: key } : { gemini_api_key: key },
                      )
                      return `${provider === 'groq' ? 'Groq' : 'Gemini'} key saved`
                    })
                  }}
                  onOpenProfile={() => setView('profile')}
                  onCrawl={() => void handleCrawl()}
                />
              }
            />

            <main className="wb-focus wb-focus-desktop" aria-label="Role focus">
              <FocusPane
                job={wb.selectedJob}
                stage={selectedStage}
                segment={wb.selectedJob ? (wb.roleSegments[wb.selectedJob.id] ?? 'match') : 'match'}
                onSegmentChange={(seg) => wb.selectedJob && wb.setRoleSegment(wb.selectedJob.id, seg)}
                tailor={selectedTailor}
                applySession={selectedApply}
                profile={wb.profile}
                readiness={wb.readiness}
                traces={selectedTraces}
                busy={wb.busy}
                working={Boolean(wb.selectedJob && wb.busyJobId === wb.selectedJob.id)}
                onPrimaryAction={handlePrimaryAction}
                onTailor={() => wb.selectedJob && void handleTailor(wb.selectedJob)}
                onApproveTailor={handleApproveTailor}
                onRejectTailor={handleRejectTailor}
                onSaveLetter={handleSaveLetter}
                onPass={() => wb.selectedJob && wb.handlePass(wb.selectedJob)}
                onScore={() => void handleScore()}
                onPrep={() => wb.selectedJob && void handlePrep(wb.selectedJob)}
                onSaveAnswers={handleSaveAnswers}
                onResolveApply={handleResolveApply}
                onSubmitApply={handleSubmitApply}
                onOpenProfile={() => setView('profile')}
              />
            </main>

            <AnimatePresence initial={false}>
              {wb.timelineOpen && (
                <motion.aside
                  key="desktop-timeline"
                  className="wb-timeline-pane wb-timeline-desktop"
                  aria-label="Agent timeline"
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 24 }}
                  transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
                >
                  <AgentTimeline
                    traces={wb.traces}
                    activeJobId={wb.busyJobId}
                    selectedJobId={wb.selectedJob?.id ?? null}
                    isActive={wb.isJobActive}
                    onSelectJob={(jobId) => {
                      wb.setSelectedJobId(jobId)
                      wb.setRoleSegment(jobId, 'trace')
                    }}
                    onCollapse={() => wb.setTimelineOpen(false)}
                  />
                </motion.aside>
              )}
            </AnimatePresence>

            <Sheet open={mobileFocusOpen} onClose={() => setMobileFocusOpen(false)} label="Role focus">
              <div className="wb-focus">
                <FocusPane
                  job={wb.selectedJob}
                  stage={selectedStage}
                  segment={wb.selectedJob ? (wb.roleSegments[wb.selectedJob.id] ?? 'match') : 'match'}
                  onSegmentChange={(seg) => wb.selectedJob && wb.setRoleSegment(wb.selectedJob.id, seg)}
                  tailor={selectedTailor}
                  applySession={selectedApply}
                  profile={wb.profile}
                  readiness={wb.readiness}
                  traces={selectedTraces}
                  busy={wb.busy}
                  working={Boolean(wb.selectedJob && wb.busyJobId === wb.selectedJob.id)}
                  onPrimaryAction={handlePrimaryAction}
                  onTailor={() => wb.selectedJob && void handleTailor(wb.selectedJob)}
                  onApproveTailor={handleApproveTailor}
                  onRejectTailor={handleRejectTailor}
                  onSaveLetter={handleSaveLetter}
                  onPass={() => {
                    if (wb.selectedJob) wb.handlePass(wb.selectedJob)
                    setMobileFocusOpen(false)
                  }}
                  onScore={() => void handleScore()}
                  onPrep={() => wb.selectedJob && void handlePrep(wb.selectedJob)}
                  onSaveAnswers={handleSaveAnswers}
                  onResolveApply={handleResolveApply}
                  onSubmitApply={handleSubmitApply}
                  onOpenProfile={() => {
                    setMobileFocusOpen(false)
                    setView('profile')
                  }}
                  onCloseMobile={() => setMobileFocusOpen(false)}
                />
              </div>
            </Sheet>
          </>
        )}

        {view === 'batch' && (
          <main className="wb-scroll-page" aria-label="Batch operations">
            <div className="wb-page-inner">
              <BatchPanel applies={wb.applies} onChanged={wb.refreshApplies} />
            </div>
          </main>
        )}

        {view === 'timeline' && (
          <main className="wb-timeline-pane mobile-tab" aria-label="Agent timeline">
            <AgentTimeline
              traces={wb.traces}
              activeJobId={wb.busyJobId}
              selectedJobId={wb.selectedJob?.id ?? null}
              isActive={wb.isJobActive}
              onSelectJob={(jobId) => {
                wb.setSelectedJobId(jobId)
                wb.setRoleSegment(jobId, 'trace')
                setView('workbench')
                openMobileFocus()
              }}
            />
          </main>
        )}

        {view === 'account' && <AccountPage />}

        {view === 'profile' && (
          <main className="wb-scroll-page" aria-label="Profile and settings">
            <div className="wb-page-inner">
              <ProfileEditor
                profile={wb.profile}
                readiness={wb.readiness}
                busy={wb.busy}
                onChange={wb.setProfile}
                onSave={() =>
                  wb.run('save', async () => {
                    const p = await api.putProfile(wb.profile)
                    wb.setProfile(p)
                    return 'Profile saved'
                  })
                }
                onParse={(text) =>
                  wb.run('parse', async () => {
                    const p = await api.parseResume(text)
                    wb.setProfile(p)
                    return `Parsed resume for ${p.personal.first_name || 'candidate'}`
                  })
                }
                onLlmUpdated={() => {
                  void wb.refreshHealth()
                  void wb.refreshTraces()
                }}
              />
            </div>
          </main>
        )}
      </div>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        jobs={wb.visibleJobs}
        selectedJob={wb.selectedJob}
        canApproveTailor={selectedTailor?.status === 'needs_review'}
        isDark={isDark}
        onSelectJob={(job) => {
          wb.setSelectedJobId(job.id)
          setView('workbench')
          openMobileFocus()
        }}
        onSelectSegment={(seg) => {
          if (wb.selectedJob) wb.setRoleSegment(wb.selectedJob.id, seg)
          setView('workbench')
        }}
        onNavigate={(next) => {
          setView(next)
          setMobileFocusOpen(false)
        }}
        onPrep={() => wb.selectedJob && void handlePrep(wb.selectedJob)}
        onTailor={() => wb.selectedJob && void handleTailor(wb.selectedJob)}
        onApproveTailor={handleApproveTailor}
        onPass={() => wb.selectedJob && wb.handlePass(wb.selectedJob)}
        onCrawl={() => void handleCrawl()}
        onScore={() => void handleScore()}
        onToggleTimeline={() => wb.setTimelineOpen((o) => !o)}
        onToggleTheme={toggleTheme}
      />

      <ToastStack
        toasts={wb.toasts}
        onDismiss={wb.dismissToast}
        onUndoPass={wb.undoPass}
        onOpenTrace={(jobId) => {
          wb.setSelectedJobId(jobId)
          wb.setRoleSegment(jobId, 'trace')
          setView('workbench')
        }}
      />
    </div>
    </TourProvider>
    </TooltipProvider>
    </MotionConfig>
  )
}
