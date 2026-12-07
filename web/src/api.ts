const BASE = '/api'

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || res.statusText)
  }
  return res.json() as Promise<T>
}

export type Profile = {
  personal: {
    first_name: string
    last_name: string
    email: string
    phone: string
    city: string
    state: string
    country: string
    linkedin_url: string
    github_url: string
    website: string
    address: string
    zip_code: string
    current_company: string
    current_title: string
    referral_source: string
    earliest_start: string
    portfolio_password: string
    open_to_hybrid_office: boolean | null
  }
  headline: string
  summary: string
  skills: string[]
  work_experience: WorkExperience[]
  education: Education[]
  preferences: {
    titles: string[]
    locations: string[]
    remote_ok: boolean
    min_salary: number | null
    work_authorized_us: boolean
    needs_sponsorship: boolean
    keywords_include: string[]
    keywords_exclude: string[]
    min_match_score: number
  }
  answer_bank: Record<string, string>
  raw_resume_text: string
}

export type WorkExperience = {
  company: string
  title: string
  start_date: string
  end_date: string
  location: string
  bullets: string[]
}

export type Education = {
  school: string
  degree: string
  field: string
  start_date: string
  end_date: string
}

export type ProfileSchemaOptions = {
  countries: string[]
  us_states: string[]
  referral_sources: string[]
  degrees: string[]
  yes_no: string[]
}

export type Job = {
  id: number
  company: string
  title: string
  location: string | null
  remote: boolean
  ats: string
  url: string
  apply_url: string | null
  score: number | null
  verdict: string | null
  reasons: string[]
}

export type Health = {
  ok: boolean
  jobs: number
  companies: number
  matches: number
  tailors?: number
  applies?: number
  llm: { groq: boolean; gemini: boolean; groq_model: string; gemini_model: string }
}

export type ApplyField = {
  name: string
  label: string
  type: string
  required: boolean
  value?: string | null
  source?: string
  reason?: string
  error?: string
  /** LLM draft for an open-ended question; prefill only, never auto-submitted. */
  draft?: string
  /** Choices offered by the form (select/radio/yes-no); answer with one of these. */
  options?: string[]
}

export type ApplySession = {
  id: number
  job_id: number
  status: string
  title: string
  company: string
  ats: string
  url: string
  filled: ApplyField[]
  missing: ApplyField[]
  approval_code?: string | null
  error?: string | null
  apply_url?: string
}

export type Readiness = { ready: boolean; blocking: string[]; recommended: string[] }

export type BatchCandidate = {
  id: number
  company: string
  title: string
  ats: string
  location: string | null
  score: number
}

export type BatchSnapshot =
  | { state: 'idle' }
  | {
      id: string
      kind: 'fill' | 'submit'
      state: 'running' | 'done' | 'cancelled' | 'aborted'
      abort_reason: string | null
      total: number
      done: number
      items: Array<{ job_id: number; status: string; detail: string | null }>
    }

export type Application = {
  id: number
  job_id: number
  status: string
  title: string
  company: string
  url: string
  ats: string
}

export type TailorDiff = {
  path: string
  before?: unknown
  after?: unknown
  company?: string
}

export type Tailor = {
  id: number
  job_id: number
  mode: string
  status: string
  title: string
  company: string
  url: string
  ats: string
  cover_letter: string
  diff: TailorDiff[]
  honesty: { ok: boolean; flags?: string[]; fallback?: string }
  has_pdf: boolean
  tailored: Profile
}

export const api = {
  health: () => req<Health>('/health'),
  getProfile: () => req<Profile>('/profile'),
  putProfile: (body: Profile) =>
    req<Profile>('/profile', { method: 'PUT', body: JSON.stringify(body) }),
  parseResume: (text: string) =>
    req<Profile>('/profile/parse-resume', { method: 'POST', body: JSON.stringify({ text }) }),
  crawl: () => req<{ companies: number; jobs_upserted: number }>('/discover/crawl', { method: 'POST' }),
  score: (limit = 40) =>
    req<{ scored: number }>('/match/score?limit=' + limit, { method: 'POST' }),
  jobs: (params: { q?: string; min_score?: number; ats?: string } = {}) => {
    const sp = new URLSearchParams()
    if (params.q) sp.set('q', params.q)
    if (params.min_score != null) sp.set('min_score', String(params.min_score))
    if (params.ats) sp.set('ats', params.ats)
    sp.set('limit', '80')
    return req<{ total: number; items: Job[] }>('/jobs?' + sp.toString())
  },
  queue: (job_id: number) =>
    req('/applications', { method: 'POST', body: JSON.stringify({ job_id, status: 'queued' }) }),
  applications: () => req<Application[]>('/applications'),
  tailor: (job_id: number, mode: 'off' | 'honest' | 'aggressive' = 'honest') =>
    req<Tailor>(`/jobs/${job_id}/tailor?mode=${mode}`, { method: 'POST' }),
  tailors: (status?: string) =>
    req<Tailor[]>('/tailors' + (status ? `?status=${status}` : '')),
  approveTailor: (job_id: number) =>
    req<Tailor>(`/tailors/${job_id}/approve`, { method: 'POST' }),
  rejectTailor: (job_id: number) =>
    req<Tailor>(`/tailors/${job_id}/reject`, { method: 'POST' }),
  pdfUrl: (job_id: number) => `${BASE}/tailors/${job_id}/pdf`,
  fill: (job_id: number) => req<ApplySession>(`/jobs/${job_id}/fill`, { method: 'POST' }),
  prep: (job_id: number, mode: 'off' | 'honest' | 'aggressive' = 'honest') =>
    req<{ tailor: unknown; apply: ApplySession }>(`/jobs/${job_id}/prep?mode=${mode}`, {
      method: 'POST',
    }),
  profileSchema: () => req<ProfileSchemaOptions>('/profile/schema'),
  seedDefaults: () => req<Profile>('/profile/seed-defaults', { method: 'POST' }),
  applies: () => req<ApplySession[]>('/applies'),
  answerApply: (job_id: number, answers: Record<string, string>) =>
    req<ApplySession>(`/applies/${job_id}/answers`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),
  submitApply: (job_id: number, approval_code: string) =>
    req<ApplySession>(`/applies/${job_id}/submit`, {
      method: 'POST',
      body: JSON.stringify({ approval_code }),
    }),
  resolveApply: (job_id: number, submitted: boolean) =>
    req<ApplySession | { job_id: number; status: 'discarded' }>(`/applies/${job_id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ submitted }),
    }),
  readiness: () => req<Readiness>('/profile/readiness'),
  batchCandidates: (min_score = 60) =>
    req<BatchCandidate[]>(`/batches/candidates?min_score=${min_score}`),
  startBatch: (body: { kind: 'fill' | 'submit'; job_ids: number[]; approvals?: Record<number, string> }) =>
    req<BatchSnapshot>('/batches', { method: 'POST', body: JSON.stringify(body) }),
  currentBatch: () => req<BatchSnapshot>('/batches/current'),
  cancelBatch: () => req<BatchSnapshot>('/batches/current/cancel', { method: 'POST' }),
  screenshotUrl: (job_id: number) => `${BASE}/applies/${job_id}/screenshot`,
}
