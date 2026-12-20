import { useState } from 'react'
import { Check, KeyRound, RefreshCw, User } from 'lucide-react'
import type { Health, Readiness } from '../api'
import { Button, Input, Select } from '../ui'

type Props = {
  health: Health | null
  readiness: Readiness | null
  busy: string
  onSaveKey: (provider: 'groq' | 'gemini', key: string) => Promise<void>
  onOpenProfile: () => void
  onCrawl: () => void
}

export function FirstRunChecklist({
  health,
  readiness,
  busy,
  onSaveKey,
  onOpenProfile,
  onCrawl,
}: Props) {
  const [provider, setProvider] = useState<'groq' | 'gemini'>('groq')
  const [apiKey, setApiKey] = useState('')
  const [savingKey, setSavingKey] = useState(false)

  const hasKeys = Boolean(health?.llm.groq || health?.llm.gemini)
  const profileReady = Boolean(readiness?.ready)
  const hasJobs = (health?.jobs ?? 0) > 0

  if (hasKeys && profileReady && hasJobs) return null

  const activeStep: 1 | 2 | 3 = !hasKeys ? 1 : !profileReady ? 2 : 3
  const completedCount = (hasKeys ? 1 : 0) + (profileReady ? 1 : 0) + (hasJobs ? 1 : 0)

  const submitKey = async () => {
    const trimmed = apiKey.trim()
    if (!trimmed) return
    setSavingKey(true)
    try {
      await onSaveKey(provider, trimmed)
      setApiKey('')
    } finally {
      setSavingKey(false)
    }
  }

  return (
    <section
      aria-label="Setup checklist"
      style={{
        margin: 'var(--space-2) var(--space-3)',
        padding: 'var(--space-3)',
        borderRadius: 'var(--radius-card)',
        background: 'var(--surface-raised)',
        boxShadow: 'var(--glass-ring)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-2)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <strong style={{ fontSize: 'var(--text-13)' }}>Workspace setup</strong>
        <span className="wb-mono" style={{ fontSize: 'var(--text-11)', color: 'var(--ink-muted)' }}>
          {completedCount}/3
        </span>
      </div>

      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <li style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-13)' }}>
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: 'var(--radius-pill)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: hasKeys ? 'var(--forest)' : 'var(--paper)',
                color: hasKeys ? 'var(--surface-raised)' : 'var(--ink-secondary)',
                border: hasKeys ? 'none' : '1px solid var(--line-strong)',
              }}
            >
              {hasKeys ? <Check size={11} strokeWidth={2} /> : <KeyRound size={11} strokeWidth={1.5} />}
            </span>
            <span style={{ fontWeight: activeStep === 1 ? 600 : 500, color: hasKeys ? 'var(--ink-muted)' : 'var(--ink)' }}>
              1. LLM key
            </span>
          </div>
          {activeStep === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: 26 }}>
              <div style={{ display: 'flex', gap: 6 }}>
                <div style={{ width: 108, flexShrink: 0 }}>
                  <Select
                    aria-label="LLM provider"
                    value={provider}
                    allowClear={false}
                    searchable={false}
                    maxVisible={3}
                    options={[
                      { value: 'groq', label: 'Groq' },
                      { value: 'gemini', label: 'Gemini' },
                    ]}
                    onChange={(v) => setProvider(v as 'groq' | 'gemini')}
                  />
                </div>
                <Input
                  type="password"
                  placeholder="Paste API key"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void submitKey()}
                  className="flex-1 min-w-0"
                />
              </div>
              <div>
                <Button size="sm" variant="primary" disabled={savingKey || !apiKey.trim()} onClick={() => void submitKey()}>
                  {savingKey ? 'Saving…' : 'Save key'}
                </Button>
              </div>
            </div>
          )}
        </li>

        <li style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-13)' }}>
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: 'var(--radius-pill)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: profileReady ? 'var(--forest)' : 'var(--paper)',
                color: profileReady ? 'var(--surface-raised)' : 'var(--ink-secondary)',
                border: profileReady ? 'none' : '1px solid var(--line-strong)',
              }}
            >
              {profileReady ? <Check size={11} strokeWidth={2} /> : <User size={11} strokeWidth={1.5} />}
            </span>
            <span
              style={{
                fontWeight: activeStep === 2 ? 600 : 500,
                color: profileReady ? 'var(--ink-muted)' : 'var(--ink)',
              }}
            >
              2. Profile
            </span>
          </div>
          {activeStep === 2 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: 26 }}>
              <span style={{ fontSize: 'var(--text-12)', color: 'var(--ink-secondary)' }}>
                Complete required candidate fields ({readiness?.blocking.length ?? 0} remaining).
              </span>
              <div>
                <Button size="sm" variant="primary" onClick={onOpenProfile}>
                  Complete profile
                </Button>
              </div>
            </div>
          )}
        </li>

        <li style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-13)' }}>
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: 'var(--radius-pill)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: hasJobs ? 'var(--forest)' : 'var(--paper)',
                color: hasJobs ? 'var(--surface-raised)' : 'var(--ink-secondary)',
                border: hasJobs ? 'none' : '1px solid var(--line-strong)',
              }}
            >
              {hasJobs ? <Check size={11} strokeWidth={2} /> : <RefreshCw size={11} strokeWidth={1.5} />}
            </span>
            <span style={{ fontWeight: activeStep === 3 ? 600 : 500, color: hasJobs ? 'var(--ink-muted)' : 'var(--ink)' }}>
              3. Crawl boards
            </span>
          </div>
          {activeStep === 3 && (
            <div style={{ paddingLeft: 26 }}>
              <Button size="sm" variant="primary" disabled={!!busy} onClick={onCrawl}>
                {busy === 'crawl' ? 'Crawling…' : 'Crawl boards'}
              </Button>
            </div>
          )}
        </li>
      </ol>
    </section>
  )
}
