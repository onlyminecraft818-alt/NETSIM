import type { LogEntry } from '../../engine/types'
import { APP_NAME, APP_VERSION } from '../../lib/env'

/** Serializes log entries as a pretty-printed JSON document. */
export function serializeLogsJson(entries: readonly LogEntry[]): string {
  return JSON.stringify(
    {
      application: `${APP_NAME} ${APP_VERSION}`,
      exportedAt: new Date().toISOString(),
      count: entries.length,
      entries,
    },
    null,
    2,
  )
}

function csvCell(value: string | number | undefined): string {
  const text = String(value ?? '')
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Serializes log entries as RFC 4180 CSV with a header row. */
export function serializeLogsCsv(entries: readonly LogEntry[]): string {
  const header = ['id', 'seq', 'timestamp', 'channel', 'level', 'source', 'message', 'detail']
  const rows = entries.map((entry) =>
    [
      entry.id,
      entry.seq,
      new Date(entry.timestamp).toISOString(),
      entry.channel,
      entry.level,
      entry.source,
      entry.message,
      entry.detail ?? '',
    ]
      .map(csvCell)
      .join(','),
  )
  return [header.join(','), ...rows].join('\r\n')
}

/** Triggers a browser download of a text file. */
export function downloadTextFile(filename: string, content: string, mediaType: string): void {
  const blob = new Blob([content], { type: mediaType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
