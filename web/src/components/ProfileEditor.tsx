import { useEffect, useState } from 'react'
import {
  api,
  type Education,
  type Profile,
  type ProfileSchemaOptions,
  type Readiness,
  type WorkExperience,
} from '../api'
import { PROFILE_SECTIONS, getPath, setPath, type FieldDef } from '../schema/profileFields'

type Props = {
  profile: Profile
  readiness: Readiness | null
  busy: string
  onChange: (p: Profile) => void
  onSave: () => void
  onParse: (text: string) => void
  toast: string
}

function csv(v: string[] | undefined) {
  return (v || []).join(', ')
}

function parseCsv(v: string) {
  return v.split(',').map((s) => s.trim()).filter(Boolean)
}

function FieldInput({
  field,
  profile,
  options,
  onChange,
}: {
  field: FieldDef
  profile: Profile
  options: ProfileSchemaOptions | null
  onChange: (p: Profile) => void
}) {
  const raw = getPath(profile, field.key)
  const list = field.optionsKey && options ? options[field.optionsKey] : []

  if (field.kind === 'tri') {
    const val = raw === true ? 'Yes' : raw === false ? 'No' : ''
    return (
      <select
        value={val}
        onChange={(e) => {
          const next =
            e.target.value === 'Yes' ? true : e.target.value === 'No' ? false : null
          onChange(setPath(profile, field.key, next))
        }}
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
      <select
        value={String(raw ?? '')}
        onChange={(e) => onChange(setPath(profile, field.key, e.target.value))}
      >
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
        value={String(raw ?? '')}
        placeholder={field.placeholder}
        onChange={(e) => onChange(setPath(profile, field.key, e.target.value))}
      />
    )
  }

  if (field.key.startsWith('preferences.') && typeof raw !== 'number' && field.kind === 'text') {
    const arr = Array.isArray(raw) ? (raw as string[]) : []
    return (
      <input
        value={csv(arr)}
        placeholder={field.placeholder}
        onChange={(e) => onChange(setPath(profile, field.key, parseCsv(e.target.value)))}
      />
    )
  }

  return (
    <input
      type={field.kind === 'number' ? 'number' : field.kind === 'email' ? 'email' : field.kind === 'url' ? 'url' : field.kind === 'tel' ? 'tel' : 'text'}
      value={raw == null ? '' : String(raw)}
      placeholder={field.placeholder}
      onChange={(e) => {
        const v =
          field.kind === 'number'
            ? e.target.value === ''
              ? null
              : Number(e.target.value)
            : e.target.value
        onChange(setPath(profile, field.key, v))
      }}
    />
  )
}

export default function ProfileEditor({
  profile,
  readiness,
  busy,
  onChange,
  onSave,
  onParse,
  toast,
}: Props) {
  const [options, setOptions] = useState<ProfileSchemaOptions | null>(null)
  const [resumePaste, setResumePaste] = useState('')

  useEffect(() => {
    api.profileSchema().then(setOptions).catch(() => setOptions(null))
  }, [])

  function patchWork(i: number, patch: Partial<WorkExperience>) {
    const work = profile.work_experience.map((w, idx) => (idx === i ? { ...w, ...patch } : w))
    onChange({ ...profile, work_experience: work })
  }

  function patchEdu(i: number, patch: Partial<Education>) {
    const education = profile.education.map((e, idx) => (idx === i ? { ...e, ...patch } : e))
    onChange({ ...profile, education })
  }

  return (
    <>
      <div className="header">
        <div>
          <h1>Profile</h1>
          <p>Facts for matching and form fill. Answer automation defaults once — never invent experience.</p>
        </div>
        <div className="actions">
          <button className="btn" disabled={!!busy} onClick={() => api.seedDefaults().then(onChange)}>
            Seed answer bank
          </button>
          <button className="btn primary" disabled={!!busy} onClick={onSave}>
            {busy === 'save' ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      </div>

      {readiness && !readiness.ready && (
        <div className="banner bad">
          <div>
            <strong>Finish contact details before applying</strong>
            <span>Missing: {readiness.blocking.join(', ')}</span>
          </div>
        </div>
      )}
      {readiness?.ready && readiness.recommended.length > 0 && (
        <div className="banner">
          <div>
            <strong>Recommended for fewer gaps</strong>
            <span>{readiness.recommended.join(' · ')}</span>
          </div>
        </div>
      )}
      {readiness?.ready && readiness.recommended.length === 0 && (
        <div className="banner ok">
          <div>
            <strong>Ready to fill</strong>
            <span>Profile has the facts Zapply needs for Greenhouse, Lever and Ashby forms.</span>
          </div>
        </div>
      )}

      <div className="panel" style={{ marginBottom: 14 }}>
        <h2 className="section-title">Paste resume → parse</h2>
        <div className="field">
          <textarea
            value={resumePaste}
            onChange={(e) => setResumePaste(e.target.value)}
            placeholder="Paste plain-text resume…"
          />
        </div>
        <button
          className="btn"
          disabled={!!busy || resumePaste.trim().length < 40}
          onClick={() => {
            onParse(resumePaste)
            setResumePaste('')
          }}
        >
          {busy === 'parse' ? 'Parsing…' : 'Parse into profile'}
        </button>
      </div>

      {PROFILE_SECTIONS.map((section) => (
        <div className="panel" key={section.id} style={{ marginBottom: 14 }}>
          <h2 className="section-title">{section.title}</h2>
          <p className="muted" style={{ marginTop: -6, marginBottom: 14 }}>
            {section.blurb}
          </p>
          <div className="grid-2">
            {section.fields.map((field) => (
              <div
                className="field"
                key={field.key}
                style={field.span === 2 ? { gridColumn: '1 / -1' } : undefined}
              >
                <label>{field.label}</label>
                <FieldInput field={field} profile={profile} options={options} onChange={onChange} />
                {field.help && <span className="small muted">{field.help}</span>}
              </div>
            ))}
          </div>

          {section.id === 'prefs' && (
            <div className="grid-2" style={{ marginTop: 4 }}>
              <label>
                <input
                  type="checkbox"
                  checked={profile.preferences.remote_ok}
                  onChange={(e) =>
                    onChange({
                      ...profile,
                      preferences: { ...profile.preferences, remote_ok: e.target.checked },
                    })
                  }
                />{' '}
                Remote OK
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={profile.preferences.work_authorized_us}
                  onChange={(e) =>
                    onChange({
                      ...profile,
                      preferences: { ...profile.preferences, work_authorized_us: e.target.checked },
                    })
                  }
                />{' '}
                Authorized to work (US)
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={profile.preferences.needs_sponsorship}
                  onChange={(e) =>
                    onChange({
                      ...profile,
                      preferences: { ...profile.preferences, needs_sponsorship: e.target.checked },
                    })
                  }
                />{' '}
                Needs sponsorship
              </label>
            </div>
          )}
        </div>
      ))}

      <div className="panel" style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 className="section-title" style={{ margin: 0 }}>Work experience</h2>
          <button
            className="btn"
            onClick={() =>
              onChange({
                ...profile,
                work_experience: [
                  ...profile.work_experience,
                  { company: '', title: '', start_date: '', end_date: '', location: '', bullets: [] },
                ],
              })
            }
          >
            Add role
          </button>
        </div>
        <div className="list-editor">
          {profile.work_experience.length === 0 && <p className="muted">No roles yet.</p>}
          {profile.work_experience.map((w, i) => (
            <div className="list-card" key={i}>
              <div className="row">
                <strong className="small">Role {i + 1}</strong>
                <button
                  className="btn ghost"
                  onClick={() =>
                    onChange({
                      ...profile,
                      work_experience: profile.work_experience.filter((_, idx) => idx !== i),
                    })
                  }
                >
                  Remove
                </button>
              </div>
              <div className="grid-2">
                <div className="field">
                  <label>Company</label>
                  <input value={w.company} onChange={(e) => patchWork(i, { company: e.target.value })} />
                </div>
                <div className="field">
                  <label>Title</label>
                  <input value={w.title} onChange={(e) => patchWork(i, { title: e.target.value })} />
                </div>
                <div className="field">
                  <label>Start</label>
                  <input value={w.start_date} onChange={(e) => patchWork(i, { start_date: e.target.value })} />
                </div>
                <div className="field">
                  <label>End (Present if current)</label>
                  <input value={w.end_date} onChange={(e) => patchWork(i, { end_date: e.target.value })} />
                </div>
                <div className="field" style={{ gridColumn: '1 / -1' }}>
                  <label>Bullets (one per line)</label>
                  <textarea
                    value={(w.bullets || []).join('\n')}
                    onChange={(e) =>
                      patchWork(i, {
                        bullets: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean),
                      })
                    }
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 className="section-title" style={{ margin: 0 }}>Education</h2>
          <button
            className="btn"
            onClick={() =>
              onChange({
                ...profile,
                education: [
                  ...profile.education,
                  { school: '', degree: '', field: '', start_date: '', end_date: '' },
                ],
              })
            }
          >
            Add school
          </button>
        </div>
        <div className="list-editor">
          {profile.education.map((ed, i) => (
            <div className="list-card" key={i}>
              <div className="row">
                <strong className="small">School {i + 1}</strong>
                <button
                  className="btn ghost"
                  onClick={() =>
                    onChange({
                      ...profile,
                      education: profile.education.filter((_, idx) => idx !== i),
                    })
                  }
                >
                  Remove
                </button>
              </div>
              <div className="grid-2">
                <div className="field">
                  <label>School</label>
                  <input value={ed.school} onChange={(e) => patchEdu(i, { school: e.target.value })} />
                </div>
                <div className="field">
                  <label>Degree</label>
                  <select value={ed.degree} onChange={(e) => patchEdu(i, { degree: e.target.value })}>
                    <option value="">Choose…</option>
                    {(options?.degrees || []).map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Field</label>
                  <input value={ed.field} onChange={(e) => patchEdu(i, { field: e.target.value })} />
                </div>
                <div className="field">
                  <label>Graduation year</label>
                  <input value={ed.end_date} onChange={(e) => patchEdu(i, { end_date: e.target.value })} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="panel" style={{ marginTop: 14 }}>
        <h2 className="section-title">Skills</h2>
        <div className="field">
          <input
            value={csv(profile.skills)}
            onChange={(e) => onChange({ ...profile, skills: parseCsv(e.target.value) })}
            placeholder="Python, FastAPI, …"
          />
        </div>
      </div>

      {toast && <p className="toast">{toast}</p>}
    </>
  )
}
