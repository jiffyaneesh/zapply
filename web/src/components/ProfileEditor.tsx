import { useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  FileText,
  Info,
  KeyRound,
  LayoutTemplate,
  PenTool,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react'
import {
  api,
  type CvStyle,
  type Education,
  type LlmSettings,
  type LlmTestResult,
  type Profile,
  type ProfileSchemaOptions,
  type Readiness,
  type WorkExperience,
  type WritingStyle,
} from '../api'
import { PROFILE_SECTIONS, getPath, setPath, type FieldDef } from '../schema/profileFields'

type Props = {
  profile: Profile
  readiness: Readiness | null
  busy: string
  onChange: (p: Profile) => void
  onSave: () => void
  onParse: (text: string) => void
  onLlmUpdated?: () => void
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
  onLlmUpdated,
}: Props) {
  const [options, setOptions] = useState<ProfileSchemaOptions | null>(null)
  const [resumePaste, setResumePaste] = useState('')
  const [llm, setLlm] = useState<LlmSettings | null>(null)
  const [groqKeyInput, setGroqKeyInput] = useState('')
  const [geminiKeyInput, setGeminiKeyInput] = useState('')
  const [groqModel, setGroqModel] = useState('openai/gpt-oss-120b')
  const [geminiModel, setGeminiModel] = useState('gemini-3.5-flash')
  const [llmBusy, setLlmBusy] = useState<'save' | 'test' | ''>('')
  const [llmNotice, setLlmNotice] = useState<{ text: string; danger?: boolean } | null>(null)
  const [testResults, setTestResults] = useState<Partial<Record<'groq' | 'gemini', LlmTestResult>> | null>(null)

  useEffect(() => {
    api.profileSchema().then(setOptions).catch(() => setOptions(null))
    api
      .getLlmSettings()
      .then((s) => {
        setLlm(s)
        setGroqModel(s.groq_model)
        setGeminiModel(s.gemini_model)
      })
      .catch(() => setLlm(null))
  }, [])

  const writingStyle: WritingStyle = profile.writing_style || {
    cover_letter_policy: 'auto',
    tone: 'Direct, crisp, technical',
    length: 'short',
    structure: 'Hook -> 2 concrete proof points -> Why this team -> Clean close',
    themes: [],
    avoid_phrases: ['passionate about', 'thrilled to apply', 'synergy'],
    custom_instructions: '',
    sample_letter: '',
  }

  const cvStyle: CvStyle = profile.cv_style || {
    template: 'modern',
    font: 'helvetica',
    accent_color: 'slate',
    density: 'balanced',
    bullet_style: 'Action verb + measurable outcome + tech stack',
    max_bullets_per_role: 4,
    section_order: ['summary', 'experience', 'skills', 'education'],
    custom_instructions: '',
  }

  function patchWriting(patch: Partial<WritingStyle>) {
    onChange({ ...profile, writing_style: { ...writingStyle, ...patch } })
  }

  function patchCv(patch: Partial<CvStyle>) {
    onChange({ ...profile, cv_style: { ...cvStyle, ...patch } })
  }

  function moveSection(index: number, delta: -1 | 1) {
    const order = [...(cvStyle.section_order || ['summary', 'experience', 'skills', 'education'])]
    const next = index + delta
    if (next < 0 || next >= order.length) return
    ;[order[index], order[next]] = [order[next], order[index]]
    patchCv({ section_order: order })
  }

  async function saveLlmKeys() {
    setLlmBusy('save')
    setLlmNotice(null)
    try {
      const updated = await api.putLlmSettings({
        groq_api_key: groqKeyInput.trim() || undefined,
        gemini_api_key: geminiKeyInput.trim() || undefined,
        groq_model: groqModel.trim() || undefined,
        gemini_model: geminiModel.trim() || undefined,
      })
      setLlm(updated)
      setGroqKeyInput('')
      setGeminiKeyInput('')
      setLlmNotice({ text: 'Saved API keys & models to local .env and reloaded router.' })
      onLlmUpdated?.()
    } catch (err) {
      setLlmNotice({ text: String(err), danger: true })
    } finally {
      setLlmBusy('')
    }
  }

  async function testLlmKeys() {
    setLlmBusy('test')
    setLlmNotice(null)
    try {
      const res = await api.testLlmSettings('both')
      setLlm(res.llm)
      setTestResults(res.results)
      onLlmUpdated?.()
    } catch (err) {
      setLlmNotice({ text: String(err), danger: true })
    } finally {
      setLlmBusy('')
    }
  }

  function patchWork(i: number, patch: Partial<WorkExperience>) {
    const work = profile.work_experience.map((w, idx) => (idx === i ? { ...w, ...patch } : w))
    onChange({ ...profile, work_experience: work })
  }

  function patchEdu(i: number, patch: Partial<Education>) {
    const education = profile.education.map((e, idx) => (idx === i ? { ...e, ...patch } : e))
    onChange({ ...profile, education })
  }

  const cvTemplates = options?.cv_templates || [
    { value: 'modern', label: 'Modern', blurb: 'Clean left header, accent rules, scannable hierarchy' },
    { value: 'classic', label: 'Classic', blurb: 'Centered traditional layout with crisp rules' },
    { value: 'compact', label: 'Compact', blurb: 'Tight margins built for dense 1-page resumes' },
    { value: 'executive', label: 'Executive', blurb: 'Bold accent stripe, prominent summary, right dates' },
  ]

  const cvAccents = options?.cv_accents || [
    { value: 'slate', label: 'Slate', hex: '#334155' },
    { value: 'blue', label: 'Cobalt Blue', hex: '#1d4ed8' },
    { value: 'teal', label: 'Deep Teal', hex: '#0f766e' },
    { value: 'charcoal', label: 'Charcoal', hex: '#18181b' },
  ]

  const letterPolicies = options?.cover_letter_policies || [
    { value: 'auto', label: 'Auto (write only when role benefits or asks)' },
    { value: 'always', label: 'Always write a tailored letter' },
    { value: 'never', label: 'Never write a cover letter' },
  ]

  return (
    <>
      <header className="page-header">
        <div className="page-header-left">
          <div className="page-mark">
            <UserRound size={18} />
          </div>
          <div>
            <h1>Profile, Style &amp; AI Keys</h1>
            <p>Configure Gemini/Groq keys, define your CV &amp; letter style, and maintain verified facts.</p>
          </div>
        </div>
        <div className="actions">
          <a className="btn" href={api.previewPdfUrl()} target="_blank" rel="noreferrer">
            <FileText size={15} />
            Preview CV PDF
          </a>
          <button className="btn" disabled={!!busy} onClick={() => api.seedDefaults().then(onChange)}>
            <Sparkles size={15} />
            Seed answer bank
          </button>
          <button className="btn primary" disabled={!!busy} onClick={onSave}>
            <Save size={15} />
            {busy === 'save' ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      </header>

      {/* AI Providers & API Keys */}
      <section className="section">
        <div className="section-head">
          <div>
            <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <KeyRound size={15} />
              AI Providers &amp; API Keys (Gemini + Groq)
            </h2>
            <p className="section-sub">
              Stored locally in <code>.env</code> (gitignored). Keys are never returned in plaintext; router reloads immediately.
            </p>
          </div>
          <div className="actions">
            <button className="btn sm" disabled={!!llmBusy} onClick={testLlmKeys}>
              <RefreshCw size={13} className={llmBusy === 'test' ? 'orb-spin' : ''} />
              {llmBusy === 'test' ? 'Testing…' : 'Test live keys'}
            </button>
            <button className="btn sm primary" disabled={!!llmBusy} onClick={saveLlmKeys}>
              <Save size={13} />
              {llmBusy === 'save' ? 'Saving…' : 'Save keys & models'}
            </button>
          </div>
        </div>

        <div className="grid-2">
          <div className="list-card">
            <div className="list-card-head">
              <strong>Gemini (Tailoring &amp; Writing)</strong>
              <span className={`tag ${llm?.gemini ? 'tag-green' : 'tag-amber'}`}>
                {llm?.gemini ? `Configured · ${llm.gemini_masked}` : 'Not set'}
              </span>
            </div>
            <div className="field">
              <label>Gemini API key</label>
              <input
                type="password"
                value={geminiKeyInput}
                onChange={(e) => setGeminiKeyInput(e.target.value)}
                placeholder={llm?.gemini ? 'Leave blank to keep existing key' : 'AIza…'}
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label>Gemini model</label>
              <select value={geminiModel} onChange={(e) => setGeminiModel(e.target.value)}>
                {(llm?.gemini_models || ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-pro']).map(
                  (m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ),
                )}
                {!((llm?.gemini_models || []).includes(geminiModel)) && geminiModel && (
                  <option value={geminiModel}>{geminiModel}</option>
                )}
              </select>
            </div>
            {testResults?.gemini && (
              <div className={`trace-detail-row ${testResults.gemini.ok ? 'ok' : 'bad'}`}>
                {testResults.gemini.ok
                  ? `Connected (${testResults.gemini.model}) in ${testResults.gemini.latency_ms}ms`
                  : `Failed: ${testResults.gemini.error}`}
              </div>
            )}
          </div>

          <div className="list-card">
            <div className="list-card-head">
              <strong>Groq (Fast Scoring &amp; Fallback)</strong>
              <span className={`tag ${llm?.groq ? 'tag-green' : 'tag-amber'}`}>
                {llm?.groq ? `Configured · ${llm.groq_masked}` : 'Not set'}
              </span>
            </div>
            <div className="field">
              <label>Groq API key</label>
              <input
                type="password"
                value={groqKeyInput}
                onChange={(e) => setGroqKeyInput(e.target.value)}
                placeholder={llm?.groq ? 'Leave blank to keep existing key' : 'gsk_…'}
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label>Groq model</label>
              <select value={groqModel} onChange={(e) => setGroqModel(e.target.value)}>
                {(llm?.groq_models || ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant']).map(
                  (m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ),
                )}
                {!((llm?.groq_models || []).includes(groqModel)) && groqModel && (
                  <option value={groqModel}>{groqModel}</option>
                )}
              </select>
            </div>
            {testResults?.groq && (
              <div className={`trace-detail-row ${testResults.groq.ok ? 'ok' : 'bad'}`}>
                {testResults.groq.ok
                  ? `Connected (${testResults.groq.model}) in ${testResults.groq.latency_ms}ms`
                  : `Failed: ${testResults.groq.error}`}
              </div>
            )}
          </div>
        </div>

        {llmNotice && (
          <div className={`banner ${llmNotice.danger ? 'bad' : 'ok'}`} style={{ marginTop: '0.75rem' }}>
            <div className="banner-body">
              {llmNotice.danger ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
              <span>{llmNotice.text}</span>
            </div>
          </div>
        )}
      </section>

      {/* Letter Writing Style */}
      <section className="section">
        <div className="section-head">
          <div>
            <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <PenTool size={15} />
              Letter Writing Style &amp; Cover Letter Policy
            </h2>
            <p className="section-sub">
              Shapes cover letters and open-ended ATS answers. Save profile to apply on the next Tailor or Prep run.
            </p>
          </div>
        </div>

        <div className="grid-2">
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>When should Zapply write a cover letter?</label>
            <div className="style-option-grid cols-3">
              {letterPolicies.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`style-card ${writingStyle.cover_letter_policy === opt.value ? 'active' : ''}`}
                  onClick={() => patchWriting({ cover_letter_policy: opt.value })}
                >
                  <strong style={{ textTransform: 'capitalize' }}>{opt.value}</strong>
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Voice &amp; tone</label>
            <input
              list="writing-tone-presets"
              value={writingStyle.tone}
              onChange={(e) => patchWriting({ tone: e.target.value })}
              placeholder="Direct, crisp, technical"
            />
            <datalist id="writing-tone-presets">
              {(options?.writing_tones || []).map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>

          <div className="field">
            <label>Target length</label>
            <select
              value={writingStyle.length}
              onChange={(e) => patchWriting({ length: e.target.value as WritingStyle['length'] })}
            >
              {(
                options?.letter_lengths || [
                  { value: 'short', label: 'Short (120–180 words)' },
                  { value: 'medium', label: 'Medium (200–280 words)' },
                  { value: 'detailed', label: 'Detailed (300–400 words)' },
                ]
              ).map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>Letter structure blueprint</label>
            <input
              value={writingStyle.structure}
              onChange={(e) => patchWriting({ structure: e.target.value })}
              placeholder="Hook -> 2 concrete proof points -> Why this team -> Clean close"
            />
          </div>

          <div className="field">
            <label>Core themes to emphasize (comma-separated)</label>
            <input
              value={csv(writingStyle.themes)}
              onChange={(e) => patchWriting({ themes: parseCsv(e.target.value) })}
              placeholder="ownership, reliability, shipping velocity"
            />
          </div>

          <div className="field">
            <label>Clichés / phrases to ban (comma-separated)</label>
            <input
              value={csv(writingStyle.avoid_phrases)}
              onChange={(e) => patchWriting({ avoid_phrases: parseCsv(e.target.value) })}
              placeholder="passionate about, thrilled to apply, synergy"
            />
          </div>

          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>Custom writing rules</label>
            <textarea
              value={writingStyle.custom_instructions}
              onChange={(e) => patchWriting({ custom_instructions: e.target.value })}
              placeholder="e.g. Never open with 'I am writing to express my interest'. Lead with a concrete system I built."
              rows={2}
            />
          </div>

          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>Sample letter (voice reference)</label>
            <textarea
              value={writingStyle.sample_letter}
              onChange={(e) => patchWriting({ sample_letter: e.target.value })}
              placeholder="Paste a cover letter or note you actually wrote. The AI mimics your sentence rhythm and directness without copying old company details."
              rows={4}
            />
          </div>
        </div>
      </section>

      {/* CV Style & Layout */}
      <section className="section">
        <div className="section-head">
          <div>
            <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <LayoutTemplate size={15} />
              CV Style, Layout &amp; Bullet Rules
            </h2>
            <p className="section-sub">
              Controls both how the AI rewrites resume bullets and how the tailored PDF is typeset.
            </p>
          </div>
          <a className="btn sm" href={api.previewPdfUrl()} target="_blank" rel="noreferrer">
            <ExternalLink size={13} />
            Open Master CV PDF
          </a>
        </div>

        <div className="grid-2">
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>PDF template</label>
            <div className="style-option-grid cols-4">
              {cvTemplates.map((tpl) => (
                <button
                  key={tpl.value}
                  type="button"
                  className={`style-card ${cvStyle.template === tpl.value ? 'active' : ''}`}
                  onClick={() => patchCv({ template: tpl.value as CvStyle['template'] })}
                >
                  <strong>{tpl.label}</strong>
                  <span>{tpl.blurb}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Typography</label>
            <select
              value={cvStyle.font}
              onChange={(e) => patchCv({ font: e.target.value as CvStyle['font'] })}
            >
              {(
                options?.cv_fonts || [
                  { value: 'helvetica', label: 'Helvetica (Sans-serif)' },
                  { value: 'times', label: 'Times (Serif)' },
                  { value: 'courier', label: 'Courier (Monospace)' },
                ]
              ).map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Page density</label>
            <select
              value={cvStyle.density}
              onChange={(e) => patchCv({ density: e.target.value as CvStyle['density'] })}
            >
              {(
                options?.cv_densities || [
                  { value: 'compact', label: 'Compact' },
                  { value: 'balanced', label: 'Balanced' },
                  { value: 'spacious', label: 'Spacious' },
                ]
              ).map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Accent color</label>
            <div className="actions">
              {cvAccents.map((acc) => (
                <button
                  key={acc.value}
                  type="button"
                  className={`chip-pill ${cvStyle.accent_color === acc.value ? 'active' : ''}`}
                  onClick={() => patchCv({ accent_color: acc.value as CvStyle['accent_color'] })}
                >
                  <span className="swatch-dot" style={{ background: acc.hex }} />
                  {acc.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Max bullets per role</label>
            <input
              type="number"
              min={1}
              max={10}
              value={cvStyle.max_bullets_per_role}
              onChange={(e) =>
                patchCv({ max_bullets_per_role: Math.max(1, Math.min(10, Number(e.target.value) || 4)) })
              }
            />
          </div>

          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>Bullet writing formula</label>
            <input
              value={cvStyle.bullet_style}
              onChange={(e) => patchCv({ bullet_style: e.target.value })}
              placeholder="Action verb + measurable outcome + tech stack"
            />
          </div>

          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>Section order</label>
            <div className="section-order-list">
              {(cvStyle.section_order || ['summary', 'experience', 'skills', 'education']).map((sec, idx, arr) => (
                <div key={sec} className="section-order-chip">
                  <span style={{ textTransform: 'capitalize', fontWeight: 500 }}>
                    {idx + 1}. {sec}
                  </span>
                  <div className="actions" style={{ gap: '0.15rem' }}>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={idx === 0}
                      onClick={() => moveSection(idx, -1)}
                      aria-label={`Move ${sec} up`}
                      style={{ width: '1.5rem', height: '1.5rem' }}
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={idx === arr.length - 1}
                      onClick={() => moveSection(idx, 1)}
                      aria-label={`Move ${sec} down`}
                      style={{ width: '1.5rem', height: '1.5rem' }}
                    >
                      <ArrowDown size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>Custom CV tailoring instructions</label>
            <textarea
              value={cvStyle.custom_instructions}
              onChange={(e) => patchCv({ custom_instructions: e.target.value })}
              placeholder="e.g. Keep summary to 2 crisp sentences. Lead bullets with scale/latency impact when verified in source."
              rows={2}
            />
          </div>
        </div>
      </section>

      {readiness && !readiness.ready && (
        <div className="banner bad">
          <div className="banner-body">
            <AlertCircle size={17} style={{ marginTop: 1, flexShrink: 0 }} />
            <div>
              <strong>Finish contact details before applying</strong>
              <span>Missing: {readiness.blocking.join(', ')}</span>
            </div>
          </div>
        </div>
      )}
      {readiness?.ready && readiness.recommended.length > 0 && (
        <div className="banner warn">
          <div className="banner-body">
            <Info size={17} style={{ marginTop: 1, flexShrink: 0 }} />
            <div>
              <strong>Recommended for fewer manual gaps</strong>
              <span>{readiness.recommended.join(' · ')}</span>
            </div>
          </div>
        </div>
      )}
      {readiness?.ready && readiness.recommended.length === 0 && (
        <div className="banner ok">
          <div className="banner-body">
            <CheckCircle2 size={17} style={{ marginTop: 1, flexShrink: 0 }} />
            <div>
              <strong>Ready to fill</strong>
              <span>Profile has the facts Zapply needs for Greenhouse, Lever, and Ashby forms.</span>
            </div>
          </div>
        </div>
      )}

      <section className="section">
        <div className="section-head">
          <div>
            <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <FileText size={15} />
              Paste resume to parse
            </h2>
            <p className="section-sub">Extract contact info, work history, education, and skills from plain text.</p>
          </div>
        </div>
        <div className="field" style={{ marginBottom: '0.75rem' }}>
          <textarea
            value={resumePaste}
            onChange={(e) => setResumePaste(e.target.value)}
            placeholder="Paste plain-text resume…"
          />
        </div>
        <button
          className="btn sm"
          disabled={!!busy || resumePaste.trim().length < 40}
          onClick={() => {
            onParse(resumePaste)
            setResumePaste('')
          }}
        >
          <Sparkles size={14} />
          {busy === 'parse' ? 'Parsing…' : 'Parse into profile'}
        </button>
      </section>

      {PROFILE_SECTIONS.map((section) => (
        <section className="section" key={section.id}>
          <div className="section-head">
            <div>
              <h2 className="section-title">{section.title}</h2>
              <p className="section-sub">{section.blurb}</p>
            </div>
          </div>
          <div className="grid-2">
            {section.fields.map((field) => (
              <div
                className="field"
                key={field.key}
                style={field.span === 2 ? { gridColumn: '1 / -1' } : undefined}
              >
                <label>{field.label}</label>
                <FieldInput field={field} profile={profile} options={options} onChange={onChange} />
                {field.help && <span className="field-help">{field.help}</span>}
              </div>
            ))}
          </div>

          {section.id === 'prefs' && (
            <div className="checkbox-row">
              <label className="checkbox-pill">
                <input
                  type="checkbox"
                  checked={profile.preferences.remote_ok}
                  onChange={(e) =>
                    onChange({
                      ...profile,
                      preferences: { ...profile.preferences, remote_ok: e.target.checked },
                    })
                  }
                />
                Remote OK
              </label>
              <label className="checkbox-pill">
                <input
                  type="checkbox"
                  checked={profile.preferences.work_authorized_us}
                  onChange={(e) =>
                    onChange({
                      ...profile,
                      preferences: { ...profile.preferences, work_authorized_us: e.target.checked },
                    })
                  }
                />
                Authorized to work (US)
              </label>
              <label className="checkbox-pill">
                <input
                  type="checkbox"
                  checked={profile.preferences.needs_sponsorship}
                  onChange={(e) =>
                    onChange({
                      ...profile,
                      preferences: { ...profile.preferences, needs_sponsorship: e.target.checked },
                    })
                  }
                />
                Needs sponsorship
              </label>
            </div>
          )}
        </section>
      ))}

      <section className="section">
        <div className="section-head">
          <div>
            <h2 className="section-title">Work experience</h2>
            <p className="section-sub">Ground-truth roles used for matching and honest resume tailoring.</p>
          </div>
          <button
            className="btn sm"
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
            <Plus size={14} />
            Add role
          </button>
        </div>
        <div className="list-editor">
          {profile.work_experience.length === 0 && <p className="field-help">No roles added yet.</p>}
          {profile.work_experience.map((w, i) => (
            <div className="list-card" key={i}>
              <div className="list-card-head">
                <strong>Role {i + 1}</strong>
                <button
                  className="btn sm ghost danger"
                  onClick={() =>
                    onChange({
                      ...profile,
                      work_experience: profile.work_experience.filter((_, idx) => idx !== i),
                    })
                  }
                >
                  <Trash2 size={13} />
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
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <h2 className="section-title">Education</h2>
            <p className="section-sub">Degrees and graduation years for standard ATS education blocks.</p>
          </div>
          <button
            className="btn sm"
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
            <Plus size={14} />
            Add school
          </button>
        </div>
        <div className="list-editor">
          {profile.education.length === 0 && <p className="field-help">No education added yet.</p>}
          {profile.education.map((ed, i) => (
            <div className="list-card" key={i}>
              <div className="list-card-head">
                <strong>School {i + 1}</strong>
                <button
                  className="btn sm ghost danger"
                  onClick={() =>
                    onChange({
                      ...profile,
                      education: profile.education.filter((_, idx) => idx !== i),
                    })
                  }
                >
                  <Trash2 size={13} />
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
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <h2 className="section-title">Skills</h2>
            <p className="section-sub">Comma-separated skills used by the match scorer.</p>
          </div>
        </div>
        <div className="field">
          <input
            value={csv(profile.skills)}
            onChange={(e) => onChange({ ...profile, skills: parseCsv(e.target.value) })}
            placeholder="Python, FastAPI, TypeScript, PostgreSQL…"
          />
        </div>
      </section>
    </>
  )
}
