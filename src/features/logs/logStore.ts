import type { LogChannel, LogEntry, LogFilter, LogLevel } from '../../engine/types'
import { createId } from '../../lib/id'
import type { SafeStorage } from '../../lib/storage'
import { STORAGE_KEYS } from '../../lib/storageKeys'
import { createStore, type Store } from '../../lib/store'

export interface LogState {
  /** Entries in recording order, oldest first. */
  entries: LogEntry[]
  /** Maximum number of entries kept per channel. */
  retention: number
}

export interface LogInput {
  channel: LogChannel
  level: LogLevel
  /** Module recording the entry, e.g. `app`, `theme`, `storage`. */
  source: string
  message: string
  detail?: string
  /** Defaults to the current time. Tests pass an explicit timestamp. */
  timestamp?: number
}

const CHANNELS: readonly LogChannel[] = ['activity', 'system']
const LEVELS: readonly LogLevel[] = ['info', 'success', 'warning', 'error']

export interface LogCounts {
  activity: number
  system: number
}

/** Returns the entries that match every given filter field. */
export function filterEntries(entries: readonly LogEntry[], filter: LogFilter): LogEntry[] {
  const text = filter.text?.trim().toLowerCase()
  return entries.filter((entry) => {
    if (filter.channel !== undefined && entry.channel !== filter.channel) return false
    if (filter.level !== undefined && entry.level !== filter.level) return false
    if (filter.source !== undefined && entry.source !== filter.source) return false
    if (text !== undefined && text !== '') {
      const haystack = `${entry.message} ${entry.detail ?? ''}`.toLowerCase()
      if (!haystack.includes(text)) return false
    }
    return true
  })
}

/** Counts the entries of each channel. */
export function countByChannel(entries: readonly LogEntry[]): LogCounts {
  return {
    activity: entries.filter((entry) => entry.channel === 'activity').length,
    system: entries.filter((entry) => entry.channel === 'system').length,
  }
}

function isLogEntry(value: unknown): value is LogEntry {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Record<string, unknown>
  return (
    typeof entry.id === 'string' &&
    typeof entry.seq === 'number' &&
    Number.isFinite(entry.seq) &&
    typeof entry.timestamp === 'number' &&
    Number.isFinite(entry.timestamp) &&
    CHANNELS.includes(entry.channel as LogChannel) &&
    LEVELS.includes(entry.level as LogLevel) &&
    typeof entry.source === 'string' &&
    typeof entry.message === 'string' &&
    (entry.detail === undefined || typeof entry.detail === 'string')
  )
}

/** Reads saved entries and drops every malformed record instead of failing as a whole. */
export function decodeLogEntries(raw: unknown): LogEntry[] | null {
  if (typeof raw !== 'object' || raw === null) return null
  const stored = raw as { version?: unknown; entries?: unknown }
  if (stored.version !== 1 || !Array.isArray(stored.entries)) return null
  return stored.entries.filter(isLogEntry)
}

/** Shape written to localStorage. */
interface StoredLogs {
  version: 1
  entries: LogEntry[]
}

/**
 * Activity and system log. Entries are kept outside React, capped per channel
 * and mirrored to localStorage so they survive a reload.
 */
export class LogStore {
  private readonly store: Store<LogState>
  private readonly storage: SafeStorage
  private readonly key: string
  private seq: number

  constructor(storage: SafeStorage, key: string = STORAGE_KEYS.logs, retention: number) {
    this.storage = storage
    this.key = key
    const empty: LogState = { entries: [], retention }
    const loaded = storage.get(key, empty, (raw) => {
      const entries = decodeLogEntries(raw)
      return entries ? { entries: trimEntries(entries, retention), retention } : null
    })
    this.seq = loaded.entries.reduce((highest, entry) => Math.max(highest, entry.seq), 0)
    this.store = createStore(loaded)
  }

  getState = (): LogState => this.store.getState()

  subscribe = (listener: () => void): (() => void) => this.store.subscribe(listener)

  /** Returns entries in recording order (oldest first) that match the filter. */
  getEntries(filter: LogFilter = {}): LogEntry[] {
    return filterEntries(this.getState().entries, filter)
  }

  /** Records an entry and returns it. */
  append(input: LogInput): LogEntry {
    const state = this.getState()
    this.seq += 1
    const entry: LogEntry = {
      id: createId('log'),
      seq: this.seq,
      timestamp: input.timestamp ?? Date.now(),
      channel: input.channel,
      level: input.level,
      source: input.source,
      message: input.message,
      ...(input.detail !== undefined ? { detail: input.detail } : {}),
    }
    this.commit([...state.entries, entry])
    return entry
  }

  /**
   * Removes the entries of one channel, or of both channels when no channel
   * is given. Returns the number of removed entries.
   */
  clear(channel?: LogChannel): number {
    const state = this.getState()
    const remaining = channel === undefined ? [] : state.entries.filter((entry) => entry.channel !== channel)
    if (remaining.length === state.entries.length) return 0
    this.commit(remaining)
    return state.entries.length - remaining.length
  }

  /**
   * Changes how many entries each channel keeps and drops the oldest entries
   * that exceed the new limit. Returns the number of dropped entries.
   */
  setRetention(retention: number): number {
    const state = this.getState()
    const entries = trimEntries(state.entries, retention)
    if (entries.length === state.entries.length && state.retention === retention) return 0
    this.store.setState({ entries, retention })
    return state.entries.length - entries.length
  }

  private commit(entries: LogEntry[]): void {
    const retention = this.getState().retention
    const trimmed = trimEntries(entries, retention)
    const stored: StoredLogs = { version: 1, entries: trimmed }
    this.storage.set(this.key, stored)
    this.store.setState({ entries: trimmed, retention })
  }
}

/** Removes the oldest entries of every channel that exceeds `retention`. */
export function trimEntries(entries: readonly LogEntry[], retention: number): LogEntry[] {
  const allowed = new Map<LogChannel, number>()
  const kept: LogEntry[] = []
  // Walk from newest to oldest so the newest entries win.
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]
    if (!entry) continue
    const remaining = allowed.get(entry.channel) ?? retention
    if (remaining <= 0) continue
    allowed.set(entry.channel, remaining - 1)
    kept.push(entry)
  }
  return kept.reverse()
}
