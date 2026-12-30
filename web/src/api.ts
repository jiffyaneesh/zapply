const BASE = '/api'

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, message: string, code = '') {
    super(message)
    this.status = status
    this.code = code
  }
}

let onUnauthorized: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler
}

function readError(text: string, fallback: string): { message: string; code: string } {
  if (!text) return { message: fallback, code: '' }
  try {
    const parsed = JSON.parse(text) as { message?: string; detail?: unknown; code?: string }
    if (typeof parsed.message === 'string') return { message: parsed.message, code: parsed.code || '' }
    if (typeof parsed.detail === 'string') return { message: parsed.detail, code: '' }
  } catch {
    /* plain text */
  }
  return { message: text, code: '' }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method || 'GET').toUpperCase()
  const headers = new Headers(init?.headers)
  if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (method !== 'GET' && method !== 'HEAD') headers.set('X-Zapply-Csrf', '1')
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  })
  if (res.status === 401 && !path.startsWith('/auth/') && path !== '/me') {
    onUnauthorized?.()
  }
  if (!res.ok) {
    const text = await res.text()
    const parsed = readError(text, res.statusText)
    throw new ApiError(res.status, parsed.message, parsed.code)
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export type WritingStyle = {
  cover_letter_policy: 'auto' | 'always' | 'never'
  tone: string
  length: 'short' | 'medium' | 'detailed'
  structure: string
  themes: string[]
  avoid_phrases: string[]
  custom_instructions: string
  sample_letter: string
}

export type CvStyle = {
  template: 'modern' | 'classic' | 'compact' | 'executive'
  font: 'helvetica' | 'times' | 'courier'
  accent_color: 'slate' | 'blue' | 'teal' | 'charcoal'
  density: 'compact' | 'balanced' | 'spacious'
  bullet_style: string
  max_bullets_per_role: number
  section_order: string[]
  custom_instructions: string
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
  writing_style: WritingStyle
  cv_style: CvStyle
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
  cover_letter_policies?: Array<{ value: 'auto' | 'always' | 'never'; label: string }>
  writing_tones?: string[]
  letter_lengths?: Array<{ value: 'short' | 'medium' | 'detailed'; label: string }>
  cv_templates?: Array<{ value: 'modern' | 'classic' | 'compact' | 'executive'; label: string; blurb: string }>
  cv_fonts?: Array<{ value: 'helvetica' | 'times' | 'courier'; label: string }>
  cv_accents?: Array<{ value: 'slate' | 'blue' | 'teal' | 'charcoal'; label: string; hex: string }>
  cv_densities?: Array<{ value: 'compact' | 'balanced' | 'spacious'; label: string }>
  cv_sections?: string[]
}

export type LlmSettings = {
  groq: boolean
  gemini: boolean
  groq_model: string
  gemini_model: string
  groq_masked: string
  gemini_masked: string
  groq_models: string[]
  gemini_models: string[]
}

export type LlmTestResult = {
  provider: 'groq' | 'gemini'
  model: string
  ok: boolean
  latency_ms: number
  error: string | null
}

export type TraceEntry = {
  id: number
  created_at: string
  job_id: number | null
  company?: string | null
  job_title?: string | null
  stage: string
  provider: string
  model: string
  latency_ms: number
  status: string
  summary: string
  rationale: string
  details: Record<string, unknown>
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
}

export type Account = {
  id: number
  email: string
  emailVerified: boolean
  displayName: string
  hasPassword: boolean
  providers: string[]
  createdAt: string
}

export type AuthConfig = {
  googleEnabled: boolean
  hosted: boolean
  passwordMin: number
  passwordMax: number
}

export type SessionInfo = {
  id: string
  current: boolean
  createdAt: string
  lastSeenAt: string
  userAgent: string
  ip: string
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
  reason?: string
}

export type TailorDecision = {
  target: string
  action: string
  reason: string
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
  cover_letter_needed: boolean
  cover_letter_rationale: string
  decisions: TailorDecision[]
  style_snapshot?: {
    cv_style?: Record<string, unknown>
    writing_style?: Record<string, unknown>
  }
  diff: TailorDiff[]
  honesty: { ok: boolean; flags?: string[]; fallback?: string }
  has_pdf: boolean
  tailored: Profile
}

export const api = {
  health: () => req<Health>('/health'),
  authConfig: () => req<AuthConfig>('/auth/config'),
  me: () => req<Account>('/me'),
  signup: (body: { email: string; password: string; displayName: string }) =>
    req<{ ok: boolean }>('/auth/signup', { method: 'POST', body: JSON.stringify(body) }),
  verify: (token: string) =>
    req<Account>('/auth/verify', { method: 'POST', body: JSON.stringify({ token }) }),
  resendVerification: (email: string) =>
    req<{ ok: boolean }>('/auth/resend-verification', { method: 'POST', body: JSON.stringify({ email }) }),
  login: (body: { email: string; password: string }) =>
    req<Account>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  logout: () => req<void>('/auth/logout', { method: 'POST' }),
  forgot: (email: string) =>
    req<{ ok: boolean }>('/auth/forgot', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: (token: string, password: string) =>
    req<void>('/auth/reset', { method: 'POST', body: JSON.stringify({ token, password }) }),
  updateMe: (displayName: string) =>
    req<Account>('/me', { method: 'PATCH', body: JSON.stringify({ displayName }) }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    req<void>('/me/password', { method: 'POST', body: JSON.stringify(body) }),
  sessions: () => req<SessionInfo[]>('/me/sessions'),
  revokeSession: (id: string) => req<void>(`/me/sessions/${id}`, { method: 'DELETE' }),
  revokeOtherSessions: () => req<{ revoked: number }>('/me/sessions/revoke-others', { method: 'POST' }),
  deleteAccount: (body: { confirmEmail: string; password: string }) =>
    req<void>('/me', { method: 'DELETE', body: JSON.stringify(body) }),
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
  updateTailor: (job_id: number, body: { cover_letter?: string; rerender_pdf?: boolean }) =>
    req<Tailor>(`/tailors/${job_id}`, { method: 'PUT', body: JSON.stringify(body) }),
  pdfUrl: (job_id: number) => `${BASE}/tailors/${job_id}/pdf`,
  previewPdfUrl: () => `${BASE}/profile/preview-pdf`,
  getLlmSettings: () => req<LlmSettings>('/settings/llm'),
  putLlmSettings: (body: {
    groq_api_key?: string
    gemini_api_key?: string
    groq_model?: string
    gemini_model?: string
    clear_groq?: boolean
    clear_gemini?: boolean
  }) => req<LlmSettings>('/settings/llm', { method: 'PUT', body: JSON.stringify(body) }),
  testLlmSettings: (provider: 'groq' | 'gemini' | 'both' = 'both') =>
    req<{ results: Partial<Record<'groq' | 'gemini', LlmTestResult>>; llm: LlmSettings }>(
      '/settings/llm/test',
      { method: 'POST', body: JSON.stringify({ provider }) },
    ),
  traces: (params: { job_id?: number; stage?: string; limit?: number } = {}) => {
    const sp = new URLSearchParams()
    if (params.job_id != null) sp.set('job_id', String(params.job_id))
    if (params.stage) sp.set('stage', params.stage)
    if (params.limit) sp.set('limit', String(params.limit))
    const qs = sp.toString()
    return req<TraceEntry[]>(`/traces${qs ? `?${qs}` : ''}`)
  },
  jobTraces: (job_id: number) => req<TraceEntry[]>(`/jobs/${job_id}/traces`),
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
