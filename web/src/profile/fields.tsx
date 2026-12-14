import type { ReactNode } from 'react'
import type { Profile, ProfileSchemaOptions } from '../api'
import { csv, parseCsv } from './listText'
import { getPath, setPath, type FieldDef, type SectionDef } from '../schema/profileFields'

export type PanelProps = {
  profile: Profile
  options: ProfileSchemaOptions | null
  onChange: (p: Profile) => void
}

type FieldProps = {
  label: string
  help?: string
  wide?: boolean
  /** Use for groups of buttons where a wrapping <label> would be wrong. */
  group?: boolean
  children: ReactNode
}

export function Field({ label, help, wide, group, children }: FieldProps) {
  const className = `pf-field${wide ? ' wide' : ''}`
  const body = (
    <>
      <span className="pf-label">{label}</span>
      {children}
      {help && <span className="pf-help">{help}</span>}
    </>
  )
  return group ? (
    <div className={className} role="group" aria-label={label}>
      {body}
    </div>
  ) : (
    <label className={className}>{body}</label>
  )
}

export function Card({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="pf-card">
      <div className="pf-card-head">
        <div>
          <h2 className="pf-card-title">{title}</h2>
          {subtitle && <p className="pf-card-sub">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  )
}

type ChoiceOption = { value: string; title: string; blurb: string }

export function ChoiceCards({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: ChoiceOption[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="pf-choices" role="radiogroup" aria-label={label}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={value === opt.value}
          className="pf-choice"
          onClick={() => onChange(opt.value)}
        >
          <strong>{opt.title}</strong>
          <span>{opt.blurb}</span>
        </button>
      ))}
    </div>
  )
}

type FieldInputProps = {
  field: FieldDef
  profile: Profile
  options: ProfileSchemaOptions | null
  onChange: (p: Profile) => void
}

function FieldInput({ field, profile, options, onChange }: FieldInputProps) {
  const raw = getPath(profile, field.key)
  const list = field.optionsKey && options ? options[field.optionsKey] : []
  const commit = (value: unknown) => onChange(setPath(profile, field.key, value))

  if (field.kind === 'tri') {
    const current = raw === true ? 'Yes' : raw === false ? 'No' : ''
    return (
      <select
        value={current}
        onChange={(e) => commit(e.target.value === 'Yes' ? true : e.target.value === 'No' ? false : null)}
      >
        <option value="">Not set</option>
        {(list.length ? list : ['Yes', 'No']).map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    )
  }

  if (field.kind === 'select') {
    return (
      <select value={String(raw ?? '')} onChange={(e) => commit(e.target.value)}>
        <option value="">Choose…</option>
        {list.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    )
  }

  if (field.kind === 'textarea') {
    return (
      <textarea
        rows={4}
        value={String(raw ?? '')}
        placeholder={field.placeholder}
        onChange={(e) => commit(e.target.value)}
      />
    )
  }

  const isList = field.key.startsWith('preferences.') && field.kind === 'text' && typeof raw !== 'number'
  if (isList) {
    const items = Array.isArray(raw) ? (raw as string[]) : []
    return (
      <input
        value={csv(items)}
        placeholder={field.placeholder}
        onChange={(e) => commit(parseCsv(e.target.value))}
      />
    )
  }

  const isNumber = field.kind === 'number'
  const inputType = ['number', 'email', 'url', 'tel'].includes(field.kind) ? field.kind : 'text'
  return (
    <input
      type={inputType}
      value={raw == null ? '' : String(raw)}
      placeholder={field.placeholder}
      onChange={(e) => commit(isNumber ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)}
    />
  )
}

export function SchemaCard({
  section,
  profile,
  options,
  onChange,
  children,
}: {
  section: SectionDef
  profile: Profile
  options: ProfileSchemaOptions | null
  onChange: (p: Profile) => void
  children?: ReactNode
}) {
  return (
    <Card title={section.title} subtitle={section.blurb}>
      <div className="pf-grid">
        {section.fields.map((field) => (
          <Field key={field.key} label={field.label} help={field.help} wide={field.span === 2}>
            <FieldInput field={field} profile={profile} options={options} onChange={onChange} />
          </Field>
        ))}
      </div>
      {children}
    </Card>
  )
}
