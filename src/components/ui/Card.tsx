import { useId, type ReactNode } from 'react'
import { cx } from '../../lib/cx'

export interface CardProps {
  /** Heading of the card. Omit for a card without a header. */
  title?: ReactNode
  description?: ReactNode
  /** Controls shown on the right side of the header. */
  actions?: ReactNode
  children?: ReactNode
  className?: string
  bodyClassName?: string
}

/** Panel with an optional header. Every bordered region of the interface uses it. */
export function Card({ title, description, actions, children, className, bodyClassName }: CardProps) {
  const titleId = useId()
  return (
    <section
      aria-labelledby={title !== undefined ? titleId : undefined}
      className={cx('flex flex-col rounded-xl border border-line bg-surface shadow-card', className)}
    >
      {title !== undefined && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[15px] leading-6 font-semibold text-ink">
              {title}
            </h2>
            {description && <p className="mt-0.5 text-[13px] leading-5 text-ink-muted">{description}</p>}
          </div>
          {/* Below the `sm` breakpoint the actions may shrink, so their controls wrap instead of running past the card. */}
          {actions && <div className="flex min-w-0 flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>}
        </header>
      )}
      {children && <div className={cx('flex-1 p-5', bodyClassName)}>{children}</div>}
    </section>
  )
}
