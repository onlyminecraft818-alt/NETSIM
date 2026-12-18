import type { ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from 'lucide-react'
import { cx } from '../../lib/cx'

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger'

const TONES: Record<NoticeTone, { frame: string; icon: string; glyph: LucideIcon }> = {
  info: { frame: 'border-accent/30 bg-accent/5', icon: 'text-accent', glyph: Info },
  success: { frame: 'border-success/30 bg-success/5', icon: 'text-success', glyph: CircleCheck },
  warning: { frame: 'border-warning/40 bg-warning/5', icon: 'text-warning', glyph: TriangleAlert },
  danger: { frame: 'border-danger/40 bg-danger/5', icon: 'text-danger', glyph: CircleAlert },
}

export interface NoticeProps {
  tone?: NoticeTone
  title?: ReactNode
  children?: ReactNode
  className?: string
}

/** Bordered message that explains a state of the application, such as a limitation or a pending phase. */
export function Notice({ tone = 'info', title, children, className }: NoticeProps) {
  const { frame, icon, glyph: Glyph } = TONES[tone]
  return (
    <div className={cx('flex gap-3 rounded-lg border p-4', frame, className)}>
      <Glyph className={cx('mt-0.5 h-4 w-4 shrink-0', icon)} aria-hidden />
      <div className="min-w-0 text-sm leading-6 text-ink-muted">
        {title && <p className="font-medium text-ink">{title}</p>}
        {children && <div className={title ? 'mt-0.5' : undefined}>{children}</div>}
      </div>
    </div>
  )
}
