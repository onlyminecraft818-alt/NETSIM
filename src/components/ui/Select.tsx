import { useId } from 'react'
import { ChevronDown } from 'lucide-react'
import { cx } from '../../lib/cx'

export interface SelectOption<T extends string> {
  value: T
  label: string
}

export interface SelectProps<T extends string> {
  /** Accessible label of the select. */
  label: string
  /** Hides the label visually while keeping it for screen readers. */
  hideLabel?: boolean
  value: T
  onChange: (value: T) => void
  options: readonly SelectOption<T>[]
  className?: string
  disabled?: boolean
}

/** Single-choice control built on the native select element, styled like the other inputs. */
export function Select<T extends string>({
  label,
  hideLabel = false,
  value,
  onChange,
  options,
  className,
  disabled = false,
}: SelectProps<T>) {
  const id = useId()
  return (
    <div className={cx('flex min-w-0 flex-col gap-1.5', className)}>
      <label
        htmlFor={id}
        className={cx('text-sm leading-5 font-medium text-ink', hideLabel && 'sr-only')}
      >
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value as T)}
          disabled={disabled}
          className={cx(
            'focus-ring h-9 w-full cursor-pointer appearance-none rounded-lg border border-line-strong bg-surface pr-9 pl-3 text-sm text-ink',
            'disabled:cursor-not-allowed disabled:opacity-50',
          )}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-ink-subtle"
          aria-hidden
        />
      </div>
    </div>
  )
}
