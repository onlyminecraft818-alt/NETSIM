import { buildMode, APP_NAME, APP_VERSION } from '../lib/env'
import { createSafeStorage, type SafeStorage } from '../lib/storage'
import { STORAGE_KEYS } from '../lib/storageKeys'
import { LogStore } from '../features/logs/logStore'
import { TopologyStore } from '../features/topology/topologyStore'
import { PacketSimulatorStore } from '../features/packets/simulationStore'
import { SettingsStore, themeLabel } from '../features/settings/settingsStore'

/**
 * The long-lived objects of the application: persistence, settings, logs,
 * workspace topology and the packet simulator. They are created once and
 * shared with components through a React context, which keeps every piece
 * independent from React and easy to replace in tests.
 */
export interface AppServices {
  readonly storage: SafeStorage
  readonly settings: SettingsStore
  readonly logs: LogStore
  readonly topology: TopologyStore
  readonly simulator: PacketSimulatorStore
}

export interface CreateServicesOptions {
  /** Adds a "started" entry to the system log. Tests disable this. */
  recordStartup?: boolean
}

export function createServices(storage: SafeStorage, options: CreateServicesOptions = {}): AppServices {
  const settings = new SettingsStore(storage)
  const logs = new LogStore(storage, STORAGE_KEYS.logs, settings.getState().logRetention)

  let previousTheme = settings.getState().theme
  settings.subscribe(() => {
    const next = settings.getState()
    logs.setRetention(next.logRetention)
    if (next.theme !== previousTheme) {
      logs.append({
        channel: 'activity',
        level: 'info',
        source: 'theme',
        message: `Theme changed to ${themeLabel(next.theme)}.`,
        detail: `Previously ${themeLabel(previousTheme)}.`,
      })
      previousTheme = next.theme
    }
  })

  if (!storage.isAvailable) {
    logs.append({
      channel: 'system',
      level: 'warning',
      source: 'storage',
      message: 'Local storage is unavailable. Changes are kept for this session only.',
    })
  }

  if (options.recordStartup !== false) {
    logs.append({
      channel: 'system',
      level: 'info',
      source: 'app',
      message: `${APP_NAME} ${APP_VERSION} started.`,
      detail: `${buildMode()} build, local storage ${storage.isAvailable ? 'available' : 'unavailable'}.`,
    })
  }

  const topology = new TopologyStore(storage, logs)
  const simulator = new PacketSimulatorStore(logs)

  return { storage, settings, logs, topology, simulator }
}

let defaultServices: AppServices | undefined

/** Services backed by the browser's localStorage, created on first use. */
export function getDefaultServices(): AppServices {
  defaultServices ??= createServices(createSafeStorage())
  return defaultServices
}
