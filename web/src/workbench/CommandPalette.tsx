import { useEffect } from 'react'
import { Command } from 'cmdk'
import { AnimatePresence, motion } from 'framer-motion'
import { Search } from 'lucide-react'
import type { Job } from '../api'
import { Kbd } from '../ui'
import type { NavView, RoleSegment } from './types'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  jobs: Job[]
  selectedJob: Job | null
  canApproveTailor: boolean
  isDark: boolean
  onSelectJob: (job: Job) => void
  onSelectSegment: (segment: RoleSegment) => void
  onNavigate: (view: NavView) => void
  onPrep: () => void
  onTailor: () => void
  onApproveTailor: () => void
  onPass: () => void
  onCrawl: () => void
  onScore: () => void
  onToggleTimeline: () => void
  onToggleTheme: () => void
}

export function CommandPalette({
  open,
  onOpenChange,
  jobs,
  selectedJob,
  canApproveTailor,
  isDark,
  onSelectJob,
  onSelectSegment,
  onNavigate,
  onPrep,
  onTailor,
  onApproveTailor,
  onPass,
  onCrawl,
  onScore,
  onToggleTimeline,
  onToggleTheme,
}: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        onOpenChange(!open)
      } else if (e.key === 'Escape' && open) {
        e.preventDefault()
        onOpenChange(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  const runAndClose = (fn: () => void) => {
    onOpenChange(false)
    fn()
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="wb-cmd-backdrop"
          role="presentation"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onOpenChange(false)
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -4 }}
            transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <Command className="wb-cmd-dialog" label="Command palette">
        <div className="wb-cmd-input-wrap">
          <Search size={15} strokeWidth={1.5} style={{ color: 'var(--ink-3)' }} />
          <Command.Input autoFocus placeholder="Jump to a role, action, or view…" />
          <Kbd>Esc</Kbd>
        </div>

        <Command.List className="wb-cmd-list">
          <Command.Empty style={{ padding: 'var(--space-4)', textAlign: 'center', fontSize: 'var(--text-13)', color: 'var(--ink-3)' }}>
            No matching commands or roles.
          </Command.Empty>

          <Command.Group heading="Actions">
            {selectedJob && (
              <>
                <Command.Item onSelect={() => runAndClose(onPrep)}>
                  <span>Prep &amp; fill {selectedJob.company}</span>
                  <Kbd>E</Kbd>
                </Command.Item>
                <Command.Item onSelect={() => runAndClose(onTailor)}>
                  <span>Tailor resume for {selectedJob.company}</span>
                  <Kbd>T</Kbd>
                </Command.Item>
                {canApproveTailor && (
                  <Command.Item onSelect={() => runAndClose(onApproveTailor)}>
                    <span>Approve tailored resume</span>
                    <Kbd>A</Kbd>
                  </Command.Item>
                )}
                <Command.Item onSelect={() => runAndClose(onPass)}>
                  <span>Pass on {selectedJob.company}</span>
                  <Kbd>X</Kbd>
                </Command.Item>
              </>
            )}
            <Command.Item onSelect={() => runAndClose(onCrawl)}>
              <span>Crawl job boards</span>
              <Kbd>C</Kbd>
            </Command.Item>
            <Command.Item onSelect={() => runAndClose(onScore)}>
              <span>Score unscored roles</span>
              <Kbd>S</Kbd>
            </Command.Item>
            <Command.Item onSelect={() => runAndClose(onToggleTimeline)}>
              <span>Toggle agent timeline</span>
              <Kbd>]</Kbd>
            </Command.Item>
            <Command.Item onSelect={() => runAndClose(onToggleTheme)}>
              <span>Switch to {isDark ? 'light' : 'dark'} theme</span>
              <Kbd>D</Kbd>
            </Command.Item>
          </Command.Group>

          <Command.Group heading="Navigation">
            <Command.Item onSelect={() => runAndClose(() => onNavigate('workbench'))}>
              <span>Go to Workbench</span>
              <Kbd>G W</Kbd>
            </Command.Item>
            <Command.Item onSelect={() => runAndClose(() => onNavigate('batch'))}>
              <span>Go to Batch</span>
              <Kbd>G B</Kbd>
            </Command.Item>
            <Command.Item onSelect={() => runAndClose(() => onNavigate('profile'))}>
              <span>Go to Profile</span>
              <Kbd>G P</Kbd>
            </Command.Item>
            <Command.Item onSelect={() => runAndClose(() => onNavigate('account'))}>
              <span>Go to Account</span>
            </Command.Item>
            {selectedJob && (
              <>
                <Command.Item onSelect={() => runAndClose(() => onSelectSegment('match'))}>
                  <span>Section: Match</span>
                  <Kbd>1</Kbd>
                </Command.Item>
                <Command.Item onSelect={() => runAndClose(() => onSelectSegment('fill'))}>
                  <span>Section: Fill plan</span>
                  <Kbd>2</Kbd>
                </Command.Item>
                <Command.Item onSelect={() => runAndClose(() => onSelectSegment('resume'))}>
                  <span>Section: Resume</span>
                  <Kbd>3</Kbd>
                </Command.Item>
                <Command.Item onSelect={() => runAndClose(() => onSelectSegment('letter'))}>
                  <span>Section: Letter</span>
                  <Kbd>4</Kbd>
                </Command.Item>
                <Command.Item onSelect={() => runAndClose(() => onSelectSegment('trace'))}>
                  <span>Section: Trace</span>
                  <Kbd>5</Kbd>
                </Command.Item>
              </>
            )}
          </Command.Group>

          <Command.Group heading="Roles">
            {jobs.slice(0, 40).map((job) => (
              <Command.Item
                key={job.id}
                value={`${job.company} ${job.title} ${job.location || ''}`}
                onSelect={() => runAndClose(() => onSelectJob(job))}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <strong>{job.company}</strong> — {job.title}
                </span>
                <span className="wb-mono" style={{ fontSize: 'var(--text-12)', color: 'var(--ink-3)' }}>
                  {job.score != null ? job.score : '—'}
                </span>
              </Command.Item>
            ))}
          </Command.Group>
        </Command.List>
            </Command>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
