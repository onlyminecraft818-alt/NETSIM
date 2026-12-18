import type { ReactNode } from 'react'
import { cx } from '../../lib/cx'

export interface SegmentedOption<T extends string | number> {
  value: T
  label: ReactNode
}

export interface SegmentedControlProps<T extends string | number> {
  /** Accessible name of the group. */
  label: string
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}

/** Compact single-choice control rendered as a radio group. */
export function SegmentedControl<T extends string | number>({
  label,
  options,
  value,
  onChange,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx('inline-flex max-w-full rounded-lg border border-line bg-surface-alt p-0.5', className)}
    >
      {options.map((option) => {
        const checked = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={checked}
            onClick={() => {
              if (!checked) onChange(option.value)
            }}
            className={cx(
              'focus-ring h-8 cursor-pointer rounded-md px-3 text-[13px] leading-5 font-medium whitespace-nowrap transition-colors duration-150',
              checked ? 'bg-surface text-ink shadow-card' : 'text-ink-muted hover:text-ink',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
