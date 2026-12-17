import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export type SelectOption = {
  value: string
  label: string
}

type Props = {
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  searchable?: boolean
  allowClear?: boolean
  emptyLabel?: string
  loading?: boolean
  /** Max visible rows before scroll. Default 6 — keeps menus short. */
  maxVisible?: number
  'aria-label'?: string
}

const ROW_H = 32

export function Select({
  value,
  options,
  onChange,
  placeholder = 'Choose…',
  disabled = false,
  searchable,
  allowClear = true,
  emptyLabel = 'No matches',
  loading = false,
  maxVisible = 6,
  'aria-label': ariaLabel,
}: Props) {
  const listId = useId()
  const wrapRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  const enableSearch = searchable ?? options.length > 8
  const selected = options.find((o) => o.value === value)
  const display = selected?.label || value || ''

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter((o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q))
  }, [options, query])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const idx = Math.max(0, filtered.findIndex((o) => o.value === value))
    const nextActive = idx === -1 ? 0 : idx
    queueMicrotask(() => setActive(nextActive))
    if (enableSearch) {
      requestAnimationFrame(() => searchRef.current?.focus())
    }
  }, [open, enableSearch, filtered, value])

  useEffect(() => {
    if (open) return
    queueMicrotask(() => setQuery(''))
  }, [open])

  const commit = (next: string) => {
    onChange(next)
    setOpen(false)
  }

  const onTriggerKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setOpen(true)
    }
  }

  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => Math.min(filtered.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const opt = filtered[active]
      if (opt) commit(opt.value)
    } else if (e.key === 'Home') {
      e.preventDefault()
      setActive(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      setActive(Math.max(0, filtered.length - 1))
    }
  }

  const panelMaxH = maxVisible * ROW_H + (enableSearch ? 40 : 0) + (allowClear && value ? ROW_H : 0)

  return (
    <div className={`ui-select${open ? ' open' : ''}${disabled ? ' disabled' : ''}`} ref={wrapRef}>
      <button
        type="button"
        className="ui-select-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={onTriggerKey}
      >
        <span className={display ? 'ui-select-value' : 'ui-select-placeholder'}>
          {loading ? 'Loading…' : display || placeholder}
        </span>
        <ChevronDown size={14} strokeWidth={1.5} className="ui-select-chevron" aria-hidden />
      </button>

      {open && (
        <div
          className="ui-select-panel"
          style={{ maxHeight: panelMaxH }}
          role="presentation"
          onKeyDown={onListKey}
        >
          {enableSearch && (
            <div className="ui-select-search">
              <input
                ref={searchRef}
                value={query}
                placeholder="Filter…"
                aria-label="Filter options"
                onChange={(e) => {
                  setQuery(e.target.value)
                  setActive(0)
                }}
              />
            </div>
          )}
          <ul id={listId} className="ui-select-list" role="listbox" aria-label={ariaLabel || placeholder}>
            {allowClear && value && (
              <li role="option" aria-selected={false}>
                <button type="button" className="ui-select-option muted" onClick={() => commit('')}>
                  Clear
                </button>
              </li>
            )}
            {filtered.length === 0 && <li className="ui-select-empty">{emptyLabel}</li>}
            {filtered.map((opt, i) => {
              const isSelected = opt.value === value
              const isActive = i === active
              return (
                <li key={opt.value} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    className={`ui-select-option${isSelected ? ' selected' : ''}${isActive ? ' active' : ''}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => commit(opt.value)}
                  >
                    <span>{opt.label}</span>
                    {isSelected && <Check size={13} strokeWidth={1.5} aria-hidden />}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
