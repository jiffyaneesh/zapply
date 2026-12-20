import type * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-control)] text-[13px] font-medium leading-none transition-all duration-150 ease-[cubic-bezier(0.2,0.7,0.2,1)] cursor-pointer select-none disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-3.5 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-1 active:scale-[0.985]",
  {
    variants: {
      variant: {
        default:
          'border border-border bg-card text-foreground shadow-[var(--shadow-xs)] hover:border-[var(--ink-3)] hover:bg-card/90',
        primary:
          'border border-primary bg-primary text-primary-foreground shadow-[var(--shadow-xs)] hover:opacity-92',
        secondary:
          'border border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80',
        ghost:
          'border border-transparent bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
        danger:
          'border border-destructive bg-[var(--red-soft)] text-destructive hover:bg-destructive hover:text-destructive-foreground',
        link: 'border-transparent bg-transparent text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-3',
        sm: 'h-[30px] px-2.5 text-[12px] gap-1.5',
        lg: 'h-10 px-4 text-[14px]',
        icon: 'size-9 p-0',
        'icon-sm': 'size-[30px] p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export type ShadcnButtonProps = React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }

export function ShadcnButton({
  className,
  variant,
  size,
  asChild = false,
  type = 'button',
  ...props
}: ShadcnButtonProps) {
  const Comp = asChild ? Slot : 'button'
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : type}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}
