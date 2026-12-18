import type { SafeStorage } from '../../lib/storage'
import { STORAGE_KEYS } from '../../lib/storageKeys'
import { createStore, type Store } from '../../lib/store'

/** Theme selection: an explicit theme or `system` to follow the operating system. */
export type ThemePreference = 'dark' | 'light' | 'system'

/** The theme that is actually applied after resolving `system`. */
export type ResolvedTheme = 'dark' | 'light'

export interface AppSettings {
  theme: ThemePreference
  /** Disables transitions and canvas animations regardless of the system setting. */
  reduceMotion: boolean
  /** Shows the grid behind the topology canvas. */
  showGrid: boolean
  /** Shows the mini-map in the corner of the topology canvas. */
  showMiniMap: boolean
  /** Animates connections to indicate that the link is up. */
  animateConnections: boolean
  /** Maximum number of entries kept per log channel. */
  logRetention: number
}

export const LOG_RETENTION_OPTIONS = [100, 250, 500, 1000] as const

export const DEFAULT_SETTINGS: AppSettings = Object.freeze({
  theme: 'dark',
  reduceMotion: false,
  showGrid: true,
  showMiniMap: true,
  animateConnections: true,
  logRetention: 250,
})

export const THEME_PREFERENCES: readonly {
  value: ThemePreference
  label: string
  description: string
}[] = [
  { value: 'dark', label: 'Dark', description: 'Dark navy interface. The default look of NETSIM.' },
  { value: 'light', label: 'Light', description: 'Light panels for bright environments.' },
  { value: 'system', label: 'System', description: 'Follow the appearance of the operating system.' },
]

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'dark' || value === 'light' || value === 'system'
}

export function isLogRetention(value: unknown): value is number {
  return typeof value === 'number' && (LOG_RETENTION_OPTIONS as readonly number[]).includes(value)
}

export function themeLabel(preference: ThemePreference): string {
  return THEME_PREFERENCES.find((option) => option.value === preference)?.label ?? 'Dark'
}

/**
 * Builds valid settings from an unknown object. Fields with the wrong type
 * or unknown names fall back to their default, so corrupted storage data or a
 * partial patch can never produce an invalid settings object.
 */
export function sanitizeSettings(raw: unknown): AppSettings {
  const record = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  return {
    theme: isThemePreference(record.theme) ? record.theme : DEFAULT_SETTINGS.theme,
    reduceMotion: typeof record.reduceMotion === 'boolean' ? record.reduceMotion : DEFAULT_SETTINGS.reduceMotion,
    showGrid: typeof record.showGrid === 'boolean' ? record.showGrid : DEFAULT_SETTINGS.showGrid,
    showMiniMap: typeof record.showMiniMap === 'boolean' ? record.showMiniMap : DEFAULT_SETTINGS.showMiniMap,
    animateConnections:
      typeof record.animateConnections === 'boolean' ? record.animateConnections : DEFAULT_SETTINGS.animateConnections,
    logRetention: isLogRetention(record.logRetention) ? record.logRetention : DEFAULT_SETTINGS.logRetention,
  }
}

/** Shape written to localStorage. `version` allows future migrations. */
interface StoredSettings {
  version: 1
  value: AppSettings
}

function decodeSettings(raw: unknown): AppSettings | null {
  if (typeof raw !== 'object' || raw === null) return null
  const stored = raw as Partial<StoredSettings>
  if (stored.version !== 1) return null
  return sanitizeSettings(stored.value)
}

/**
 * Holds the application settings outside React and mirrors every change to
 * localStorage. Nothing here depends on the DOM, so it can be unit tested
 * directly and reused by the simulation engine of later phases.
 */
export class SettingsStore {
  private readonly store: Store<AppSettings>
  private readonly storage: SafeStorage
  private readonly key: string

  constructor(storage: SafeStorage, key: string = STORAGE_KEYS.settings) {
    this.storage = storage
    this.key = key
    this.store = createStore(storage.get(key, { ...DEFAULT_SETTINGS }, decodeSettings))
  }

  getState = (): AppSettings => this.store.getState()

  subscribe = (listener: () => void): (() => void) => this.store.subscribe(listener)

  /** Applies a partial update. Invalid fields are ignored. Returns the resulting settings. */
  update(patch: Partial<AppSettings>): AppSettings {
    const next = sanitizeSettings({ ...this.getState(), ...patch })
    const stored: StoredSettings = { version: 1, value: next }
    this.storage.set(this.key, stored)
    this.store.setState(next)
    return next
  }

  /** Restores the default settings. Returns the resulting settings. */
  reset(): AppSettings {
    return this.update({ ...DEFAULT_SETTINGS })
  }
}
