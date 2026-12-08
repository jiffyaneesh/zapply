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
import AgentOrb, { agentStateFromStatus } from './components/AgentOrb'
import ProfileEditor from './components/ProfileEditor'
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
    earliest_start: '',
    portfolio_password: 'N/A',
    open_to_hybrid_office: null,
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
  const [tailorMode, setTailorMode] = useState<'off' | 'honest' | 'aggressive'>('honest')
  const [q, setQ] = useState('')
  const [minScore, setMinScore] = useState(0)
  const [busy, setBusy] = useState('')
  const [busyJob, setBusyJob] = useState<number | null>(null)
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

  async function run(label: string, fn: () => Promise<unknown>, jobId?: number) {
    setBusy(label)
    setBusyJob(jobId ?? null)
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
      setBusyJob(null)
    }
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <strong>Zapply</strong>
          <span>self-hosted apply agent</span>
        </div>
        <nav className="nav">
          {(
            [
              ['discover', 'Discover'],
              ['profile', 'Profile'],
              ['review', 'Review'],
              ['apply', 'Apply'],
              ['tracker', 'Tracker'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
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
                <p>Crawl public boards. Score matches. Prep fills the form automatically — you still approve submit.</p>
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

            <div className="stat-row">
              <div className="stat">
                <div className="n">{health?.jobs ?? 0}</div>
                <div className="l">Jobs indexed</div>
              </div>
              <div className="stat">
                <div className="n">{health?.matches ?? 0}</div>
                <div className="l">Scored</div>
              </div>
              <div className="stat">
                <div className="n">{readiness?.ready ? 'Ready' : 'Setup'}</div>
                <div className="l">{readiness?.ready ? 'Profile complete' : 'Finish Profile tab'}</div>
              </div>
            </div>

            {!readiness?.ready && (
              <div className="banner bad">
                <div>
                  <strong>Profile incomplete</strong>
                  <span>Missing {readiness?.blocking.join(', ') || 'contact fields'}. Fill Profile before prep/fill.</span>
                </div>
                <button className="btn" onClick={() => setTab('profile')}>
                  Open profile
                </button>
              </div>
            )}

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
              {jobs.map((job) => {
                const working = busyJob === job.id
                return (
                  <article key={job.id} className={`job ${working ? 'working' : ''}`}>
                    {working ? (
                      <AgentOrb state="working" label={busy} />
                    ) : (
                      <div className={`score ${job.verdict || 'null'}`}>
                        {job.score == null ? '—' : job.score}
                      </div>
                    )}
                    <div>
                      <h3>{job.title}</h3>
                      <div className="meta">
                        <span>{job.company}</span>
                        <span>{job.location || '—'}</span>
                        {job.remote && <span className="pill">remote</span>}
                        <span className="pill">{job.ats}</span>
                        {job.verdict && <span className="pill">{job.verdict}</span>}
                        {working && <span className="pill live">{busy}</span>}
                      </div>
                      {working && <div className="working-bar" />}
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
                          run(
                            'tailoring',
                            async () => {
                              const t = await api.tailor(job.id, tailorMode)
                              setTab('review')
                              setSelectedTailor(t)
                              return `Tailored ${job.title}`
                            },
                            job.id,
                          )
                        }
                      >
                        Tailor
                      </button>
                      <button
                        className="btn primary"
                        disabled={!!busy || !readiness?.ready}
                        onClick={() =>
                          run(
                            'prepping',
                            async () => {
                              const r = await api.prep(job.id, tailorMode)
                              setTab('apply')
                              setSelectedApply(r.apply)
                              return `Prep → ${r.apply.status} · missing ${r.apply.missing?.length || 0}`
                            },
                            job.id,
                          )
                        }
                      >
                        Prep & fill
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
            {toast && <p className="toast">{toast}</p>}
          </>
        )}

        {tab === 'profile' && (
          <ProfileEditor
            profile={profile}
            readiness={readiness}
            busy={busy}
            onChange={setProfile}
            onSave={() =>
              run('save', async () => {
                const p = await api.putProfile(profile)
                setProfile(p)
                return 'Profile saved — answer bank seeded'
              })
            }
            onParse={(text) =>
              run('parse', async () => {
                const p = await api.parseResume(text)
                setProfile(p)
                return `Parsed resume for ${p.personal.first_name || 'candidate'}`
              })
            }
            toast={toast}
          />
        )}

        {tab === 'review' && (
          <>
            <div className="header">
              <div>
                <h1>Review</h1>
                <p>Approve tailored resumes before fill. Honesty gate blocks invented experience.</p>
              </div>
            </div>
            {tailors.length === 0 && <div className="empty panel">No tailored resumes yet.</div>}
            {tailors.length > 0 && (
              <div className="grid-2">
                <div className="jobs">
                  {tailors.map((t) => (
                    <article
                      key={t.job_id}
                      className="job"
                      style={{
                        cursor: 'pointer',
                        borderColor: selectedTailor?.job_id === t.job_id ? 'var(--accent)' : undefined,
                      }}
                      onClick={() => setSelectedTailor(t)}
                    >
                      <AgentOrb state={agentStateFromStatus(t.status)} label={t.status} />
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
                    </div>
                    {!selectedTailor.honesty?.ok && (
                      <p className="toast danger">Honesty flags: {(selectedTailor.honesty?.flags || []).join(', ')}</p>
                    )}
                    <div className="field">
                      <label>Cover letter</label>
                      <textarea value={selectedTailor.cover_letter || ''} readOnly rows={6} />
                    </div>
                    <div className="field">
                      <label>Diffs ({selectedTailor.diff?.length || 0})</label>
                      <ul className="reasons">
                        {(selectedTailor.diff || []).slice(0, 12).map((d) => (
                          <li key={d.path}>{d.path}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="actions">
                      {selectedTailor.has_pdf && (
                        <a className="btn" href={api.pdfUrl(selectedTailor.job_id)} target="_blank" rel="noreferrer">
                          PDF
                        </a>
                      )}
                      <button
                        className="btn primary"
                        disabled={!!busy || selectedTailor.status === 'approved'}
                        onClick={() =>
                          run('approve', async () => {
                            const t = await api.approveTailor(selectedTailor.job_id)
                            setSelectedTailor(t)
                            return 'Approved'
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
                            return 'Rejected'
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
                <p>Watch the agent fill. Answer only real gaps. Submit stays human-gated.</p>
              </div>
            </div>
            <BatchPanel applies={applies} onChanged={refreshApplies} />
            {applies.length === 0 && (
              <div className="empty panel">No fill sessions. Use Prep & fill on Discover.</div>
            )}
            {applies.length > 0 && (
              <div className="grid-2">
                <div className="jobs">
                  {applies.map((a) => (
                    <article
                      key={a.job_id}
                      className={`job ${busyJob === a.job_id ? 'working' : ''}`}
                      style={{
                        cursor: 'pointer',
                        borderColor: selectedApply?.job_id === a.job_id ? 'var(--accent)' : undefined,
                      }}
                      onClick={() => {
                        setSelectedApply(a)
                        setAnswerDraft({})
                      }}
                    >
                      <AgentOrb state={agentStateFromStatus(a.status)} label={a.status} />
                      <div>
                        <h3>{a.title}</h3>
                        <div className="meta">
                          <span>{a.company}</span>
                          <span className={`pill ${a.status === 'ready_submit' ? 'live' : ''}`}>{a.status}</span>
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
                    {selectedApply.error && <p className="toast danger">{selectedApply.error}</p>}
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
                            {f.label || f.name}: {String(f.value ?? '')}
                          </li>
                        ))}
                      </ul>
                    </div>
                    {(selectedApply.missing || []).length > 0 && (
                      <div className="field">
                        <label>Still needs you</label>
                        {(selectedApply.missing || []).map((m) => {
                          const key = (m.label || m.name || '').toLowerCase()
                          return (
                            <div key={key} className="field">
                              <label>{m.label || m.name}</label>
                              {m.draft && <small className="muted">AI draft — review before saving</small>}
                              {m.options && m.options.length > 0 ? (
                                <select
                                  value={answerDraft[key] ?? ''}
                                  onChange={(e) => setAnswerDraft({ ...answerDraft, [key]: e.target.value })}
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
                                  onChange={(e) => setAnswerDraft({ ...answerDraft, [key]: e.target.value })}
                                  placeholder="Saved to answer bank"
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
                            run(
                              'answering',
                              async () => {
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
                              },
                              selectedApply.job_id,
                            )
                          }
                        >
                          Save answers + refill
                        </button>
                      </div>
                    )}
                    {['unconfirmed', 'submitting'].includes(selectedApply.status) && (
                      <div className="field">
                        <label>Result unknown — check employer site, then record it</label>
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
                                return 'Discarded'
                              })
                            }
                          >
                            Not submitted — start over
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="actions" style={{ marginTop: 12 }}>
                      <a className="btn" href={api.screenshotUrl(selectedApply.job_id)} target="_blank" rel="noreferrer">
                        Screenshot
                      </a>
                      <a className="btn" href={selectedApply.url} target="_blank" rel="noreferrer">
                        Job
                      </a>
                      <button
                        className="btn primary"
                        disabled={!!busy || selectedApply.status !== 'ready_submit' || !selectedApply.approval_code}
                        onClick={() =>
                          run(
                            'submitting',
                            async () => {
                              const code = selectedApply.approval_code
                              if (!code) throw new Error('missing approval_code')
                              const ok = window.confirm(
                                `Submit real application for ${selectedApply.company}?\nCode: ${code}`,
                              )
                              if (!ok) return 'Submit cancelled'
                              const a = await api.submitApply(selectedApply.job_id, code)
                              setSelectedApply(a)
                              return `Submit → ${a.status}`
                            },
                            selectedApply.job_id,
                          )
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
                <p>Queue → tailor → fill → submit across every role.</p>
              </div>
            </div>
            <div className="jobs">
              {apps.length === 0 && <div className="empty panel">Nothing queued yet.</div>}
              {apps.map((a) => (
                <article key={a.id} className="job">
                  <AgentOrb state={agentStateFromStatus(a.status)} label={a.status} />
                  <div>
                    <h3>{a.title}</h3>
                    <div className="meta">
                      <span>{a.company}</span>
                      <span className="pill">{a.status}</span>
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
