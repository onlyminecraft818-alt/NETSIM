import { describe, expect, it, vi } from 'vitest'
import type { LogEntry } from '../../engine/types'
import { createMemoryStorage, createSafeStorage, type SafeStorage } from '../../lib/storage'
import { STORAGE_KEYS } from '../../lib/storageKeys'
import { downloadTextFile, serializeLogsCsv, serializeLogsJson } from './logExport'
import { logActivity, logSystem } from './logger'
import { LogStore, countByChannel, decodeLogEntries, filterEntries, trimEntries } from './logStore'

const T0 = Date.UTC(2026, 11, 18, 9, 0, 0)

function entry(overrides: Partial<LogEntry> & { id: string }): LogEntry {
  return {
    seq: 1,
    timestamp: T0,
    channel: 'activity',
    level: 'info',
    source: 'test',
    message: 'message',
    ...overrides,
  }
}

describe('filterEntries and countByChannel', () => {
  const entries: LogEntry[] = [
    entry({ id: 'a', channel: 'activity', level: 'info', message: 'Theme changed to Light.', source: 'theme' }),
    entry({ id: 'b', channel: 'system', level: 'warning', message: 'Storage unavailable', source: 'storage' }),
    entry({ id: 'c', channel: 'system', level: 'info', message: 'Started', detail: 'production build', source: 'app' }),
  ]

  it('returns every entry without a filter', () => {
    expect(filterEntries(entries, {})).toEqual(entries)
    expect(filterEntries(entries, { text: '   ' })).toEqual(entries)
  })

  it('filters by channel, level and source', () => {
    expect(filterEntries(entries, { channel: 'system' }).map((e) => e.id)).toEqual(['b', 'c'])
    expect(filterEntries(entries, { level: 'warning' }).map((e) => e.id)).toEqual(['b'])
    expect(filterEntries(entries, { source: 'app' }).map((e) => e.id)).toEqual(['c'])
    expect(filterEntries(entries, { channel: 'system', level: 'info' }).map((e) => e.id)).toEqual(['c'])
  })

  it('searches message and detail, ignoring case', () => {
    expect(filterEntries(entries, { text: 'light' }).map((e) => e.id)).toEqual(['a'])
    expect(filterEntries(entries, { text: 'PRODUCTION' }).map((e) => e.id)).toEqual(['c'])
    expect(filterEntries(entries, { text: 'nothing' })).toEqual([])
  })

  it('counts the channels', () => {
    expect(countByChannel(entries)).toEqual({ activity: 1, system: 2 })
    expect(countByChannel([])).toEqual({ activity: 0, system: 0 })
  })
})

describe('trimEntries', () => {
  it('keeps the newest entries of each channel within the limit', () => {
    const entries = Array.from({ length: 6 }, (_, index) =>
      entry({ id: `e${index}`, seq: index + 1, channel: index % 2 === 0 ? 'activity' : 'system' }),
    )
    const kept = trimEntries(entries, 2)
    expect(kept.map((e) => e.id)).toEqual(['e2', 'e3', 'e4', 'e5'])
    // Original order, oldest first, is preserved.
    expect(kept.map((e) => e.seq)).toEqual([3, 4, 5, 6])
  })

  it('keeps everything below the limit and nothing with a limit of zero', () => {
    const entries = [entry({ id: 'a' }), entry({ id: 'b' })]
    expect(trimEntries(entries, 250)).toEqual(entries)
    expect(trimEntries(entries, 0)).toEqual([])
  })
})

describe('decodeLogEntries', () => {
  it('reads a valid stored log', () => {
    const stored = { version: 1, entries: [entry({ id: 'a' })] }
    expect(decodeLogEntries(stored)).toEqual(stored.entries)
  })

  it('drops malformed entries one by one', () => {
    const stored = {
      version: 1,
      entries: [
        entry({ id: 'ok' }),
        { ...entry({ id: 'bad-level' }), level: 'verbose' },
        { ...entry({ id: 'bad-channel' }), channel: 'debug' },
        { ...entry({ id: 'no-message' }), message: undefined },
        { ...entry({ id: 'bad-time' }), timestamp: 'yesterday' },
        null,
        'text',
      ],
    }
    expect(decodeLogEntries(stored)?.map((e) => e.id)).toEqual(['ok'])
  })

  it('rejects an envelope of another version or shape', () => {
    expect(decodeLogEntries({ version: 2, entries: [] })).toBeNull()
    expect(decodeLogEntries({ version: 1 })).toBeNull()
    expect(decodeLogEntries(null)).toBeNull()
    expect(decodeLogEntries('text')).toBeNull()
  })
})

function createLogStore(retention = 250, raw?: string): { store: LogStore; storage: SafeStorage } {
  const backing = createMemoryStorage()
  if (raw !== undefined) backing.setItem(STORAGE_KEYS.logs, raw)
  const storage = createSafeStorage(() => backing)
  return { store: new LogStore(storage, STORAGE_KEYS.logs, retention), storage }
}

describe('LogStore', () => {
  it('starts empty', () => {
    expect(createLogStore().store.getState()).toEqual({ entries: [], retention: 250 })
  })

  it('appends entries with increasing sequence numbers and timestamps', () => {
    const { store } = createLogStore()
    const first = store.append({ channel: 'activity', level: 'info', source: 'app', message: 'First', timestamp: T0 })
    const second = store.append({ channel: 'system', level: 'error', source: 'storage', message: 'Second', timestamp: T0 + 5 })
    expect(first).toMatchObject({ seq: 1, timestamp: T0, channel: 'activity', level: 'info', source: 'app', message: 'First' })
    expect(second).toMatchObject({ seq: 2, timestamp: T0 + 5 })
    expect(first.id).not.toBe(second.id)
    expect('detail' in first).toBe(false)
    expect(store.getEntries()).toEqual([first, second])
  })

  it('uses the current time when no timestamp is given', () => {
    const { store } = createLogStore()
    const before = Date.now()
    const created = store.append({ channel: 'activity', level: 'info', source: 'app', message: 'Now' })
    expect(created.timestamp).toBeGreaterThanOrEqual(before)
    expect(created.timestamp).toBeLessThanOrEqual(Date.now())
  })

  it('persists entries and continues the sequence number after a reload', () => {
    const first = createLogStore()
    first.store.append({ channel: 'activity', level: 'info', source: 'app', message: 'One' })
    first.store.append({ channel: 'system', level: 'info', source: 'app', message: 'Two' })

    const second = createLogStore(250, JSON.stringify({ version: 1, entries: first.store.getState().entries }))
    expect(second.store.getEntries().map((e) => e.message)).toEqual(['One', 'Two'])
    expect(second.store.append({ channel: 'system', level: 'info', source: 'app', message: 'Three' }).seq).toBe(3)
  })

  it('applies the retention limit to each channel separately, dropping the oldest', () => {
    const { store } = createLogStore(2)
    for (let index = 1; index <= 3; index += 1) {
      store.append({ channel: 'activity', level: 'info', source: 'app', message: `activity ${index}` })
    }
    store.append({ channel: 'system', level: 'info', source: 'app', message: 'system 1' })
    expect(store.getEntries().map((e) => e.message)).toEqual(['activity 2', 'activity 3', 'system 1'])
  })

  it('clears one channel or both channels', () => {
    const { store } = createLogStore()
    store.append({ channel: 'activity', level: 'info', source: 'app', message: 'One' })
    store.append({ channel: 'system', level: 'info', source: 'app', message: 'Two' })

    expect(store.clear('activity')).toBe(1)
    expect(store.getEntries().map((e) => e.channel)).toEqual(['system'])
    expect(store.clear('activity')).toBe(0)

    expect(store.clear()).toBe(1)
    expect(store.getEntries()).toEqual([])
    expect(store.clear()).toBe(0)
  })

  it('lowers the retention limit and drops the entries above it', () => {
    const { store } = createLogStore()
    for (let index = 1; index <= 4; index += 1) {
      store.append({ channel: 'system', level: 'info', source: 'app', message: `entry ${index}` })
    }
    expect(store.setRetention(2)).toBe(2)
    expect(store.getState()).toMatchObject({ retention: 2 })
    expect(store.getEntries().map((e) => e.message)).toEqual(['entry 3', 'entry 4'])
    expect(store.setRetention(2)).toBe(0)
    expect(store.setRetention(100)).toBe(0)
  })

  it('notifies subscribers on every change', () => {
    const { store } = createLogStore()
    const listener = vi.fn()
    store.subscribe(listener)
    store.append({ channel: 'activity', level: 'info', source: 'app', message: 'One' })
    store.clear()
    store.setRetention(10)
    expect(listener).toHaveBeenCalledTimes(3)
  })

  it('returns filtered entries in recording order', () => {
    const { store } = createLogStore()
    store.append({ channel: 'activity', level: 'info', source: 'app', message: 'One' })
    store.append({ channel: 'system', level: 'info', source: 'app', message: 'Two' })
    expect(store.getEntries({ channel: 'system' }).map((e) => e.message)).toEqual(['Two'])
  })
})

describe('logger helpers', () => {
  it('record an activity and a system entry with the right channel and level', () => {
    const { store } = createLogStore()
    logActivity(store, 'theme', 'Theme changed to Light.', 'Previously Dark.')
    logSystem(store, 'warning', 'storage', 'Local storage is unavailable.')
    const [activity, system] = store.getEntries()
    expect(activity).toMatchObject({
      channel: 'activity',
      level: 'info',
      source: 'theme',
      message: 'Theme changed to Light.',
      detail: 'Previously Dark.',
    })
    expect(system).toMatchObject({ channel: 'system', level: 'warning', source: 'storage' })
    expect('detail' in (system ?? {})).toBe(false)
  })
})

describe('log export', () => {
  const entries: LogEntry[] = [
    entry({
      id: 'log-1',
      seq: 1,
      timestamp: T0,
      channel: 'activity',
      level: 'info',
      source: 'theme',
      message: 'Theme changed to Light.',
      detail: 'Previously "Dark", saved',
    }),
  ]

  it('serializes entries as a JSON document with a header', () => {
    const parsed = JSON.parse(serializeLogsJson(entries)) as {
      application: string
      count: number
      entries: LogEntry[]
    }
    expect(parsed.application).toBe('NETSIM 0.1.0')
    expect(parsed.count).toBe(1)
    expect(parsed.entries).toEqual(entries)
    expect(JSON.parse(serializeLogsJson([]))).toMatchObject({ count: 0, entries: [] })
  })

  it('serializes entries as CSV with a header row and CRLF line breaks', () => {
    const lines = serializeLogsCsv(entries).split('\r\n')
    expect(lines[0]).toBe('id,seq,timestamp,channel,level,source,message,detail')
    expect(lines[1]).toBe(
      'log-1,1,2026-12-18T09:00:00.000Z,activity,info,theme,Theme changed to Light.,"Previously ""Dark"", saved"',
    )
    expect(lines).toHaveLength(2)
  })

  it('quotes a message that contains a comma or a line break', () => {
    const lines = serializeLogsCsv([
      entry({ id: 'a', message: 'One, two', detail: 'line one\nline two' }),
    ]).split('\r\n')
    expect(lines[0]).toBe('id,seq,timestamp,channel,level,source,message,detail')
    expect(lines.slice(1).join('\r\n')).toBe(
      'a,1,2026-12-18T09:00:00.000Z,activity,info,test,"One, two","line one\nline two"',
    )
  })

  it('serializes an empty log as a header row only', () => {
    expect(serializeLogsCsv([])).toBe('id,seq,timestamp,channel,level,source,message,detail')
  })

  it('downloads the content as a file and releases the object URL', () => {
    const createObjectURL = vi.fn(() => 'blob:netsim-test')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: createObjectURL })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    downloadTextFile('netsim-logs.json', '{"count":0}', 'application/json')

    const [blob] = createObjectURL.mock.calls[0] as unknown as [Blob]
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe('application/json')
    const anchor = click.mock.instances[0] as unknown as HTMLAnchorElement
    expect(anchor.download).toBe('netsim-logs.json')
    expect(anchor.href).toBe('blob:netsim-test')
    expect(anchor.isConnected).toBe(false)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:netsim-test')
  })
})
