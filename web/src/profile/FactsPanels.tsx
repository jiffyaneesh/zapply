import {
  AUTOMATION_SECTION,
  CONTACT_SECTION,
  LINKS_SECTION,
  PREFS_SECTION,
} from '../schema/profileFields'
import type { Profile } from '../api'
import { Label, Switch } from '../ui'
import { SchemaCard, type PanelProps } from './fields'
import { LocationFields } from './LocationFields'

type ToggleKey = 'remote_ok' | 'work_authorized_us' | 'needs_sponsorship'

const PREFERENCE_TOGGLES: { key: ToggleKey; label: string }[] = [
  { key: 'remote_ok', label: 'Remote OK' },
  { key: 'work_authorized_us', label: 'Authorized to work (US)' },
  { key: 'needs_sponsorship', label: 'Needs sponsorship' },
]

function withPreference(profile: Profile, key: ToggleKey, value: boolean): Profile {
  return { ...profile, preferences: { ...profile.preferences, [key]: value } }
}

export function BasicsPanel(props: PanelProps) {
  return (
    <div className="pf-panel">
      <SchemaCard section={CONTACT_SECTION} {...props} embed={<LocationFields {...props} />} />
      <SchemaCard section={LINKS_SECTION} {...props} />
    </div>
  )
}

export function PreferencesPanel(props: PanelProps) {
  const { profile, onChange } = props
  return (
    <div className="pf-panel">
      <SchemaCard section={PREFS_SECTION} {...props}>
        <div className="pf-checks">
          {PREFERENCE_TOGGLES.map(({ key, label }) => (
            <div className="pf-check" key={key}>
              <Switch
                id={`pf-pref-${key}`}
                checked={profile.preferences[key]}
                onCheckedChange={(checked) => onChange(withPreference(profile, key, checked))}
              />
              <Label htmlFor={`pf-pref-${key}`} className="text-[13px] text-foreground cursor-pointer">
                {label}
              </Label>
            </div>
          ))}
        </div>
      </SchemaCard>
      <SchemaCard section={AUTOMATION_SECTION} {...props} />
    </div>
  )
}
