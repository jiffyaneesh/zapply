import type { ReactNode } from 'react'
import { PopoverContent, PopoverRoot, PopoverTrigger } from '@/components/ui/popover'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: ReactNode
  children: ReactNode
  align?: 'left' | 'right'
}

export function Popover({ open, onOpenChange, trigger, children, align = 'right' }: Props) {
  return (
    <PopoverRoot open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align={align === 'left' ? 'start' : 'end'}>{children}</PopoverContent>
    </PopoverRoot>
  )
}
