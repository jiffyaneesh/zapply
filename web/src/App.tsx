import { useState } from 'react'
import { api } from './api'
import BatchPanel from './BatchPanel'
import ProfileEditor from './components/ProfileEditor'
import { Button, Sheet, ToastStack, useTheme } from './ui'
import { EmptyState } from './workbench/EmptyState'
import { NavRail } from './workbench/NavRail'
import type { NavView } from './workbench/types'
import { useWorkbenchData } from './workbench/useWorkbenchData'
import './index.css'

export default function App() {
  const wb = useWorkbenchData()
  const { isDark, toggleTheme } = useTheme()
  const [view, setView] = useState<NavView>('workbench')
  const [mobileFocusOpen, setMobileFocusOpen] = useState(false)

  const attentionCount =
    wb.applies.filter((a) => ['needs_input', 'ready_submit', 'unconfirmed'].includes(a.status)).length +
    wb.tailors.filter((t) => t.status === 'needs_review').length
  const profileAttention = wb.readiness && !wb.readiness.ready ? wb.readiness.blocking.length : 0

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
        onOpenPalette={() => {}}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        isActive={wb.isJobActive}
      />

      <div className="wb-main">
        {view === 'workbench' && (
          <>
            <section className="wb-queue" aria-label="Role queue">
              <EmptyState
                sentence={`${wb.visibleJobs.length} roles indexed. Queue region loads next.`}
                action={
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!!wb.busy}
                    onClick={() =>
                      wb.run('crawl', async () => {
                        const r = await api.crawl()
                        return `Crawled ${r.companies} boards, ${r.jobs_upserted} roles`
                      })
                    }
                  >
                    Crawl boards
                  </Button>
                }
              />
            </section>

            <main className="wb-focus wb-focus-desktop" aria-label="Role focus">
              <EmptyState sentence="Select a role to inspect match, fill plan, resume, letter, and trace." />
            </main>

            {wb.timelineOpen && (
              <aside className="wb-timeline-pane wb-timeline-desktop" aria-label="Agent timeline">
                <div className="wb-timeline-head">
                  <strong>Agent timeline</strong>
                </div>
                <div className="wb-timeline-body">
                  <EmptyState sentence={`${wb.traces.length} trace events recorded.`} />
                </div>
              </aside>
            )}

            <Sheet open={mobileFocusOpen} onClose={() => setMobileFocusOpen(false)} label="Role focus">
              <div className="wb-focus">
                <EmptyState sentence="Select a role to inspect." />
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
            <div className="wb-timeline-head">
              <strong>Agent timeline</strong>
            </div>
            <div className="wb-timeline-body">
              <EmptyState sentence={`${wb.traces.length} trace events recorded.`} />
            </div>
          </main>
        )}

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
  )
}
