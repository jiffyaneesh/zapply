import { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, RefreshCw, Save } from 'lucide-react'
import { api, type LlmSettings, type LlmTestResult } from '../api'
import { Button, Chip, Input, Select } from '../ui'
import { Card, Field } from './fields'

type Provider = 'gemini' | 'groq'
type TestResults = Partial<Record<Provider, LlmTestResult>>

const FALLBACK_MODELS: Record<Provider, string[]> = {
  gemini: ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-pro'],
  groq: ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
}

const PROVIDER_COPY: Record<Provider, { title: string; role: string; keyLabel: string; keyHint: string }> = {
  gemini: { title: 'Gemini', role: 'Tailoring and writing', keyLabel: 'Gemini API key', keyHint: 'AIza…' },
  groq: { title: 'Groq', role: 'Fast scoring and fallback', keyLabel: 'Groq API key', keyHint: 'gsk_…' },
}

function ProviderCard({
  provider,
  settings,
  keyInput,
  model,
  result,
  onKey,
  onModel,
}: {
  provider: Provider
  settings: LlmSettings | null
  keyInput: string
  model: string
  result?: LlmTestResult
  onKey: (v: string) => void
  onModel: (v: string) => void
}) {
  const copy = PROVIDER_COPY[provider]
  const configured = settings?.[provider] ?? false
  const masked = provider === 'gemini' ? settings?.gemini_masked : settings?.groq_masked
  const known = (provider === 'gemini' ? settings?.gemini_models : settings?.groq_models) || FALLBACK_MODELS[provider]
  const models = model && !known.includes(model) ? [model, ...known] : known

  return (
    <div className="pf-entry">
      <div className="pf-entry-head">
        <div>
          <div className="pf-entry-title">{copy.title}</div>
          <div className="pf-help">{copy.role}</div>
        </div>
        <Chip tone={configured ? 'forest' : 'amber'}>{configured ? `Configured · ${masked}` : 'Not set'}</Chip>
      </div>
      <Field label={copy.keyLabel}>
        <Input
          type="password"
          autoComplete="off"
          value={keyInput}
          placeholder={configured ? 'Leave blank to keep the existing key' : copy.keyHint}
          onChange={(e) => onKey(e.target.value)}
        />
      </Field>
      <Field label="Model">
        <Select
          aria-label="Model"
          value={model}
          allowClear={false}
          maxVisible={6}
          options={models.map((m) => ({ value: m, label: m }))}
          onChange={onModel}
        />
      </Field>
      {result && (
        <div className={`pf-result ${result.ok ? 'ok' : 'bad'}`} role="status">
          {result.ok ? <CheckCircle2 size={14} strokeWidth={1.5} /> : <AlertCircle size={14} strokeWidth={1.5} />}
          {result.ok
            ? `Connected to ${result.model} in ${result.latency_ms} ms`
            : `Failed: ${result.error}`}
        </div>
      )}
    </div>
  )
}

export function KeysPanel({ onLlmUpdated }: { onLlmUpdated?: () => void }) {
  const [settings, setSettings] = useState<LlmSettings | null>(null)
  const [keys, setKeys] = useState<Record<Provider, string>>({ gemini: '', groq: '' })
  const [models, setModels] = useState<Record<Provider, string>>({
    gemini: FALLBACK_MODELS.gemini[0],
    groq: FALLBACK_MODELS.groq[0],
  })
  const [busy, setBusy] = useState<'save' | 'test' | ''>('')
  const [notice, setNotice] = useState<{ text: string; danger?: boolean } | null>(null)
  const [results, setResults] = useState<TestResults | null>(null)

  useEffect(() => {
    api
      .getLlmSettings()
      .then((s) => {
        setSettings(s)
        setModels({ gemini: s.gemini_model, groq: s.groq_model })
      })
      .catch(() => setSettings(null))
  }, [])

  async function save() {
    setBusy('save')
    setNotice(null)
    try {
      const updated = await api.putLlmSettings({
        groq_api_key: keys.groq.trim() || undefined,
        gemini_api_key: keys.gemini.trim() || undefined,
        groq_model: models.groq.trim() || undefined,
        gemini_model: models.gemini.trim() || undefined,
      })
      setSettings(updated)
      setKeys({ gemini: '', groq: '' })
      setNotice({ text: 'Saved keys and models to the local .env and reloaded the router.' })
      onLlmUpdated?.()
    } catch (err) {
      setNotice({ text: String(err), danger: true })
    } finally {
      setBusy('')
    }
  }

  async function test() {
    setBusy('test')
    setNotice(null)
    try {
      const res = await api.testLlmSettings('both')
      setSettings(res.llm)
      setResults(res.results)
      onLlmUpdated?.()
    } catch (err) {
      setNotice({ text: String(err), danger: true })
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="pf-panel">
      <Card
        title="AI providers"
        subtitle={
          <>
            Keys are stored locally in <code>.env</code> (gitignored) and are never shown again after saving.
          </>
        }
        actions={
          <div className="pf-header-actions">
            <Button size="sm" disabled={!!busy} onClick={test}>
              <RefreshCw size={13} strokeWidth={1.5} className={busy === 'test' ? 'pf-pulse' : ''} />
              {busy === 'test' ? 'Testing…' : 'Test keys'}
            </Button>
            <Button size="sm" variant="primary" disabled={!!busy} onClick={save}>
              <Save size={13} strokeWidth={1.5} />
              {busy === 'save' ? 'Saving…' : 'Save keys'}
            </Button>
          </div>
        }
      >
        <div className="pf-grid">
          {(['gemini', 'groq'] as const).map((p) => (
            <ProviderCard
              key={p}
              provider={p}
              settings={settings}
              keyInput={keys[p]}
              model={models[p]}
              result={results?.[p]}
              onKey={(v) => setKeys((k) => ({ ...k, [p]: v }))}
              onModel={(v) => setModels((m) => ({ ...m, [p]: v }))}
            />
          ))}
        </div>
        {notice && (
          <div className={`pf-banner ${notice.danger ? 'bad' : 'ok'}`} role="status">
            {notice.danger ? <AlertCircle size={15} strokeWidth={1.5} /> : <CheckCircle2 size={15} strokeWidth={1.5} />}
            <span>{notice.text}</span>
          </div>
        )}
      </Card>
    </div>
  )
}
