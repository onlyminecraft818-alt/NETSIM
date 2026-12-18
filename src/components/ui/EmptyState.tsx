import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from '../../lib/cx'

export interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description?: ReactNode
  /** Call to action shown below the text. */
  action?: ReactNode
  className?: string
}

/** Shown when a list or a log has nothing to display. Always explains why it is empty. */
export function EmptyState({ icon: Glyph, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cx('flex flex-col items-center justify-center px-6 py-10 text-center', className)}>
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-raised text-ink-subtle">
        <Glyph className="h-5 w-5" aria-hidden />
      </span>
      <h3 className="mt-3 text-sm leading-5 font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-[13px] leading-5 text-ink-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
