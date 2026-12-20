import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { Button, Textarea } from '../ui'
import { Card, Field } from './fields'

const MIN_RESUME_CHARS = 40

export function ImportPanel({ busy, onParse }: { busy: string; onParse: (text: string) => void }) {
  const [text, setText] = useState('')
  const canParse = !busy && text.trim().length >= MIN_RESUME_CHARS

  return (
    <div className="pf-panel">
      <Card
        title="Import from resume"
        subtitle="Paste plain text. Zapply extracts contact info, work history, education and skills into this profile. Review each tab afterwards, then save."
      >
        <Field label="Resume text">
          <Textarea
            rows={14}
            value={text}
            placeholder="Paste plain-text resume…"
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <div>
          <Button
            variant="primary"
            disabled={!canParse}
            onClick={() => {
              onParse(text)
              setText('')
            }}
          >
            <Sparkles size={14} strokeWidth={1.5} />
            {busy === 'parse' ? 'Parsing…' : 'Parse into profile'}
          </Button>
        </div>
      </Card>
    </div>
  )
}
