import { useCallback, useEffect, useState } from 'react'
import {
  api,
  type Application,
  type ApplySession,
  type Health,
  type Job,
  type Profile,
  type Readiness,
  type Tailor,
} from './api'
import BatchPanel from './BatchPanel'
import './index.css'

type Tab = 'discover' | 'profile' | 'review' | 'apply' | 'tracker'

const emptyProfile = (): Profile => ({
  personal: {
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    city: '',
    state: '',
    country: 'United States',
    linkedin_url: '',
    github_url: '',
    website: '',
    address: '',
    zip_code: '',
    current_company: '',
    current_title: '',
    referral_source: '',
  },
  headline: '',
  summary: '',
  skills: [],
  work_experience: [],
  education: [],
  preferences: {
    titles: [],
    locations: [],
    remote_ok: true,
    min_salary: null,
    work_authorized_us: true,
    needs_sponsorship: false,
    keywords_include: [],
    keywords_exclude: [],
    min_match_score: 60,
  },
  answer_bank: {},
  raw_resume_text: '',
})

type PersonalKey = keyof Profile['personal']

const PERSONAL_FIELDS: Array<{ key: PersonalKey; label: string }> = [
  { key: 'first_name', label: 'First name' },
  { key: 'last_name', label: 'Last name' },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State / region' },
  { key: 'country', label: 'Country' },
  { key: 'linkedin_url', label: 'LinkedIn URL' },
  { key: 'github_url', label: 'GitHub URL' },
  { key: 'website', label: 'Website / portfolio' },
  { key: 'current_company', label: 'Current company' },
  { key: 'current_title', label: 'Current title' },
  { key: 'referral_source', label: 'How you usually hear about jobs (e.g. LinkedIn)' },
]

function csv(v: string[] | undefined) {
  return (v || []).join(', ')
}

function parseCsv(v: string) {
  return v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

export default function App() {
  const [tab, setTab] = useState<Tab>('discover')
  const [health, setHealth] = useState<Health | null>(null)
  const [readiness, setReadiness] = useState<Readiness | null>(null)
  const [profile, setProfile] = useState<Profile>(emptyProfile())
  const [jobs, setJobs] = useState<Job[]>([])
  const [apps, setApps] = useState<Application[]>([])
  const [tailors, setTailors] = useState<Tailor[]>([])
  const [selectedTailor, setSelectedTailor] = useState<Tailor | null>(null)
  const [applies, setAppliesList] = useState<ApplySession[]>([])
  const [selectedApply, setSelectedApply] = useState<ApplySession | null>(null)
  const [answerDraft, setAnswerDraft] = useState<Record<string, string>>({})
  const [resumePaste, setResumePaste] = useState('')
  const [tailorMode, setTailorMode] = useState<'off' | 'honest' | 'aggressive'>('honest')
  const [q, setQ] = useState('')
  const [minScore, setMinScore] = useState(0)
  const [busy, setBusy] = useState('')
  const [toast, setToast] = useState('')

  const refreshHealth = useCallback(async () => {
    setHealth(await api.health())
    setReadiness(await api.readiness())
  }, [])

  const refreshJobs = useCallback(async () => {
    const data = await api.jobs({
      q: q || undefined,
      min_score: minScore > 0 ? minScore : undefined,
    })
    setJobs(data.items)
  }, [q, minScore])

  const refreshApps = useCallback(async () => {
    setApps(await api.applications())
  }, [])

  const refreshTailors = useCallback(async () => {
    const rows = await api.tailors()
    setTailors(rows)
    setSelectedTailor((prev) => {
      if (!prev) return rows[0] || null
      return rows.find((t) => t.job_id === prev.job_id) || rows[0] || null
    })
  }, [])

  const refreshApplies = useCallback(async () => {
    const rows = await api.applies()
    setAppliesList(rows)
    setSelectedApply((prev) => {
      if (!prev) return rows[0] || null
      return rows.find((a) => a.job_id === prev.job_id) || rows[0] || null
    })
  }, [])

  useEffect(() => {
    ;(async () => {
      try {
        await refreshHealth()
        setProfile(await api.getProfile())
        await refreshJobs()
        await refreshApps()
        await refreshTailors()
        await refreshApplies()
      } catch (e) {
        setToast(String(e))
      }
    })()
  }, [refreshHealth, refreshJobs, refreshApps, refreshTailors, refreshApplies])

  async function run(label: string, fn: () => Promise<unknown>) {
    setBusy(label)
    setToast('')
    try {
      const result = await fn()
      setToast(typeof result === 'string' ? result : JSON.stringify(result))
      await refreshHealth()
      await refreshJobs()
      await refreshApps()
      await refreshTailors()
      await refreshApplies()
    } catch (e) {
      setToast(String(e))
    } finally {
      setBusy('')
    }
  }

  async function saveProfile() {
    await run('save', async () => {
      await api.putProfile(profile)
      return 'Profile saved'
    })
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <strong>Zapply</strong>
          <span>self-hosted apply agent</span>
        </div>
        <nav className="nav">
          <button className={tab === 'discover' ? 'active' : ''} onClick={() => setTab('discover')}>
            Discover
          </button>
          <button className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}>
            Profile
          </button>
          <button className={tab === 'review' ? 'active' : ''} onClick={() => setTab('review')}>
            Review
          </button>
          <button className={tab === 'apply' ? 'active' : ''} onClick={() => setTab('apply')}>
            Apply
          </button>
          <button className={tab === 'tracker' ? 'active' : ''} onClick={() => setTab('tracker')}>
            Tracker
          </button>
        </nav>
        <div className="sidebar-foot">
          <div>
            <span className={`dot ${health?.llm.groq ? 'on' : 'off'}`} />
            Groq {health?.llm.groq ? 'ready' : 'off'}
          </div>
          <div>
            <span className={`dot ${health?.llm.gemini ? 'on' : 'off'}`} />
            Gemini {health?.llm.gemini ? 'ready' : 'off'}
          </div>
          <div>
            {health?.jobs ?? 0} jobs · {health?.tailors ?? 0} tailored · {health?.applies ?? 0} fills
          </div>
        </div>
      </aside>

      <main className="main">
        {tab === 'discover' && (
          <>
            <div className="header">
              <div>
                <h1>Discover</h1>
                <p>Crawl public ATS boards. Score against your profile. Queue what fits.</p>
              </div>
              <div className="actions">
                <button
                  className="btn"
                  disabled={!!busy}
                  onClick={() =>
                    run('crawl', async () => {
                      const r = await api.crawl()
                      return `Crawled ${r.companies} boards → ${r.jobs_upserted} jobs`
                    })
                  }
                >
                  {busy === 'crawl' ? 'Crawling…' : 'Crawl boards'}
                </button>
                <button
                  className="btn primary"
                  disabled={!!busy}
                  onClick={() =>
                    run('score', async () => {
                      const r = await api.score(40)
                      return `Scored ${r.scored} jobs`
                    })
                  }
                >
                  {busy === 'score' ? 'Scoring…' : 'Score matches'}
                </button>
              </div>
            </div>

            <div className="filters">
              <input
                placeholder="Search title / company"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && refreshJobs()}
              />
              <select value={minScore} onChange={(e) => setMinScore(Number(e.target.value))}>
                <option value={0}>Any score</option>
                <option value={50}>≥ 50</option>
                <option value={60}>≥ 60</option>
                <option value={75}>≥ 75</option>
              </select>
              <select
                value={tailorMode}
                onChange={(e) => setTailorMode(e.target.value as typeof tailorMode)}
                title="Tailor intensity"
              >
                <option value="off">Tailor: Off</option>
                <option value="honest">Tailor: Honest</option>
                <option value="aggressive">Tailor: Aggressive</option>
              </select>
              <button className="btn" onClick={() => refreshJobs()}>
                Filter
              </button>
            </div>

            <div className="jobs">
              {jobs.length === 0 && <div className="empty panel">No jobs yet. Crawl boards first.</div>}
              {jobs.map((job) => (
                <article key={job.id} className="job">
                  <div className={`score ${job.verdict || 'null'}`}>
                    {job.score == null ? '—' : job.score}
                  </div>
                  <div>
                    <h3>{job.title}</h3>
                    <div className="meta">
                      <span>{job.company}</span>
                      <span>{job.location || '—'}</span>
                      {job.remote && <span className="pill">remote</span>}
                      <span className="pill">{job.ats}</span>
                      {job.verdict && <span className="pill">{job.verdict}</span>}
                    </div>
                    {job.reasons?.length > 0 && (
                      <ul className="reasons">
                        {job.reasons.slice(0, 4).map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="row-actions actions">
                    <a className="btn" href={job.url} target="_blank" rel="noreferrer">
                      Open
                    </a>
                    <button
                      className="btn"
                      disabled={!!busy}
                      onClick={() =>
                        run(`tailor-${job.id}`, async () => {
                          const t = await api.tailor(job.id, tailorMode)
                          setTab('review')
                          setSelectedTailor(t)
                          return `Tailored ${job.title} (${t.diff?.length || 0} diffs)`
                        })
                      }
                    >
                      {busy === `tailor-${job.id}` ? 'Tailoring…' : 'Tailor'}
                    </button>
                    <button
                      className="btn"
                      disabled={!!busy}
                      onClick={() =>
                        run(`fill-${job.id}`, async () => {
                          const a = await api.fill(job.id)
                          setTab('apply')
                          setSelectedApply(a)
                          return `Fill ${a.status} · missing ${a.missing?.length || 0}`
                        })
                      }
                    >
                      {busy === `fill-${job.id}` ? 'Filling…' : 'Fill'}
                    </button>
                    <button
                      className="btn primary"
                      disabled={!!busy}
                      onClick={() =>
                        run('queue', async () => {
                          await api.queue(job.id)
                          return `Queued ${job.title} @ ${job.company}`
                        })
                      }
                    >
                      Queue
                    </button>
                  </div>
                </article>
              ))}
            </div>
            {toast && <p className="toast">{toast}</p>}
          </>
        )}

        {tab === 'profile' && (
          <>
            <div className="header">
              <div>
                <h1>Profile</h1>
                <p>Facts for matching and later form fill. No invented experience.</p>
              </div>
              <div className="actions">
                <button className="btn primary" disabled={!!busy} onClick={saveProfile}>
                  {busy === 'save' ? 'Saving…' : 'Save profile'}
                </button>
              </div>
            </div>

            <div className="panel" style={{ marginBottom: 16 }}>
              <div className="field">
                <label>Paste resume text → parse with Gemini/Groq</label>
                <textarea
                  value={resumePaste}
                  onChange={(e) => setResumePaste(e.target.value)}
                  placeholder="Paste plain-text resume…"
                />
              </div>
              <button
                className="btn"
                disabled={!!busy || resumePaste.trim().length < 40}
                onClick={() =>
                  run('parse', async () => {
                    const p = await api.parseResume(resumePaste)
                    setProfile(p)
                    setResumePaste('')
                    return `Parsed resume for ${p.personal.first_name || 'candidate'}`
                  })
                }
              >
                {busy === 'parse' ? 'Parsing…' : 'Parse into profile'}
              </button>
            </div>

            <div className="panel">
              {readiness && !readiness.ready && (
                <p className="toast" style={{ color: 'var(--danger)' }}>
                  Required before any fill: {readiness.blocking.join(', ')}
                </p>
              )}
              {readiness && readiness.ready && readiness.recommended.length > 0 && (
                <p className="toast">Recommended: {readiness.recommended.join(', ')}</p>
              )}
              <div className="grid-2">
                {PERSONAL_FIELDS.map(({ key, label }) => (
                  <div className="field" key={key}>
                    <label>{label}</label>
                    <input
                      value={profile.personal[key]}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          personal: { ...profile.personal, [key]: e.target.value },
                        })
                      }
                    />
                  </div>
                ))}
              </div>

              <div className="field">
                <label>Headline</label>
                <input
                  value={profile.headline}
                  onChange={(e) => setProfile({ ...profile, headline: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Summary</label>
                <textarea
                  value={profile.summary}
                  onChange={(e) => setProfile({ ...profile, summary: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Skills (comma-separated)</label>
                <input
                  value={csv(profile.skills)}
                  onChange={(e) => setProfile({ ...profile, skills: parseCsv(e.target.value) })}
                />
              </div>
              <div className="grid-2">
                <div className="field">
                  <label>Target titles</label>
                  <input
                    value={csv(profile.preferences.titles)}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        preferences: { ...profile.preferences, titles: parseCsv(e.target.value) },
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label>Preferred locations</label>
                  <input
                    value={csv(profile.preferences.locations)}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        preferences: { ...profile.preferences, locations: parseCsv(e.target.value) },
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label>Include keywords</label>
                  <input
                    value={csv(profile.preferences.keywords_include)}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        preferences: {
                          ...profile.preferences,
                          keywords_include: parseCsv(e.target.value),
                        },
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label>Exclude keywords</label>
                  <input
                    value={csv(profile.preferences.keywords_exclude)}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        preferences: {
                          ...profile.preferences,
                          keywords_exclude: parseCsv(e.target.value),
                        },
                      })
                    }
                  />
                </div>
              </div>
              <div className="grid-2">
                <label>
                  <input
                    type="checkbox"
                    checked={profile.preferences.remote_ok}
                    onChange={(e) =>
                      setProfile({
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
                    checked={profile.preferences.needs_sponsorship}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        preferences: {
                          ...profile.preferences,
                          needs_sponsorship: e.target.checked,
                        },
                      })
                    }
                  />{' '}
                  Needs sponsorship
                </label>
              </div>
            </div>
            {toast && <p className="toast">{toast}</p>}
          </>
        )}

        {tab === 'review' && (
          <>
            <div className="header">
              <div>
                <h1>Review</h1>
                <p>Diff tailored resume. Approve before apply. Honesty gate blocks invented claims.</p>
              </div>
            </div>
            {tailors.length === 0 && (
              <div className="empty panel">No tailored resumes yet. Hit Tailor on a Discover job.</div>
            )}
            {tailors.length > 0 && (
              <div className="grid-2">
                <div className="jobs">
                  {tailors.map((t) => (
                    <article
                      key={t.job_id}
                      className="job"
                      style={{
                        cursor: 'pointer',
                        borderColor:
                          selectedTailor?.job_id === t.job_id ? 'var(--accent)' : undefined,
                      }}
                      onClick={() => setSelectedTailor(t)}
                    >
                      <div className={`score ${t.status === 'approved' ? 'strong' : 'possible'}`}>
                        {t.diff?.length ?? 0}
                      </div>
                      <div>
                        <h3>{t.title}</h3>
                        <div className="meta">
                          <span>{t.company}</span>
                          <span className="pill">{t.status}</span>
                          <span className="pill">{t.mode}</span>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
                {selectedTailor && (
                  <div className="panel">
                    <div className="meta" style={{ marginBottom: 12 }}>
                      <strong>
                        {selectedTailor.title} @ {selectedTailor.company}
                      </strong>
                      <span className="pill">{selectedTailor.status}</span>
                      {!selectedTailor.honesty?.ok && (
                        <span className="pill" style={{ color: 'var(--danger)' }}>
                          honesty flags
                        </span>
                      )}
                    </div>
                    {selectedTailor.honesty?.flags && selectedTailor.honesty.flags.length > 0 && (
                      <ul className="reasons">
                        {selectedTailor.honesty.flags.map((f) => (
                          <li key={f}>{f}</li>
                        ))}
                      </ul>
                    )}
                    <div className="field">
                      <label>Cover letter</label>
                      <textarea readOnly value={selectedTailor.cover_letter || ''} />
                    </div>
                    <div className="field">
                      <label>Diff ({selectedTailor.diff?.length || 0})</label>
                      <div className="jobs">
                        {(selectedTailor.diff || []).slice(0, 20).map((d, i) => (
                          <div key={`${d.path}-${i}`} className="job" style={{ gridTemplateColumns: '1fr' }}>
                            <div>
                              <div className="meta">
                                <span className="pill">{d.path}</span>
                                {d.company && <span>{d.company}</span>}
                              </div>
                              <p style={{ color: 'var(--danger)', margin: '6px 0 0', fontSize: '0.85rem' }}>
                                − {typeof d.before === 'string' ? d.before : JSON.stringify(d.before)}
                              </p>
                              <p style={{ color: 'var(--accent)', margin: '4px 0 0', fontSize: '0.85rem' }}>
                                + {typeof d.after === 'string' ? d.after : JSON.stringify(d.after)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="actions">
                      <a className="btn" href={api.pdfUrl(selectedTailor.job_id)} target="_blank" rel="noreferrer">
                        PDF
                      </a>
                      <button
                        className="btn primary"
                        disabled={!!busy || selectedTailor.status === 'approved'}
                        onClick={() =>
                          run('approve', async () => {
                            await api.approveTailor(selectedTailor.job_id)
                            return `Approved tailor for job ${selectedTailor.job_id}`
                          })
                        }
                      >
                        Approve
                      </button>
                      <button
                        className="btn"
                        disabled={!!busy}
                        onClick={() =>
                          run('reject', async () => {
                            await api.rejectTailor(selectedTailor.job_id)
                            return `Rejected tailor for job ${selectedTailor.job_id}`
                          })
                        }
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {toast && <p className="toast">{toast}</p>}
          </>
        )}

        {tab === 'apply' && (
          <>
            <div className="header">
              <div>
                <h1>Apply</h1>
                <p>
                  Playwright fills the form. Answer gaps once. Submit only with approval code — never
                  auto.
                </p>
              </div>
            </div>
            <BatchPanel applies={applies} onChanged={refreshApplies} />
            {applies.length === 0 && (
              <div className="empty panel">No fill sessions. Use Fill on a Discover job.</div>
            )}
            {applies.length > 0 && (
              <div className="grid-2">
                <div className="jobs">
                  {applies.map((a) => (
                    <article
                      key={a.job_id}
                      className="job"
                      style={{
                        cursor: 'pointer',
                        borderColor:
                          selectedApply?.job_id === a.job_id ? 'var(--accent)' : undefined,
                      }}
                      onClick={() => {
                        setSelectedApply(a)
                        setAnswerDraft({})
                      }}
                    >
                      <div
                        className={`score ${
                          a.status === 'submitted'
                            ? 'strong'
                            : a.status === 'failed'
                              ? 'skip'
                              : 'possible'
                        }`}
                      >
                        {a.missing?.length ?? 0}
                      </div>
                      <div>
                        <h3>{a.title}</h3>
                        <div className="meta">
                          <span>{a.company}</span>
                          <span className="pill">{a.status}</span>
                          <span className="pill">{a.ats}</span>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
                {selectedApply && (
                  <div className="panel">
                    <div className="meta" style={{ marginBottom: 12 }}>
                      <strong>
                        {selectedApply.title} @ {selectedApply.company}
                      </strong>
                      <span className="pill">{selectedApply.status}</span>
                    </div>
                    {selectedApply.error && (
                      <p className="toast" style={{ color: 'var(--danger)' }}>
                        {selectedApply.error}
                      </p>
                    )}
                    {selectedApply.approval_code && selectedApply.status === 'ready_submit' && (
                      <p className="toast">
                        approval_code: <code>{selectedApply.approval_code}</code>
                      </p>
                    )}
                    <div className="field">
                      <label>Filled ({selectedApply.filled?.length || 0})</label>
                      <ul className="reasons">
                        {(selectedApply.filled || []).slice(0, 12).map((f) => (
                          <li key={`${f.name}-${f.label}`}>
                            {f.label || f.name}: {String(f.value ?? '')}{' '}
                            <span className="pill">{f.source}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    {(selectedApply.missing || []).length > 0 && (
                      <div className="field">
                        <label>Missing required</label>
                        {(selectedApply.missing || []).map((m) => {
                          const key = (m.label || m.name || '').toLowerCase()
                          return (
                            <div key={key} className="field">
                              <label>{m.label || m.name}</label>
                              {m.draft && (
                                <small className="muted">AI draft (review before saving)</small>
                              )}
                              {m.options && m.options.length > 0 ? (
                                <select
                                  value={answerDraft[key] ?? ''}
                                  onChange={(e) =>
                                    setAnswerDraft({ ...answerDraft, [key]: e.target.value })
                                  }
                                >
                                  <option value="">Choose…</option>
                                  {m.options.map((option) => (
                                    <option key={option} value={option}>
                                      {option}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  value={answerDraft[key] ?? m.draft ?? ''}
                                  onChange={(e) =>
                                    setAnswerDraft({ ...answerDraft, [key]: e.target.value })
                                  }
                                  placeholder="Answer once — saved to answer bank"
                                />
                              )}
                              {m.reason && <small className="muted">{m.reason}</small>}
                            </div>
                          )
                        })}
                        <button
                          className="btn primary"
                          disabled={!!busy}
                          onClick={() =>
                            run('answers', async () => {
                              const answers: Record<string, string> = {}
                              for (const m of selectedApply.missing || []) {
                                const key = (m.label || m.name || '').toLowerCase()
                                const value = (answerDraft[key] ?? m.draft ?? '').trim()
                                if (value) answers[key] = value
                              }
                              const a = await api.answerApply(selectedApply.job_id, answers)
                              setSelectedApply(a)
                              setAnswerDraft({})
                              return `Refill → ${a.status}`
                            })
                          }
                        >
                          Save answers + refill
                        </button>
                      </div>
                    )}
                    {['unconfirmed', 'submitting'].includes(selectedApply.status) && (
                      <div className="field">
                        <label>
                          Result unknown. Check the employer site or your email, then record what
                          happened.
                        </label>
                        <div className="actions">
                          <button
                            className="btn"
                            disabled={!!busy}
                            onClick={() =>
                              run('resolve', async () => {
                                await api.resolveApply(selectedApply.job_id, true)
                                return 'Recorded as submitted'
                              })
                            }
                          >
                            It was submitted
                          </button>
                          <button
                            className="btn"
                            disabled={!!busy}
                            onClick={() =>
                              run('resolve', async () => {
                                await api.resolveApply(selectedApply.job_id, false)
                                setSelectedApply(null)
                                return 'Discarded; you can fill again'
                              })
                            }
                          >
                            Not submitted — start over
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="actions" style={{ marginTop: 12 }}>
                      <a
                        className="btn"
                        href={api.screenshotUrl(selectedApply.job_id)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Screenshot
                      </a>
                      <a className="btn" href={selectedApply.url} target="_blank" rel="noreferrer">
                        Job
                      </a>
                      <button
                        className="btn primary"
                        disabled={
                          !!busy ||
                          selectedApply.status !== 'ready_submit' ||
                          !selectedApply.approval_code
                        }
                        onClick={() =>
                          run('submit', async () => {
                            const code = selectedApply.approval_code
                            if (!code) throw new Error('missing approval_code')
                            const ok = window.confirm(
                              `Submit real application for ${selectedApply.company}?\nCode: ${code}`,
                            )
                            if (!ok) return 'Submit cancelled'
                            const a = await api.submitApply(selectedApply.job_id, code)
                            setSelectedApply(a)
                            return `Submit → ${a.status}`
                          })
                        }
                      >
                        Submit (gated)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {toast && <p className="toast">{toast}</p>}
          </>
        )}

        {tab === 'tracker' && (
          <>
            <div className="header">
              <div>
                <h1>Tracker</h1>
                <p>Application statuses across queue / tailor / fill / submit.</p>
              </div>
            </div>
            <div className="jobs">
              {apps.length === 0 && <div className="empty panel">Nothing queued yet.</div>}
              {apps.map((a) => (
                <article key={a.id} className="job">
                  <div className="score possible">{a.status}</div>
                  <div>
                    <h3>{a.title}</h3>
                    <div className="meta">
                      <span>{a.company}</span>
                      <span className="pill">{a.ats}</span>
                    </div>
                  </div>
                  <div className="actions">
                    <a className="btn" href={a.url} target="_blank" rel="noreferrer">
                      Open
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  )
}
