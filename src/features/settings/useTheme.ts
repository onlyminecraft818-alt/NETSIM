import { useEffect } from 'react'
import { useServices } from '../../app/ServicesContext'
import { useStoreState } from '../../lib/useStore'
import { applyResolvedTheme, resolveTheme, systemPrefersDark, watchSystemTheme } from './theme'

/**
 * Applies the theme and the reduced-motion preference to the document root
 * whenever the settings change. Follows the operating system appearance while
 * the theme is set to `system`.
 */
export function useTheme(): void {
  const { settings } = useServices()
  const state = useStoreState(settings)

  useEffect(() => {
    applyResolvedTheme(resolveTheme(state.theme, systemPrefersDark()))
    if (state.theme !== 'system') return
    return watchSystemTheme((prefersDark) => applyResolvedTheme(resolveTheme('system', prefersDark)))
  }, [state.theme])

  useEffect(() => {
    document.documentElement.dataset.reduceMotion = state.reduceMotion ? 'true' : 'false'
  }, [state.reduceMotion])
}
