import { describe, expect, it, vi } from 'vitest'
import { createMemoryStorage, createSafeStorage, type SafeStorage } from '../../lib/storage'
import { STORAGE_KEYS } from '../../lib/storageKeys'
import {
  DEFAULT_SETTINGS,
  LOG_RETENTION_OPTIONS,
  SettingsStore,
  sanitizeSettings,
  themeLabel,
  type AppSettings,
} from './settingsStore'
import { applyResolvedTheme, resolveTheme, systemPrefersDark, watchSystemTheme } from './theme'

function createStoreOn(raw?: string): { store: SettingsStore; storage: SafeStorage } {
  const backing = createMemoryStorage()
  if (raw !== undefined) backing.setItem(STORAGE_KEYS.settings, raw)
  const storage = createSafeStorage(() => backing)
  return { store: new SettingsStore(storage), storage }
}

function readStored(storage: SafeStorage): unknown {
  return storage.get<unknown>(STORAGE_KEYS.settings, undefined, (raw) => raw)
}

describe('sanitizeSettings', () => {
  it('returns the defaults for anything that is not a settings object', () => {
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings('dark')).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps valid fields and repairs invalid ones field by field', () => {
    expect(sanitizeSettings({ theme: 'light', reduceMotion: 'yes', showGrid: false, logRetention: 1234 })).toEqual({
      ...DEFAULT_SETTINGS,
      theme: 'light',
      showGrid: false,
    })
  })

  it('ignores unknown fields', () => {
    expect(sanitizeSettings({ theme: 'system', accent: 'neon' })).toEqual({ ...DEFAULT_SETTINGS, theme: 'system' })
  })
})

describe('SettingsStore', () => {
  it('starts with the default settings', () => {
    const { store } = createStoreOn()
    expect(store.getState()).toEqual(DEFAULT_SETTINGS)
  })

  it('persists every update under the settings key', () => {
    const { store, storage } = createStoreOn()
    store.update({ theme: 'light', showGrid: false })

    expect(readStored(storage)).toEqual({ version: 1, value: { ...DEFAULT_SETTINGS, theme: 'light', showGrid: false } })
    expect(storage.isAvailable).toBe(true)
  })

  it('loads settings that were saved earlier', () => {
    const saved = JSON.stringify({ version: 1, value: { ...DEFAULT_SETTINGS, theme: 'system', logRetention: 500 } })
    const { store } = createStoreOn(saved)
    expect(store.getState()).toMatchObject({ theme: 'system', logRetention: 500 })
  })

  it('falls back to the defaults for corrupted or outdated stored data', () => {
    for (const raw of ['{broken', JSON.stringify({ version: 2, value: { theme: 'light' } }), JSON.stringify(['light'])]) {
      expect(createStoreOn(raw).store.getState()).toEqual(DEFAULT_SETTINGS)
    }
    // A valid envelope with invalid fields repairs only those fields.
    expect(createStoreOn(JSON.stringify({ version: 1, value: { theme: 'neon', showGrid: false } })).store.getState()).toEqual(
      { ...DEFAULT_SETTINGS, showGrid: false },
    )
  })

  it('ignores fields of an invalid patch and keeps the valid ones', () => {
    const { store } = createStoreOn()
    const invalidPatch = { theme: 'neon', reduceMotion: true } as unknown as Partial<AppSettings>
    expect(store.update(invalidPatch)).toEqual({ ...DEFAULT_SETTINGS, reduceMotion: true })
  })

  it('notifies subscribers of changes', () => {
    const { store } = createStoreOn()
    const listener = vi.fn()
    store.subscribe(listener)
    store.update({ reduceMotion: true })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('restores the defaults on reset', () => {
    const { store, storage } = createStoreOn()
    store.update({ theme: 'light', reduceMotion: true, showMiniMap: false, animateConnections: false })
    expect(store.reset()).toEqual(DEFAULT_SETTINGS)
    expect(readStored(storage)).toEqual({ version: 1, value: DEFAULT_SETTINGS })
  })

  it('only offers retention values from the fixed list', () => {
    expect(LOG_RETENTION_OPTIONS).toEqual([100, 250, 500, 1000])
    expect(LOG_RETENTION_OPTIONS).toContain(DEFAULT_SETTINGS.logRetention)
  })

  it('names every theme preference', () => {
    expect(themeLabel('dark')).toBe('Dark')
    expect(themeLabel('light')).toBe('Light')
    expect(themeLabel('system')).toBe('System')
  })
})

describe('theme resolution', () => {
  it('applies an explicit theme regardless of the system', () => {
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('light', true)).toBe('light')
  })

  it('follows the system appearance for the system preference', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('reads the system preference from matchMedia', () => {
    let matches = false
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({ matches: matches && query === '(prefers-color-scheme: dark)' }),
    })
    expect(systemPrefersDark()).toBe(false)
    matches = true
    expect(systemPrefersDark()).toBe(true)
  })

  it('tolerates a missing or throwing matchMedia', () => {
    const original = window.matchMedia
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: undefined })
    expect(systemPrefersDark()).toBe(false)
    expect(() => watchSystemTheme(() => undefined)).not.toThrow()
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: () => {
        throw new Error('not allowed')
      },
    })
    expect(systemPrefersDark()).toBe(false)
    window.matchMedia = original
  })

  it('applies the theme to the document root', () => {
    applyResolvedTheme('light')
    expect(document.documentElement).not.toHaveClass('dark')
    expect(document.documentElement.style.colorScheme).toBe('light')
    applyResolvedTheme('dark')
    expect(document.documentElement).toHaveClass('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
  })

  it('calls back when the operating system appearance changes', () => {
    const listeners = new Set<(event: { matches: boolean }) => void>()
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: () => ({
        matches: false,
        addEventListener: (_: string, listener: (event: { matches: boolean }) => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: (event: { matches: boolean }) => void) => listeners.delete(listener),
      }),
    })
    const callback = vi.fn()
    const stop = watchSystemTheme(callback)
    expect(listeners.size).toBe(1)
    listeners.forEach((listener) => listener({ matches: true }))
    expect(callback).toHaveBeenCalledWith(true)
    stop()
    expect(listeners.size).toBe(0)
  })
})
