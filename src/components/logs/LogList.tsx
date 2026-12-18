import { ScrollText } from 'lucide-react'
import type { LogEntry, LogLevel } from '../../engine/types'
import { formatTime } from '../../lib/format'
import { cx } from '../../lib/cx'
import { EmptyState } from '../ui/EmptyState'

const LEVELS: Record<LogLevel, { label: string; dot: string }> = {
  info: { label: 'Info', dot: 'bg-ink-subtle' },
  success: { label: 'Success', dot: 'bg-success' },
  warning: { label: 'Warning', dot: 'bg-warning' },
  error: { label: 'Error', dot: 'bg-danger' },
}

/** Accessible text of a log level. */
export function logLevelLabel(level: LogLevel): string {
  return LEVELS[level].label
}

/** Colored dot that marks the level of an entry. Hidden from screen readers; the text follows the message. */
export function LogLevelDot({ level }: { level: LogLevel }) {
  return <span className={cx('mt-[7px] h-2 w-2 shrink-0 rounded-full', LEVELS[level].dot)} aria-hidden />
}

export interface LogListProps {
  entries: readonly LogEntry[]
  emptyTitle: string
  emptyDescription?: string
}

/** Compact chronological list of log entries, newest first. */
export function LogList({ entries, emptyTitle, emptyDescription }: LogListProps) {
  if (entries.length === 0) {
    return <EmptyState icon={ScrollText} title={emptyTitle} description={emptyDescription} className="py-8" />
  }

  return (
    <ol className="divide-y divide-line">
      {entries.map((entry) => (
        <li key={entry.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
          <LogLevelDot level={entry.level} />
          <div className="min-w-0 flex-1">
            <p className="text-sm leading-5 break-words text-ink">
              <span className="sr-only">{LEVELS[entry.level].label}: </span>
              {entry.message}
            </p>
            {entry.detail && <p className="mt-0.5 text-xs leading-5 break-words text-ink-muted">{entry.detail}</p>}
          </div>
          <time
            dateTime={new Date(entry.timestamp).toISOString()}
            className="shrink-0 text-xs leading-5 tabular-nums text-ink-subtle"
          >
            {formatTime(entry.timestamp)}
          </time>
        </li>
      ))}
    </ol>
  )
}
