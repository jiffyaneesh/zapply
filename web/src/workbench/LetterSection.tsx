import { useState } from 'react'
import { Edit3, Save, Sparkles } from 'lucide-react'
import type { Tailor } from '../api'
import { Button, Chip, Section } from '../ui'

type Props = {
  tailor?: Tailor
  busy: string
  onTailor: () => void
  onSaveLetter: (text: string) => Promise<void>
}

export function LetterSection({ tailor, busy, onTailor, onSaveLetter }: Props) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<string | null>(null)

  if (!tailor) {
    return (
      <Section
        title="Cover letter"
        subtitle="Tailor this role to evaluate cover letter policy and draft a letter."
        actions={
          <Button size="sm" variant="primary" disabled={!!busy} onClick={onTailor} shortcut="T">
            <Sparkles size={13} strokeWidth={1.5} />
            Tailor role
          </Button>
        }
      >
        <p className="wb-field-help" style={{ margin: 0 }}>
          No cover letter decision recorded yet.
        </p>
      </Section>
    )
  }

  const currentText = draft ?? tailor.cover_letter ?? ''

  return (
    <Section
      title="Cover letter"
      actions={
        <div className="wb-row-inline">
          <Chip tone={tailor.cover_letter_needed ? 'forest' : 'slate'}>
            {tailor.cover_letter_needed ? 'Written' : 'Skipped by policy'}
          </Chip>
          {!editing ? (
            <Button
              size="sm"
              onClick={() => {
                setDraft(tailor.cover_letter || '')
                setEditing(true)
              }}
            >
              <Edit3 size={13} strokeWidth={1.5} />
              Edit
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              disabled={!!busy}
              onClick={async () => {
                await onSaveLetter(currentText)
                setEditing(false)
                setDraft(null)
              }}
            >
              <Save size={13} strokeWidth={1.5} />
              Save letter
            </Button>
          )}
        </div>
      }
    >
      {tailor.cover_letter_rationale && (
        <div className="wb-letter-why">
          <strong>Why this letter:</strong> {tailor.cover_letter_rationale}
        </div>
      )}

      {editing ? (
        <textarea
          value={currentText}
          onChange={(e) => setDraft(e.target.value)}
          rows={10}
          style={{ maxWidth: '68ch', fontFamily: 'var(--font-doc)', fontSize: 'var(--text-17)' }}
          placeholder="Write or refine cover letter…"
        />
      ) : (
        <article className="wb-letter-sheet">
          {tailor.cover_letter || 'Skipped by cover letter policy. Click Edit to write one manually.'}
        </article>
      )}
    </Section>
  )
}
