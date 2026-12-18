import type { LucideIcon } from 'lucide-react'
import { Badge } from './Badge'
import { cx } from '../../lib/cx'

export interface StatCardProps {
  label: string
  /** Pre-formatted value, e.g. `1,284`. */
  value: string
  /** One line below the value. */
  hint?: string
  icon?: LucideIcon
  /** Marks the value as illustrative data that is not measured from the workspace. */
  sample?: boolean
  className?: string
}

/** A single metric with its label, value and an optional "Sample" marker. */
export function StatCard({ label, value, hint, icon: Icon, sample = false, className }: StatCardProps) {
  return (
    <div className={cx('rounded-xl border border-line bg-surface p-4 shadow-card sm:p-5', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] leading-5 font-medium text-ink-muted">{label}</span>
        {sample ? (
          <Badge tone="warning">Sample</Badge>
        ) : (
          Icon && (
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-accent/10 text-accent">
              <Icon className="h-4 w-4" aria-hidden />
            </span>
          )
        )}
      </div>
      <p className="mt-2 text-2xl leading-8 font-semibold tabular-nums text-ink">{value}</p>
      {hint && <p className="mt-1 text-xs leading-5 text-ink-subtle">{hint}</p>}
    </div>
  )
}
