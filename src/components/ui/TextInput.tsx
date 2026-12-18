import { useId, type InputHTMLAttributes } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cx } from '../../lib/cx'

export interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Accessible label. Search fields show a visible placeholder and keep the label hidden. */
  label: string
  /** Hides the label visually while keeping it for screen readers. */
  hideLabel?: boolean
  icon?: LucideIcon
}

/** Single-line text input with an optional leading icon. */
export function TextInput({ label, hideLabel = false, icon: Glyph, className, id, ...rest }: TextInputProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className={cx('text-sm leading-5 font-medium text-ink', hideLabel && 'sr-only')}>
        {label}
      </label>
      <div className="relative">
        {Glyph && (
          <Glyph
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-subtle"
            aria-hidden
          />
        )}
        <input
          id={inputId}
          type="search"
          className={cx(
            'focus-ring h-9 w-full rounded-lg border border-line-strong bg-surface text-sm text-ink placeholder:text-ink-subtle',
            Glyph ? 'pr-3 pl-9' : 'px-3',
          )}
          {...rest}
        />
      </div>
    </div>
  )
}
