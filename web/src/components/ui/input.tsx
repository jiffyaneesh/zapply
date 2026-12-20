import type * as React from 'react'
import { cn } from '@/lib/utils'

export function Input({ className, type = 'text', ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-[38px] w-full min-w-0 rounded-[var(--radius-control)] border border-input bg-card px-2.5 py-2 text-[13px] text-foreground shadow-[var(--shadow-xs)] transition-[border-color,box-shadow] duration-150 outline-none placeholder:text-[var(--ink-3)] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-[var(--forest-soft)] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45',
        className,
      )}
      {...props}
    />
  )
}
