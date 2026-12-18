import { describe, expect, it } from 'vitest'
import indexHtml from '../../index.html?raw'
import { SettingsStore } from '../features/settings/settingsStore'
import { createSafeStorage } from '../lib/storage'
import { STORAGE_KEYS } from '../lib/storageKeys'

/**
 * The theme bootstrap of `index.html` runs before React loads and repeats the
 * storage key and the stored shape of the settings store. These tests execute
 * the script itself, so a change on one side that the other side does not
 * follow fails here.
 */

/** The inline script of `index.html` that applies the saved theme. */
const bootstrap = /<script>\s*([\s\S]*?)<\/script>/.exec(indexHtml)?.[1] ?? ''

/** Runs the bootstrap the way the browser runs it: against the local storage and the document root as they are now. */
function runBootstrap(): unknown {
  return new Function(bootstrap)()
}

/** Replaces the stand-in of `matchMedia` with one that answers the dark query as asked. */
function stubSystemDark(matches: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({ matches: matches && query === '(prefers-color-scheme: dark)' }),
  })
}

/** A settings store that writes to the local storage of this environment, as the application does. */
function createStoredSettings(): SettingsStore {
  return new SettingsStore(createSafeStorage(() => window.localStorage))
}

describe('theme bootstrap in index.html', () => {
  it('is an inline script that runs before the application script', () => {
    expect(bootstrap).not.toBe('')
    expect(indexHtml.indexOf('<script>')).toBeGreaterThan(-1)
    expect(indexHtml.indexOf('<script>')).toBeLessThan(indexHtml.indexOf('<script type="module"'))
    expect(indexHtml).toMatch(/<html lang="en" class="dark">/)
  })

  it('reads the settings key that the settings store writes', () => {
    const key = /localStorage\.getItem\('([^']+)'\)/.exec(bootstrap)?.[1]
    expect(key).toBe(STORAGE_KEYS.settings)
  })

  it('starts in the dark theme when nothing is stored', () => {
    stubSystemDark(false)
    runBootstrap()
    expect(document.documentElement).toHaveClass('dark')
  })

  it('applies the theme that the settings store has stored', () => {
    const settings = createStoredSettings()
    settings.update({ theme: 'light' })
    runBootstrap()
    expect(document.documentElement).not.toHaveClass('dark')
    settings.update({ theme: 'dark' })
    runBootstrap()
    expect(document.documentElement).toHaveClass('dark')
  })

  it('follows the operating system for the system theme', () => {
    createStoredSettings().update({ theme: 'system' })
    stubSystemDark(true)
    runBootstrap()
    expect(document.documentElement).toHaveClass('dark')
    stubSystemDark(false)
    runBootstrap()
    expect(document.documentElement).not.toHaveClass('dark')
  })

  it('ignores a stored value of another version', () => {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify({ version: 2, value: { theme: 'light' } }))
    runBootstrap()
    expect(document.documentElement).toHaveClass('dark')
  })

  it('falls back to the dark theme when the stored theme cannot be read', () => {
    localStorage.setItem(STORAGE_KEYS.settings, '{broken')
    expect(() => runBootstrap()).not.toThrow()
    expect(document.documentElement).toHaveClass('dark')
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify({ version: 1, value: { theme: 'blue' } }))
    runBootstrap()
    expect(document.documentElement).toHaveClass('dark')
  })

  it('loads the application entry point', () => {
    expect(indexHtml).toContain('src="/src/main.tsx"')
    expect(indexHtml).toContain('<div id="root"></div>')
  })
})
