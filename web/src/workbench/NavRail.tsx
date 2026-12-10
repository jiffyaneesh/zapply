import {
  Activity,
  Briefcase,
  Command,
  Layers,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Sun,
  UserRound,
} from 'lucide-react'
import type { NavView } from './types'

type Props = {
  view: NavView
  onViewChange: (v: NavView) => void
  attentionCount: number
  profileAttention: number
  timelineOpen: boolean
  onToggleTimeline: () => void
  onOpenPalette: () => void
  isDark: boolean
  onToggleTheme: () => void
  isActive: boolean
}

export function NavRail({
  view,
  onViewChange,
  attentionCount,
  profileAttention,
  timelineOpen,
  onToggleTimeline,
  onOpenPalette,
  isDark,
  onToggleTheme,
  isActive,
}: Props) {
  const navItems: Array<{
    id: NavView
    label: string
    icon: typeof Briefcase
    badge?: number
    mobileOnly?: boolean
  }> = [
    { id: 'workbench', label: 'Roles', icon: Briefcase, badge: attentionCount },
    { id: 'batch', label: 'Batch', icon: Layers },
    { id: 'timeline', label: 'Timeline', icon: Activity, mobileOnly: true },
    { id: 'profile', label: 'Profile', icon: UserRound, badge: profileAttention },
  ]

  return (
    <aside className="wb-rail" aria-label="Primary navigation">
      <div className="wb-brand" title="Zapply">
        <span className="wb-brand-mark" aria-hidden="true">
          Z
        </span>
      </div>

      <nav className="wb-rail-nav">
        {navItems.map(({ id, label, icon: Icon, badge, mobileOnly }) => (
          <button
            key={id}
            type="button"
            className={`wb-rail-btn ${view === id ? 'active' : ''} ${mobileOnly ? 'mobile-only' : ''}`}
            onClick={() => onViewChange(id)}
            title={label}
            aria-label={label}
            aria-current={view === id ? 'page' : undefined}
          >
            <Icon size={18} strokeWidth={1.5} />
            <span className="wb-rail-label">{label}</span>
            {!!badge && badge > 0 && (
              <span className="wb-rail-badge" aria-label={`${badge} needs attention`}>
                {badge > 99 ? '99' : badge}
              </span>
            )}
          </button>
        ))}
      </nav>

      <div className="wb-rail-foot">
        <button
          type="button"
          className="wb-rail-btn desktop-only"
          onClick={onOpenPalette}
          title="Command palette (⌘K)"
          aria-label="Open command palette"
        >
          <Command size={17} strokeWidth={1.5} />
        </button>

        <button
          type="button"
          className={`wb-rail-btn desktop-only ${timelineOpen ? 'active' : ''}`}
          onClick={onToggleTimeline}
          title={timelineOpen ? 'Hide agent timeline' : 'Show agent timeline'}
          aria-label={timelineOpen ? 'Hide agent timeline' : 'Show agent timeline'}
          aria-pressed={timelineOpen}
        >
          {timelineOpen ? (
            <PanelRightClose size={17} strokeWidth={1.5} />
          ) : (
            <PanelRightOpen size={17} strokeWidth={1.5} />
          )}
          {isActive && <span className="wb-rail-live" aria-hidden="true" />}
        </button>

        <button
          type="button"
          className="wb-rail-btn"
          onClick={onToggleTheme}
          title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {isDark ? <Sun size={17} strokeWidth={1.5} /> : <Moon size={17} strokeWidth={1.5} />}
        </button>
      </div>
    </aside>
  )
}
