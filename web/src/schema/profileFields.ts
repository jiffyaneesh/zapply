/** Declarative profile UI schema — drives dropdowns and section layout without hardcoding every input.
 * Importers: profile/fields.tsx and profile panels. Consumes GET /api/profile/schema option lists.
 * User asked for flexible UI schema, dropdowns, robust profile model.
 */

export type FieldKind = 'text' | 'email' | 'tel' | 'url' | 'select' | 'textarea' | 'number' | 'date' | 'tri'

export type FieldDef = {
  key: string
  label: string
  kind: FieldKind
  optionsKey?: 'countries' | 'us_states' | 'referral_sources' | 'degrees' | 'yes_no'
  placeholder?: string
  span?: 1 | 2
  help?: string
}

export type SectionDef = {
  id: string
  title: string
  blurb: string
  fields: FieldDef[]
}

export const CONTACT_SECTION: SectionDef = {
  id: 'contact',
  title: 'Contact',
  blurb: 'Required before any fill. These map straight onto ATS name/email/phone fields.',
  fields: [
    { key: 'personal.first_name', label: 'First name', kind: 'text' },
    { key: 'personal.last_name', label: 'Last name', kind: 'text' },
    { key: 'personal.email', label: 'Email', kind: 'email' },
    { key: 'personal.phone', label: 'Phone', kind: 'tel', placeholder: '+1 …' },
    { key: 'personal.city', label: 'City', kind: 'text' },
    { key: 'personal.state', label: 'State / region', kind: 'select', optionsKey: 'us_states' },
    { key: 'personal.country', label: 'Country', kind: 'select', optionsKey: 'countries' },
    { key: 'personal.zip_code', label: 'ZIP / postal', kind: 'text' },
    { key: 'personal.address', label: 'Street address', kind: 'text', span: 2 },
  ],
}

export const LINKS_SECTION: SectionDef = {
  id: 'links',
  title: 'Links & role',
  blurb: 'Used for LinkedIn/GitHub fields and “current company” questions.',
  fields: [
    { key: 'personal.linkedin_url', label: 'LinkedIn URL', kind: 'url', span: 2 },
    { key: 'personal.github_url', label: 'GitHub URL', kind: 'url' },
    { key: 'personal.website', label: 'Website / portfolio', kind: 'url' },
    { key: 'personal.current_company', label: 'Current company', kind: 'text', help: 'Leave blank if unemployed' },
    { key: 'personal.current_title', label: 'Current title', kind: 'text' },
    { key: 'headline', label: 'Headline', kind: 'text', span: 2 },
    { key: 'summary', label: 'Summary', kind: 'textarea', span: 2 },
  ],
}

export const AUTOMATION_SECTION: SectionDef = {
  id: 'automation',
  title: 'Automation defaults',
  blurb: 'Answer once — Zapply seeds the answer bank so common ATS questions fill themselves.',
  fields: [
    {
      key: 'personal.referral_source',
      label: 'How you usually hear about jobs',
      kind: 'select',
      optionsKey: 'referral_sources',
    },
    {
      key: 'personal.earliest_start',
      label: 'Earliest start date',
      kind: 'text',
      placeholder: 'MM/DD/YYYY or Immediately',
    },
    {
      key: 'personal.portfolio_password',
      label: 'Portfolio password',
      kind: 'text',
      placeholder: 'N/A',
      help: 'Sent as N/A when blank',
    },
    {
      key: 'personal.open_to_hybrid_office',
      label: 'OK with hybrid / local office days?',
      kind: 'tri',
      optionsKey: 'yes_no',
      help: 'Maps to “3 days in office” style questions',
    },
  ],
}

export const PREFS_SECTION: SectionDef = {
  id: 'prefs',
  title: 'Search preferences',
  blurb: 'Drive match scoring and work-auth answers.',
  fields: [
    { key: 'preferences.titles', label: 'Target titles (comma-separated)', kind: 'text', span: 2 },
    { key: 'preferences.locations', label: 'Preferred locations', kind: 'text', span: 2 },
    { key: 'preferences.keywords_include', label: 'Include keywords', kind: 'text' },
    { key: 'preferences.keywords_exclude', label: 'Exclude keywords', kind: 'text' },
    { key: 'preferences.min_salary', label: 'Minimum salary (USD)', kind: 'number' },
    { key: 'preferences.min_match_score', label: 'Min match score', kind: 'number' },
  ],
}

export const PROFILE_SECTIONS = [CONTACT_SECTION, LINKS_SECTION, AUTOMATION_SECTION, PREFS_SECTION]

export function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((cur, part) => {
    if (cur && typeof cur === 'object') return (cur as Record<string, unknown>)[part]
    return undefined
  }, obj)
}

export function setPath<T extends object>(obj: T, path: string, value: unknown): T {
  const parts = path.split('.')
  const root = structuredClone(obj) as Record<string, unknown>
  let cur: Record<string, unknown> = root
  for (let i = 0; i < parts.length - 1; i++) {
    const next = cur[parts[i]]
    if (!next || typeof next !== 'object') cur[parts[i]] = {}
    cur = cur[parts[i]] as Record<string, unknown>
  }
  cur[parts[parts.length - 1]] = value
  return root as T
}
