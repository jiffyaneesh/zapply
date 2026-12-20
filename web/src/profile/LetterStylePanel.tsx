import type { WritingStyle } from '../api'
import { Chip, Input, Select, Textarea } from '../ui'
import { Card, ChoiceCards, Field, type PanelProps } from './fields'
import { csv, parseCsv } from './listText'
import { DEFAULT_WRITING_STYLE, letterLengths, letterPolicies } from './styleDefaults'

export function LetterStylePanel({ profile, options, onChange }: PanelProps) {
  const style: WritingStyle = profile.writing_style || DEFAULT_WRITING_STYLE
  const patch = (p: Partial<WritingStyle>) => onChange({ ...profile, writing_style: { ...style, ...p } })

  return (
    <div className="pf-panel">
      <Card
        title="Cover letters"
        subtitle="Decides when Zapply writes a letter. Save the profile to apply it on the next Tailor or Prep run."
      >
        <ChoiceCards
          label="When should Zapply write a cover letter?"
          value={style.cover_letter_policy}
          onChange={(v) => patch({ cover_letter_policy: v as WritingStyle['cover_letter_policy'] })}
          options={letterPolicies(options).map((p) => ({
            value: p.value,
            title: p.value.charAt(0).toUpperCase() + p.value.slice(1),
            blurb: p.label,
          }))}
        />
      </Card>

      <Card title="Voice" subtitle="Shapes cover letters and open-ended ATS answers.">
        <div className="pf-grid">
          <Field label="Tone">
            <Input
              value={style.tone}
              placeholder="Direct, crisp, technical"
              onChange={(e) => patch({ tone: e.target.value })}
            />
            {options?.writing_tones && options.writing_tones.length > 0 && (
              <div className="pf-chip-row mt-1.5">
                {options.writing_tones.map((t) => (
                  <Chip key={t} active={style.tone === t} onClick={() => patch({ tone: t })}>
                    {t}
                  </Chip>
                ))}
              </div>
            )}
          </Field>
          <Field label="Length">
            <Select
              aria-label="Letter length"
              value={style.length}
              allowClear={false}
              maxVisible={4}
              searchable={false}
              options={letterLengths(options).map((l) => ({ value: l.value, label: l.label }))}
              onChange={(v) => patch({ length: v as WritingStyle['length'] })}
            />
          </Field>
          <Field label="Structure" wide>
            <Input
              value={style.structure}
              placeholder="Hook -> 2 concrete proof points -> Why this team -> Clean close"
              onChange={(e) => patch({ structure: e.target.value })}
            />
          </Field>
          <Field label="Themes to emphasise" help="Comma-separated.">
            <Input
              value={csv(style.themes)}
              placeholder="ownership, reliability, shipping velocity"
              onChange={(e) => patch({ themes: parseCsv(e.target.value) })}
            />
          </Field>
          <Field label="Phrases to avoid" help="Comma-separated.">
            <Input
              value={csv(style.avoid_phrases)}
              placeholder="passionate about, thrilled to apply, synergy"
              onChange={(e) => patch({ avoid_phrases: parseCsv(e.target.value) })}
            />
          </Field>
        </div>
      </Card>

      <Card title="Your own words" subtitle="Optional. Gives the AI something real to match.">
        <div className="pf-grid">
          <Field label="Custom writing rules" wide>
            <Textarea
              rows={3}
              value={style.custom_instructions}
              placeholder="e.g. Never open with “I am writing to express my interest”. Lead with a concrete system I built."
              onChange={(e) => patch({ custom_instructions: e.target.value })}
            />
          </Field>
          <Field
            label="Sample letter"
            help="Used for rhythm and directness only. Old company details are not copied."
            wide
          >
            <Textarea
              rows={6}
              value={style.sample_letter}
              placeholder="Paste a cover letter or note you actually wrote."
              onChange={(e) => patch({ sample_letter: e.target.value })}
            />
          </Field>
        </div>
      </Card>
    </div>
  )
}
