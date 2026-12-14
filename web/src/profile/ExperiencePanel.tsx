import { Plus, Trash2 } from 'lucide-react'
import type { Education, WorkExperience } from '../api'
import { Button } from '../ui'
import { Card, Field, type PanelProps } from './fields'
import { csv, parseCsv } from './listText'

const EMPTY_ROLE: WorkExperience = {
  company: '',
  title: '',
  start_date: '',
  end_date: '',
  location: '',
  bullets: [],
}

const EMPTY_SCHOOL: Education = { school: '', degree: '', field: '', start_date: '', end_date: '' }

function replaceAt<T>(items: T[], index: number, patch: Partial<T>): T[] {
  return items.map((item, i) => (i === index ? { ...item, ...patch } : item))
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button size="sm" variant="ghost" onClick={onClick} aria-label={label}>
      <Trash2 size={13} strokeWidth={1.5} />
      Remove
    </Button>
  )
}

function WorkCard({ profile, onChange }: Pick<PanelProps, 'profile' | 'onChange'>) {
  const roles = profile.work_experience
  const patch = (i: number, p: Partial<WorkExperience>) =>
    onChange({ ...profile, work_experience: replaceAt(roles, i, p) })

  return (
    <Card
      title="Work experience"
      subtitle="Ground-truth roles used for matching and honest resume tailoring."
      actions={
        <Button
          size="sm"
          onClick={() => onChange({ ...profile, work_experience: [...roles, { ...EMPTY_ROLE }] })}
        >
          <Plus size={14} strokeWidth={1.5} />
          Add role
        </Button>
      }
    >
      <div className="pf-entries">
        {roles.length === 0 && <p className="pf-empty">No roles yet. Add one, or import a resume.</p>}
        {roles.map((role, i) => (
          <div className="pf-entry" key={i}>
            <div className="pf-entry-head">
              <span className="pf-entry-title">{role.title || role.company || `Role ${i + 1}`}</span>
              <RemoveButton
                label={`Remove role ${i + 1}`}
                onClick={() => onChange({ ...profile, work_experience: roles.filter((_, idx) => idx !== i) })}
              />
            </div>
            <div className="pf-grid">
              <Field label="Company">
                <input value={role.company} onChange={(e) => patch(i, { company: e.target.value })} />
              </Field>
              <Field label="Title">
                <input value={role.title} onChange={(e) => patch(i, { title: e.target.value })} />
              </Field>
              <Field label="Start">
                <input
                  value={role.start_date}
                  placeholder="Jan 2021"
                  onChange={(e) => patch(i, { start_date: e.target.value })}
                />
              </Field>
              <Field label="End" help="Write Present for a current role.">
                <input
                  value={role.end_date}
                  placeholder="Present"
                  onChange={(e) => patch(i, { end_date: e.target.value })}
                />
              </Field>
              <Field label="Bullets" help="One per line." wide>
                <textarea
                  rows={5}
                  value={(role.bullets || []).join('\n')}
                  onChange={(e) =>
                    patch(i, { bullets: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) })
                  }
                />
              </Field>
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}

function EducationCard({ profile, options, onChange }: PanelProps) {
  const schools = profile.education
  const patch = (i: number, p: Partial<Education>) =>
    onChange({ ...profile, education: replaceAt(schools, i, p) })

  return (
    <Card
      title="Education"
      subtitle="Degrees and graduation years for standard ATS education blocks."
      actions={
        <Button size="sm" onClick={() => onChange({ ...profile, education: [...schools, { ...EMPTY_SCHOOL }] })}>
          <Plus size={14} strokeWidth={1.5} />
          Add school
        </Button>
      }
    >
      <div className="pf-entries">
        {schools.length === 0 && <p className="pf-empty">No education added yet.</p>}
        {schools.map((school, i) => (
          <div className="pf-entry" key={i}>
            <div className="pf-entry-head">
              <span className="pf-entry-title">{school.school || `School ${i + 1}`}</span>
              <RemoveButton
                label={`Remove school ${i + 1}`}
                onClick={() => onChange({ ...profile, education: schools.filter((_, idx) => idx !== i) })}
              />
            </div>
            <div className="pf-grid">
              <Field label="School">
                <input value={school.school} onChange={(e) => patch(i, { school: e.target.value })} />
              </Field>
              <Field label="Degree">
                <select value={school.degree} onChange={(e) => patch(i, { degree: e.target.value })}>
                  <option value="">Choose…</option>
                  {(options?.degrees || []).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Field of study">
                <input value={school.field} onChange={(e) => patch(i, { field: e.target.value })} />
              </Field>
              <Field label="Graduation year">
                <input value={school.end_date} onChange={(e) => patch(i, { end_date: e.target.value })} />
              </Field>
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}

function SkillsCard({ profile, onChange }: Pick<PanelProps, 'profile' | 'onChange'>) {
  return (
    <Card title="Skills" subtitle="Comma-separated. Used by the match scorer and resume tailoring.">
      <Field label="Skills">
        <input
          value={csv(profile.skills)}
          placeholder="Python, FastAPI, TypeScript, PostgreSQL…"
          onChange={(e) => onChange({ ...profile, skills: parseCsv(e.target.value) })}
        />
      </Field>
    </Card>
  )
}

export function ExperiencePanel(props: PanelProps) {
  return (
    <div className="pf-panel">
      <WorkCard profile={props.profile} onChange={props.onChange} />
      <EducationCard {...props} />
      <SkillsCard profile={props.profile} onChange={props.onChange} />
    </div>
  )
}
