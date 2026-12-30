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
  KeyRound,
} from 'lucide-react'
import { GuideToggle } from '@/components/tour/GuideToggle'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui'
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
    { id: 'account', label: 'Account', icon: KeyRound },
  ]

  return (
    <aside className="wb-rail" aria-label="Primary navigation">
      <div className="wb-brand" title="Zapply">
        <span className="wb-brand-mark" aria-hidden="true">
          Z
        </span>
      </div>

      <nav className="wb-rail-nav" data-tour="nav-rail">
        {navItems.map(({ id, label, icon: Icon, badge, mobileOnly }) => (
          <Tooltip key={id}>
            <TooltipTrigger asChild>
              <button
                type="button"
                className={`wb-rail-btn ${view === id ? 'active' : ''} ${mobileOnly ? 'mobile-only' : ''}`}
                onClick={() => onViewChange(id)}
                aria-label={label}
                aria-current={view === id ? 'page' : undefined}
                data-tour={`nav-${id}`}
              >
                <Icon size={18} strokeWidth={1.5} />
                <span className="wb-rail-label">{label}</span>
                {!!badge && badge > 0 && (
                  <span className="wb-rail-badge" aria-label={`${badge} needs attention`}>
                    {badge > 99 ? '99' : badge}
                  </span>
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">{label}</TooltipContent>
          </Tooltip>
        ))}
      </nav>

      <div className="wb-rail-foot">
        <GuideToggle />

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="wb-rail-btn desktop-only"
              onClick={onOpenPalette}
              aria-label="Open command palette"
              data-tour="cmd-palette"
            >
              <Command size={17} strokeWidth={1.5} />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">Command palette (⌘K)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className={`wb-rail-btn desktop-only ${timelineOpen ? 'active' : ''}`}
              onClick={onToggleTimeline}
              aria-label={timelineOpen ? 'Hide agent timeline' : 'Show agent timeline'}
              aria-pressed={timelineOpen}
              data-tour="timeline-toggle"
            >
              {timelineOpen ? (
                <PanelRightClose size={17} strokeWidth={1.5} />
              ) : (
                <PanelRightOpen size={17} strokeWidth={1.5} />
              )}
              {isActive && <span className="wb-rail-live" aria-hidden="true" />}
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {timelineOpen ? 'Hide agent timeline (])' : 'Show agent timeline (])'}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="wb-rail-btn"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {isDark ? <Sun size={17} strokeWidth={1.5} /> : <Moon size={17} strokeWidth={1.5} />}
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {isDark ? 'Light theme' : 'Dark theme'}
          </TooltipContent>
        </Tooltip>
      </div>
    </aside>
  )
}
