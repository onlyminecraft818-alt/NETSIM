import type { ResolvedTheme, ThemePreference } from './settingsStore'

const DARK_QUERY = '(prefers-color-scheme: dark)'

/** Maps a theme preference and the operating system preference to the theme that is applied. */
export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light'
  return preference
}

/** `true` when the operating system asks for a dark appearance. */
export function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia(DARK_QUERY).matches
  } catch {
    return false
  }
}

/**
 * Calls `callback` whenever the operating system appearance changes.
 * Returns a function that stops watching.
 */
export function watchSystemTheme(callback: (prefersDark: boolean) => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined
  const query = window.matchMedia(DARK_QUERY)
  const handler = (event: MediaQueryListEvent) => callback(event.matches)
  query.addEventListener('change', handler)
  return () => query.removeEventListener('change', handler)
}

/** Applies a resolved theme to the document root. The `dark` class drives every theme-dependent style. */
export function applyResolvedTheme(theme: ResolvedTheme): void {
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  // Lets native controls such as scrollbars and <select> pop-ups follow the theme.
  root.style.colorScheme = theme
}
