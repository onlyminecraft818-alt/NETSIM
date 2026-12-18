import type { LogEntry, LogLevel } from '../../engine/types'
import type { LogStore } from './logStore'

/** Records what the user did in the workspace and the application. */
export function logActivity(store: LogStore, source: string, message: string, detail?: string): LogEntry {
  return store.append({ channel: 'activity', level: 'info', source, message, ...(detail !== undefined ? { detail } : {}) })
}

/** Records an application-level event such as startup or a storage problem. */
export function logSystem(
  store: LogStore,
  level: LogLevel,
  source: string,
  message: string,
  detail?: string,
): LogEntry {
  return store.append({ channel: 'system', level, source, message, ...(detail !== undefined ? { detail } : {}) })
}
