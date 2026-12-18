/** `activity` records what happens in the workspace; `system` records application-level diagnostics. */
export type LogChannel = 'activity' | 'system'

export type LogLevel = 'info' | 'success' | 'warning' | 'error'

/** One entry of the activity or system log. */
export interface LogEntry {
  id: string
  /** Monotonic sequence number, increasing in the order entries were recorded. */
  seq: number
  /** Epoch milliseconds. */
  timestamp: number
  channel: LogChannel
  level: LogLevel
  /** Module that recorded the entry, e.g. `app`, `theme`, `storage`, `topology`. */
  source: string
  message: string
  /** Optional second line with details. */
  detail?: string
}

export interface LogFilter {
  channel?: LogChannel
  level?: LogLevel
  source?: string
  /** Case-insensitive match against message and detail. */
  text?: string
}
