import { useId, type ReactNode } from 'react'
import { cx } from '../../lib/cx'

export interface ToggleProps {
  /** Accessible name of the switch. Hidden visually when `hideLabel` is set, for rows that show the label themselves. */
  label: ReactNode
  description?: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  /** Hides the label next to the switch; screen readers still announce it. */
  hideLabel?: boolean
  className?: string
}

/** Accessible switch: a button with the `switch` role and a text label. */
export function Toggle({ label, description, checked, onChange, hideLabel = false, className }: ToggleProps) {
  const id = useId()
  const descriptionId = description ? `${id}-description` : undefined
  return (
    <div className={cx('flex items-start justify-between gap-4 py-3', className)}>
      <div className={cx('min-w-0', hideLabel && 'sr-only')}>
        <label htmlFor={id} className="block text-sm leading-5 font-medium text-ink">
          {label}
        </label>
        {description && (
          <p id={descriptionId} className="mt-0.5 text-[13px] leading-5 text-ink-muted">
            {description}
          </p>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={descriptionId}
        onClick={() => onChange(!checked)}
        className={cx(
          'focus-ring relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150',
          checked ? 'border-accent bg-accent' : 'border-line-strong bg-raised',
        )}
      >
        <span
          aria-hidden
          className={cx(
            'inline-block h-4 w-4 rounded-full transition-transform duration-150',
            checked ? 'translate-x-6 bg-accent-contrast' : 'translate-x-1 bg-ink-subtle',
          )}
        />
      </button>
    </div>
  )
}
