import type { ReactNode } from 'react'

type Props = {
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
  children: ReactNode
}

export function Section({ title, subtitle, actions, className = '', children }: Props) {
  return (
    <section className={`ui-section ${className}`.trim()}>
      {(title || actions) && (
        <div className="ui-section-head">
          <div>
            {title && <h3 className="ui-section-title">{title}</h3>}
            {subtitle && <p className="ui-section-sub">{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}
