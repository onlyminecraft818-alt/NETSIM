import { describe, expect, it } from 'vitest'
import { createBlockedStorage, createMemoryStorage, createSafeStorage } from '../lib/storage'
import { STORAGE_KEYS } from '../lib/storageKeys'
import { createServices } from './services'
import { logActivity } from '../features/logs/logger'

describe('createServices', () => {
  it('records the application start in the system log', () => {
    const services = createServices(createSafeStorage(createMemoryStorage))
    const [entry] = services.logs.getState().entries
    expect(entry).toMatchObject({ channel: 'system', level: 'info', source: 'app', message: 'NETSIM 0.1.0 started.' })
    expect(entry?.detail).toContain('development build')
  })

  it('skips the start entry on request', () => {
    const services = createServices(createSafeStorage(createMemoryStorage), { recordStartup: false })
    expect(services.logs.getState().entries).toEqual([])
  })

  it('warns in the system log when local storage is unavailable', () => {
    const services = createServices(createSafeStorage(createBlockedStorage))
    expect(services.storage.isAvailable).toBe(false)
    expect(services.logs.getState().entries.map((entry) => [entry.level, entry.source])).toEqual([
      ['warning', 'storage'],
      ['info', 'app'],
    ])
    expect(services.logs.getState().entries[0]?.detail).toBeUndefined()
  })

  it('records theme changes in the activity log', () => {
    const services = createServices(createSafeStorage(createMemoryStorage), { recordStartup: false })
    services.settings.update({ theme: 'light' })
    services.settings.update({ showGrid: false })

    const entries = services.logs.getState().entries
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      channel: 'activity',
      level: 'info',
      source: 'theme',
      message: 'Theme changed to Light.',
      detail: 'Previously Dark.',
    })

    services.settings.update({ theme: 'dark' })
    expect(services.logs.getState().entries[1]).toMatchObject({ message: 'Theme changed to Dark.', detail: 'Previously Light.' })
  })

  it('applies the log retention of the settings to the log store', () => {
    const backing = createMemoryStorage()
    backing.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify({ version: 1, value: { theme: 'dark', reduceMotion: false, showGrid: true, showMiniMap: true, animateConnections: true, logRetention: 100 } }),
    )
    const services = createServices(createSafeStorage(() => backing), { recordStartup: false })
    expect(services.logs.getState().retention).toBe(100)

    logActivity(services.logs, 'test', 'entry')
    services.settings.update({ logRetention: 500 })
    expect(services.logs.getState()).toMatchObject({ retention: 500 })
    expect(services.logs.getState().entries).toHaveLength(1)
  })
})
