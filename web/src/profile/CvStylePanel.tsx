import { ArrowDown, ArrowUp, ExternalLink } from 'lucide-react'
import { api, type CvStyle } from '../api'
import { Button, Chip, Input, Select, Textarea } from '../ui'
import { Card, ChoiceCards, Field, type PanelProps } from './fields'
import {
  DEFAULT_CV_STYLE,
  DEFAULT_SECTION_ORDER,
  cvAccents,
  cvDensities,
  cvFonts,
  cvTemplates,
} from './styleDefaults'

function SectionOrder({ order, onChange }: { order: string[]; onChange: (next: string[]) => void }) {
  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= order.length) return
    const next = [...order]
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange(next)
  }

  return (
    <ol className="pf-order">
      {order.map((name, i) => (
        <li key={name} className="pf-order-item">
          <span>
            <span className="num">{i + 1}</span>
            {name}
          </span>
          <span className="pf-inline-actions">
            <Button size="sm" variant="ghost" iconOnly disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${name} up`}>
              <ArrowUp size={13} strokeWidth={1.5} />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              iconOnly
              disabled={i === order.length - 1}
              onClick={() => move(i, 1)}
              aria-label={`Move ${name} down`}
            >
              <ArrowDown size={13} strokeWidth={1.5} />
            </Button>
          </span>
        </li>
      ))}
    </ol>
  )
}

export function CvStylePanel({ profile, options, onChange }: PanelProps) {
  const style: CvStyle = profile.cv_style || DEFAULT_CV_STYLE
  const patch = (p: Partial<CvStyle>) => onChange({ ...profile, cv_style: { ...style, ...p } })

  return (
    <div className="pf-panel">
      <Card
        title="Layout"
        subtitle="Controls how the tailored PDF is typeset."
        actions={
          <a className="ui-btn sm" href={api.previewPdfUrl()} target="_blank" rel="noreferrer">
            <ExternalLink size={13} strokeWidth={1.5} />
            Open master CV
          </a>
        }
      >
        <ChoiceCards
          label="Template"
          value={style.template}
          onChange={(v) => patch({ template: v as CvStyle['template'] })}
          options={cvTemplates(options).map((t) => ({ value: t.value, title: t.label, blurb: t.blurb }))}
        />
        <div className="pf-grid">
          <Field label="Typography">
            <Select
              aria-label="Typography"
              value={style.font}
              allowClear={false}
              maxVisible={4}
              searchable={false}
              options={cvFonts(options).map((f) => ({ value: f.value, label: f.label }))}
              onChange={(v) => patch({ font: v as CvStyle['font'] })}
            />
          </Field>
          <Field label="Page density">
            <Select
              aria-label="Page density"
              value={style.density}
              allowClear={false}
              maxVisible={4}
              searchable={false}
              options={cvDensities(options).map((d) => ({ value: d.value, label: d.label }))}
              onChange={(v) => patch({ density: v as CvStyle['density'] })}
            />
          </Field>
          <Field label="Accent colour" group wide>
            <div className="pf-chip-row">
              {cvAccents(options).map((a) => (
                <Chip
                  key={a.value}
                  active={style.accent_color === a.value}
                  onClick={() => patch({ accent_color: a.value as CvStyle['accent_color'] })}
                >
                  <span className="pf-swatch" style={{ background: a.hex || 'var(--ink-3)' }} />
                  {a.label}
                </Chip>
              ))}
            </div>
          </Field>
        </div>
      </Card>

      <Card title="Content" subtitle="Controls how the AI rewrites resume bullets.">
        <div className="pf-grid">
          <Field label="Max bullets per role">
            <Input
              type="number"
              min={1}
              max={10}
              value={style.max_bullets_per_role}
              onChange={(e) =>
                patch({ max_bullets_per_role: Math.max(1, Math.min(10, Number(e.target.value) || 4)) })
              }
            />
          </Field>
          <Field label="Bullet formula">
            <Input
              value={style.bullet_style}
              placeholder="Action verb + measurable outcome + tech stack"
              onChange={(e) => patch({ bullet_style: e.target.value })}
            />
          </Field>
          <Field label="Section order" group wide>
            <SectionOrder
              order={style.section_order?.length ? style.section_order : DEFAULT_SECTION_ORDER}
              onChange={(next) => patch({ section_order: next })}
            />
          </Field>
          <Field label="Custom tailoring instructions" wide>
            <Textarea
              rows={3}
              value={style.custom_instructions}
              placeholder="e.g. Keep the summary to 2 crisp sentences. Lead bullets with scale or latency when verified in source."
              onChange={(e) => patch({ custom_instructions: e.target.value })}
            />
          </Field>
        </div>
      </Card>
    </div>
  )
}
