/** Sample role and architectural constants for the landing showcase. */
export const ROLE_SCORE = 82

export const HOLD_MS = 600

export const APPROVAL_CODE = '7K2M'

export const ROLE = {
  company: 'Northline',
  title: 'Platform engineer',
  board: 'Public ATS board',
} as const

export const SCORE_REASONS = [
  'Title and systems scope match the saved profile',
  'On-call and deploy pipeline work overlap directly',
  'Remote / location fits your saved preference',
] as const

export const DIFF_LINES = [
  { kind: 'del', text: 'Responsible for deploy tooling.' },
  { kind: 'add', text: 'Built the deploy path the on-call rotation uses.' },
  { kind: 'del', text: 'Helped reduce failed releases.' },
  { kind: 'add', text: 'Cut failed releases by reviewing the diff before merge.' },
] as const

export type FieldSource = 'profile' | 'answer_bank' | 'ai_draft' | 'missing'

export const SOURCE_MARK: Record<FieldSource, string> = {
  profile: '◦',
  answer_bank: '▪',
  ai_draft: '✦',
  missing: '○',
}

export const SOURCE_LABEL: Record<FieldSource, string> = {
  profile: 'profile',
  answer_bank: 'answer bank',
  ai_draft: 'AI draft',
  missing: 'missing',
}

export const FILL_FIELDS = [
  { label: 'Full name', value: 'From the profile', source: 'profile' },
  { label: 'Email', value: 'From the profile', source: 'profile' },
  { label: 'Work authorization', value: 'Saved answer', source: 'answer_bank' },
  { label: 'Notice period', value: 'Saved answer', source: 'answer_bank' },
  { label: 'Why this role', value: 'Draft, waiting for review', source: 'ai_draft' },
  { label: 'Salary expectation', value: 'No saved answer', source: 'missing' },
] as const

export const LOOP = [
  { name: 'Discover', line: 'Crawls public ATS boards (Lever, Greenhouse, Ashby). No LinkedIn login bots.' },
  { name: 'Score', line: 'Computes an 82 match with aligned signals and explicit gap evidence.' },
  { name: 'Tailor', line: 'Rewrites bullets honestly or aggressively—every diff stays visible before PDF export.' },
  { name: 'Fill', line: 'Playwright maps every form field and stamps its provenance. Gaps block the gate.' },
  { name: 'Approve', line: 'Submit requires your one-shot approval code and a deliberate 600ms hold.' },
] as const

export const TELEMETRY_PILLS = [
  { label: 'ATS_BOARDS', value: 'Public APIs' },
  { label: 'PROVENANCE', value: '100% Tagged' },
  { label: 'SUBMIT_GATE', value: '600ms Hold' },
] as const

export const ATS_RADAR = [
  { board: 'Greenhouse', status: 'Synced · 142 roles', latency: '118ms' },
  { board: 'Lever', status: 'Synced · 89 roles', latency: '94ms' },
  { board: 'Ashby', status: 'Synced · 64 roles', latency: '132ms' },
] as const

export const ARCHITECTURE_PILLARS = [
  {
    code: '01 / SELF-HOSTED',
    title: 'Your machine. Your SQLite.',
    body: 'Run FastAPI, Playwright, and React locally. Profiles, matches, tailored PDFs, and traces never leave your disk.',
  },
  {
    code: '02 / BYO KEYS',
    title: 'Groq + Gemini, or pure heuristics.',
    body: 'Attach your own Groq or Gemini API keys per account. If no key is configured, scoring falls back to deterministic heuristics.',
  },
  {
    code: '03 / BATCH ENGINE',
    title: 'Sequential batches with per-job codes.',
    body: 'Queue dozens of scored roles for automated form fill. Batch submit still enforces individual one-shot approval codes.',
  },
  {
    code: '04 / FULL TRACE',
    title: 'Screenshots and raw trace JSON.',
    body: 'Inspect every LLM prompt, latency, and Playwright fill screenshot before you ever resolve a submission.',
  },
] as const

export const CHAPTERS = ['discover', 'score', 'tailor', 'fill', 'approve'] as const

export type ChapterId = (typeof CHAPTERS)[number]

export function chapterFromProgress(progress: number): ChapterId {
  const index = Math.min(CHAPTERS.length - 1, Math.max(0, Math.floor(progress * CHAPTERS.length)))
  return CHAPTERS[index]
}
