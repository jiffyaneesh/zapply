import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { ShadcnButton } from '@/components/ui/button'
import { Kbd } from './Kbd'

export type ButtonVariant = 'default' | 'primary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
  iconOnly?: boolean
  shortcut?: string
  asChild?: boolean
  children?: ReactNode
}

export function Button({
  variant = 'default',
  size = 'md',
  iconOnly = false,
  shortcut,
  asChild = false,
  className,
  type = 'button',
  children,
  ...rest
}: Props) {
  const shadcnSize = iconOnly
    ? size === 'sm'
      ? 'icon-sm'
      : 'icon'
    : size === 'sm'
      ? 'sm'
      : 'default'

  return (
    <ShadcnButton
      type={type}
      variant={variant}
      size={shadcnSize}
      asChild={asChild}
      className={className}
      {...rest}
    >
      {asChild ? (
        children
      ) : (
        <>
          {children}
          {shortcut && <Kbd>{shortcut}</Kbd>}
        </>
      )}
    </ShadcnButton>
  )
}
