import { describe, expect, it, vi } from 'vitest'
import { formatFraction, formatNumber } from './format'
import { createId } from './id'
import { createBlockedStorage, createMemoryStorage, createSafeStorage } from './storage'
import { STORAGE_KEYS } from './storageKeys'
import { createStore } from './store'

const decodeString = (raw: unknown): string | null => (typeof raw === 'string' ? raw : null)
const decodeTheme = (raw: unknown): { theme: string } | null =>
  typeof raw === 'object' && raw !== null && typeof (raw as { theme?: unknown }).theme === 'string'
    ? { theme: (raw as { theme: string }).theme }
    : null

describe('createSafeStorage', () => {
  it('reports a working backing store as available', () => {
    const storage = createSafeStorage(createMemoryStorage)
    expect(storage.isAvailable).toBe(true)
  })

  it('round-trips a JSON value', () => {
    const backing = createMemoryStorage()
    const storage = createSafeStorage(() => backing)
    expect(storage.set(STORAGE_KEYS.settings, { theme: 'light' })).toBe(true)
    expect(backing.getItem(STORAGE_KEYS.settings)).toBe(JSON.stringify({ theme: 'light' }))
    expect(storage.get(STORAGE_KEYS.settings, { theme: 'dark' }, decodeTheme)).toEqual({ theme: 'light' })
  })

  it('returns the fallback for a missing key, malformed JSON and a rejected shape', () => {
    const backing = createMemoryStorage()
    backing.setItem('broken', '{not json')
    backing.setItem('wrong-shape', '42')
    const storage = createSafeStorage(() => backing)

    expect(storage.get('missing', 'fallback', decodeString)).toBe('fallback')
    expect(storage.get('broken', 'fallback', decodeString)).toBe('fallback')
    expect(storage.get('wrong-shape', { theme: 'default' }, decodeTheme)).toEqual({ theme: 'default' })
  })

  it('hands the parsed value to the decoder', () => {
    const backing = createMemoryStorage()
    backing.setItem('value', JSON.stringify({ a: 1 }))
    const storage = createSafeStorage(() => backing)
    expect(storage.get('value', 0, (raw) => (raw !== null && (raw as { a?: unknown }).a === 1 ? 1 : null))).toBe(1)
    expect(storage.get('value', 0, () => null)).toBe(0)
  })

  it('falls back to memory when the backing store throws', () => {
    const storage = createSafeStorage(createBlockedStorage)
    expect(storage.isAvailable).toBe(false)

    expect(storage.set('key', { value: 1 })).toBe(false)
    expect(storage.get<{ value: number }>('key', { value: 0 }, (raw) => (raw !== null ? { value: 1 } : null))).toEqual({
      value: 1,
    })
    storage.remove('key')
    expect(storage.get('key', 'gone', decodeString)).toBe('gone')
  })

  it('treats a missing backing store as unavailable', () => {
    const storage = createSafeStorage(() => null)
    expect(storage.isAvailable).toBe(false)
    expect(storage.set('key', 1)).toBe(false)
    expect(storage.get('key', 'default', decodeString)).toBe('default')
  })

  it('refuses values that cannot be serialized', () => {
    const storage = createSafeStorage(createMemoryStorage)
    const circular: Record<string, unknown> = {}
    circular.self = circular
    expect(storage.set('key', circular)).toBe(false)
  })
})

describe('createStore', () => {
  it('returns the initial state', () => {
    const store = createStore({ count: 1 })
    expect(store.getState()).toEqual({ count: 1 })
  })

  it('notifies subscribers when the state object changes', () => {
    const store = createStore({ count: 1 })
    const listener = vi.fn()
    store.subscribe(listener)

    const next = { count: 2 }
    store.setState(next)
    expect(store.getState()).toBe(next)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('ignores a state object that did not change', () => {
    const store = createStore({ count: 1 })
    const listener = vi.fn()
    store.subscribe(listener)
    const state = store.getState()
    store.setState(state)
    expect(listener).not.toHaveBeenCalled()
  })

  it('stops notifying after unsubscribe', () => {
    const store = createStore({ count: 1 })
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)
    unsubscribe()
    store.setState({ count: 2 })
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('format helpers', () => {
  it('formats integers with thousands separators', () => {
    expect(formatNumber(0)).toBe('0')
    expect(formatNumber(1284)).toBe('1,284')
    expect(formatNumber(1000000)).toBe('1,000,000')
  })

  it('formats fractions as percentages', () => {
    expect(formatFraction(17 / 1284)).toBe('1.3%')
    expect(formatFraction(17 / 1284, 2)).toBe('1.32%')
    expect(formatFraction(0)).toBe('0.0%')
    expect(formatFraction(Number.NaN)).toBe('0.0%')
  })
})

describe('createId', () => {
  it('prefixes the identifier', () => {
    expect(createId('dev', () => 'abc')).toMatch(/^dev-abc[0-9a-z]{3}$/)
  })

  it('returns unique identifiers even when the random part repeats', () => {
    const ids = new Set(Array.from({ length: 50 }, () => createId('log', () => 'same')))
    expect(ids.size).toBe(50)
  })
})
