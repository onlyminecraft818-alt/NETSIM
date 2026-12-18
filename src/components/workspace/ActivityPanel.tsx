import { useMemo } from 'react'
import { logLevelLabel, LogLevelDot } from '../logs/LogList'
import type { LogEntry } from '../../engine/types'
import { formatTime } from '../../lib/format'

const MAX_ENTRIES = 40

/** Bottom panel: the most recent workspace events, newest first. */
export function ActivityPanel({ entries }: { entries: readonly LogEntry[] }) {
  const recent = useMemo(() => entries.filter((entry) => entry.source === 'topology').slice(-MAX_ENTRIES).reverse(), [entries])
  if (recent.length === 0) {
    return <p className="px-4 py-4 text-sm text-ink-muted">No workspace events yet. Add a device to get started.</p>
  }
  return (
    <ol className="max-h-44 divide-y divide-line overflow-y-auto px-4" aria-label="Recent workspace events">
      {recent.map((entry) => (
        <li key={entry.id} className="flex gap-3 py-2">
          <LogLevelDot level={entry.level} />
          <p className="min-w-0 flex-1 text-[13px] leading-5 break-words text-ink">
            <span className="sr-only">{logLevelLabel(entry.level)}: </span>
            {entry.message}
            {entry.detail && <span className="text-ink-muted"> {entry.detail}</span>}
          </p>
          <time dateTime={new Date(entry.timestamp).toISOString()} className="shrink-0 text-xs leading-5 tabular-nums text-ink-subtle">
            {formatTime(entry.timestamp)}
          </time>
        </li>
      ))}
    </ol>
  )
}
