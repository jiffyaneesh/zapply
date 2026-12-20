import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { AlertCircle, CheckCircle2, FileText, Info, Save, Sparkles } from 'lucide-react'
import { api, type Profile, type ProfileSchemaOptions, type Readiness } from '../api'
import { AnimatedTabs, Button } from '../ui'
import { CvStylePanel } from './CvStylePanel'
import { ExperiencePanel } from './ExperiencePanel'
import { BasicsPanel, PreferencesPanel } from './FactsPanels'
import { ImportPanel } from './ImportPanel'
import { KeysPanel } from './KeysPanel'
import { LetterStylePanel } from './LetterStylePanel'
import './profile.css'

type Props = {
  profile: Profile
  readiness: Readiness | null
  busy: string
  onChange: (p: Profile) => void
  onSave: () => void
  onParse: (text: string) => void
  onLlmUpdated?: () => void
}

const TABS = [
  { id: 'basics', label: 'Basics' },
  { id: 'experience', label: 'Experience' },
  { id: 'preferences', label: 'Preferences' },
  { id: 'letter', label: 'Letter style' },
  { id: 'cv', label: 'CV style' },
  { id: 'keys', label: 'AI keys' },
  { id: 'import', label: 'Import' },
] as const

type TabId = (typeof TABS)[number]['id']

function Banner({ tone, icon, title, children }: { tone: string; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className={`pf-banner ${tone}`} role="status">
      {icon}
      <div>
        <strong>{title}</strong>
        {children}
      </div>
    </div>
  )
}

function ReadinessBanner({ readiness }: { readiness: Readiness }) {
  if (!readiness.ready) {
    return (
      <Banner tone="bad" icon={<AlertCircle size={16} strokeWidth={1.5} />} title="Finish contact details before applying">
        Missing: {readiness.blocking.join(', ')}
      </Banner>
    )
  }
  if (readiness.recommended.length > 0) {
    return (
      <Banner tone="warn" icon={<Info size={16} strokeWidth={1.5} />} title="Recommended for fewer manual gaps">
        {readiness.recommended.join(' · ')}
      </Banner>
    )
  }
  return (
    <Banner tone="ok" icon={<CheckCircle2 size={16} strokeWidth={1.5} />} title="Ready to fill">
      Profile has the facts Zapply needs for Greenhouse, Lever and Ashby forms.
    </Banner>
  )
}

export default function ProfileEditor({
  profile,
  readiness,
  busy,
  onChange,
  onSave,
  onParse,
  onLlmUpdated,
}: Props) {
  const [tab, setTab] = useState<TabId>('basics')
  const [options, setOptions] = useState<ProfileSchemaOptions | null>(null)
  const reduced = useReducedMotion()

  useEffect(() => {
    api.profileSchema().then(setOptions).catch(() => setOptions(null))
  }, [])

  const panelProps = { profile, options, onChange }
  const hasBlocking = !!readiness && !readiness.ready

  return (
    <div className="pf-page">
      <header className="pf-header">
        <div>
          <h1 className="pf-title">Profile</h1>
          <p className="pf-subtitle">
            Verified facts, writing style and AI keys. Zapply only ever fills and tailors from what is here.
          </p>
        </div>
        <div className="pf-header-actions" data-tour="profile-actions">
          <a className="ui-btn" href={api.previewPdfUrl()} target="_blank" rel="noreferrer">
            <FileText size={14} strokeWidth={1.5} />
            Preview CV
          </a>
          <Button disabled={!!busy} onClick={() => api.seedDefaults().then(onChange)}>
            <Sparkles size={14} strokeWidth={1.5} />
            Seed answer bank
          </Button>
          <Button variant="primary" disabled={!!busy} onClick={onSave}>
            <Save size={14} strokeWidth={1.5} />
            {busy === 'save' ? 'Saving…' : 'Save profile'}
          </Button>
        </div>
      </header>

      {readiness && <ReadinessBanner readiness={readiness} />}

      <AnimatedTabs
        activeTab={tab}
        className="pf-tabs"
        role="tablist"
        aria-label="Profile sections"
        data-tour="profile-tabs"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`pf-tab-${t.id}`}
            data-tab={t.id}
            aria-selected={tab === t.id}
            aria-controls="pf-tabpanel"
            className="pf-tab"
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === 'basics' && hasBlocking && <span className="pf-tab-dot" aria-label="Needs attention" />}
          </button>
        ))}
      </AnimatedTabs>

      <div id="pf-tabpanel" className="pf-tabpanel" role="tabpanel" aria-labelledby={`pf-tab-${tab}`}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            className="pf-tabpanel-inner"
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: reduced ? 0 : 0.22, ease: [0.2, 0.8, 0.2, 1] }}
          >
            {tab === 'basics' && <BasicsPanel {...panelProps} />}
            {tab === 'experience' && <ExperiencePanel {...panelProps} />}
            {tab === 'preferences' && <PreferencesPanel {...panelProps} />}
            {tab === 'letter' && <LetterStylePanel {...panelProps} />}
            {tab === 'cv' && <CvStylePanel {...panelProps} />}
            {tab === 'keys' && <KeysPanel onLlmUpdated={onLlmUpdated} />}
            {tab === 'import' && <ImportPanel busy={busy} onParse={onParse} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
