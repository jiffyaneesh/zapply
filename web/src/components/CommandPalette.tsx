import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Compass,
  FileCheck2,
  Kanban,
  Moon,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Sun,
  UserRound,
} from 'lucide-react'
import type { Job } from '../api'

export type CommandItem = {
  id: string
  group: 'Actions' | 'Navigate' | 'Roles'
  label: string
  hint?: string
  shortcut?: string
  icon: typeof Search
  onSelect: () => void
}

type Props = {
  open: boolean
  dark: boolean
  jobs: Job[]
  onClose: () => void
  onNavigate: (tab: 'discover' | 'review' | 'apply' | 'tracker' | 'profile') => void
  onSelectJob: (job: Job) => void
  onCrawl: () => void
  onScore: () => void
  onToggleTheme: () => void
}

export default function CommandPalette({
  open,
  dark,
  jobs,
  onClose,
  onNavigate,
  onSelectJob,
  onCrawl,
  onScore,
  onToggleTheme,
}: Props) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => {
      setQuery('')
      setActive(0)
      inputRef.current?.focus()
    }, 0)
    return () => clearTimeout(t)
  }, [open])

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: 'act-score',
        group: 'Actions',
        label: 'Score next 40 matches',
        hint: 'Evaluate fit against your profile',
        shortcut: 'S',
        icon: Sparkles,
        onSelect: onScore,
      },
      {
        id: 'act-crawl',
        group: 'Actions',
        label: 'Crawl public ATS boards',
        hint: 'Greenhouse, Lever & Ashby',
        shortcut: 'C',
        icon: RefreshCw,
        onSelect: onCrawl,
      },
      {
        id: 'act-theme',
        group: 'Actions',
        label: dark ? 'Switch to light theme' : 'Switch to dark theme',
        icon: dark ? Sun : Moon,
        onSelect: onToggleTheme,
      },
      {
        id: 'nav-jobs',
        group: 'Navigate',
        label: 'Go to Jobs Triage',
        shortcut: '1',
        icon: Compass,
        onSelect: () => onNavigate('discover'),
      },
      {
        id: 'nav-apply',
        group: 'Navigate',
        label: 'Go to Approvals & Apply',
        shortcut: '2',
        icon: Send,
        onSelect: () => onNavigate('apply'),
      },
      {
        id: 'nav-review',
        group: 'Navigate',
        label: 'Go to Resume Review',
        shortcut: '3',
        icon: FileCheck2,
        onSelect: () => onNavigate('review'),
      },
      {
        id: 'nav-tracker',
        group: 'Navigate',
        label: 'Go to Pipeline Tracker',
        shortcut: '4',
        icon: Kanban,
        onSelect: () => onNavigate('tracker'),
      },
      {
        id: 'nav-profile',
        group: 'Navigate',
        label: 'Go to Profile & Defaults',
        shortcut: '5',
        icon: UserRound,
        onSelect: () => onNavigate('profile'),
      },
    ]

    const q = query.trim().toLowerCase()
    const matchedBase = q
      ? base.filter(
          (i) =>
            i.label.toLowerCase().includes(q) ||
            (i.hint && i.hint.toLowerCase().includes(q)),
        )
      : base

    const matchedRoles: CommandItem[] = jobs
      .filter((j) =>
        q
          ? j.title.toLowerCase().includes(q) ||
            j.company.toLowerCase().includes(q) ||
            (j.location || '').toLowerCase().includes(q)
          : true,
      )
      .slice(0, q ? 8 : 5)
      .map((j) => ({
        id: `job-${j.id}`,
        group: 'Roles',
        label: j.title,
        hint: `${j.company}${j.score != null ? ` · ${j.score}%` : ''}`,
        icon: Compass,
        onSelect: () => onSelectJob(j),
      }))

    return [...matchedBase, ...matchedRoles]
  }, [query, dark, jobs, onCrawl, onNavigate, onScore, onSelectJob, onToggleTheme])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActive((a) => (items.length ? (a + 1) % items.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActive((a) => (items.length ? (a - 1 + items.length) % items.length : 0))
      } else if (e.key === 'Enter' && items[active]) {
        e.preventDefault()
        items[active].onSelect()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, items, active, onClose])

  if (!open) return null

  const groups: CommandItem['group'][] = ['Actions', 'Navigate', 'Roles']

  return (
    <div className="cmd-backdrop" onClick={onClose}>
      <div
        className="cmd-dialog"
        role="dialog"
        aria-label="Command palette"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="cmd-input-row">
          <Search size={16} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            placeholder="Type a command or search roles…"
          />
          <kbd className="kbd">ESC</kbd>
        </div>

        <div className="cmd-list">
          {items.length === 0 && <div className="cmd-empty">No matching commands or roles.</div>}
          {groups.map((group) => {
            const rows = items.filter((i) => i.group === group)
            if (rows.length === 0) return null
            return (
              <div key={group} className="cmd-group">
                <div className="cmd-group-label">{group}</div>
                {rows.map((item) => {
                  const idx = items.indexOf(item)
                  const Icon = item.icon
                  return (
                    <button
                      key={item.id}
                      className={`cmd-row ${idx === active ? 'active' : ''}`}
                      onMouseEnter={() => setActive(idx)}
                      onClick={() => {
                        item.onSelect()
                        onClose()
                      }}
                    >
                      <Icon size={15} className="cmd-row-icon" />
                      <span className="cmd-row-label">{item.label}</span>
                      {item.hint && <span className="cmd-row-hint">{item.hint}</span>}
                      {item.shortcut && <kbd className="kbd">{item.shortcut}</kbd>}
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
