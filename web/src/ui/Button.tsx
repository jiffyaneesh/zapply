import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Kbd } from './Kbd'

export type ButtonVariant = 'default' | 'primary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
  iconOnly?: boolean
  shortcut?: string
  children?: ReactNode
}

export function Button({
  variant = 'default',
  size = 'md',
  iconOnly = false,
  shortcut,
  className = '',
  type = 'button',
  children,
  ...rest
}: Props) {
  const classes = [
    'ui-btn',
    variant !== 'default' ? variant : '',
    size === 'sm' ? 'sm' : '',
    iconOnly ? 'icon-only' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button type={type} className={classes} {...rest}>
      {children}
      {shortcut && <Kbd>{shortcut}</Kbd>}
    </button>
  )
}
