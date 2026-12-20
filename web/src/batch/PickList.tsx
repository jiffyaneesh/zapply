import type { ReactNode } from 'react'
import { Button, Checkbox } from '../ui'

export type PickItem = {
  id: number
  title: string
  subtitle?: string
  lead?: ReactNode
  trailing?: ReactNode
}

type Props = {
  items: PickItem[]
  picked: ReadonlySet<number>
  emptyText: string
  onToggle: (id: number) => void
  onToggleAll: () => void
}

export function PickList({ items, picked, emptyText, onToggle, onToggleAll }: Props) {
  if (items.length === 0) return <p className="bt-empty">{emptyText}</p>

  const allPicked = picked.size === items.length
  return (
    <>
      <div className="bt-card-foot">
        <span className="bt-help">
          {picked.size} of {items.length} selected
        </span>
        <Button size="sm" variant="ghost" onClick={onToggleAll}>
          {allPicked ? 'Clear' : 'Select all'}
        </Button>
      </div>
      <div className="bt-list">
        {items.map((item) => {
          const isChecked = picked.has(item.id)
          return (
            <div
              key={item.id}
              className="bt-row"
              role="checkbox"
              aria-checked={isChecked}
              tabIndex={0}
              onClick={() => onToggle(item.id)}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault()
                  onToggle(item.id)
                }
              }}
            >
              <Checkbox
                checked={isChecked}
                onCheckedChange={() => onToggle(item.id)}
                onClick={(e) => e.stopPropagation()}
                aria-label={item.title}
              />
              {item.lead}
              <span className="bt-row-copy">
                <span className="bt-row-title">{item.title}</span>
                {item.subtitle && <span className="bt-row-sub">{item.subtitle}</span>}
              </span>
              {item.trailing}
            </div>
          )
        })}
      </div>
    </>
  )
}
