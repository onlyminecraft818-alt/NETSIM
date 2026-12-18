import type { ReactNode } from 'react'
import { cx } from '../../lib/cx'

export interface PageHeaderProps {
  title: string
  description?: ReactNode
  /** Status tag next to the title, such as "Phase 4". */
  badge?: ReactNode
  /** Primary actions of the page. */
  actions?: ReactNode
  className?: string
}

/** Heading block at the top of every page. The title is the page's level-one heading. */
export function PageHeader({ title, description, badge, actions, className }: PageHeaderProps) {
  return (
    <header className={cx('flex flex-wrap items-end justify-between gap-x-6 gap-y-3', className)}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl leading-7 font-semibold text-ink sm:text-2xl sm:leading-8">{title}</h1>
          {badge}
        </div>
        {description && <p className="mt-1 max-w-3xl text-sm leading-6 text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
