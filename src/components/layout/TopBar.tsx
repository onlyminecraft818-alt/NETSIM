import { Menu, Moon, Sun } from 'lucide-react'
import { resolveTheme, systemPrefersDark } from '../../features/settings/theme'
import { useStoreState } from '../../lib/useStore'
import { useServices } from '../../app/ServicesContext'
import type { RouteDefinition } from '../../app/router'
import { APP_VERSION } from '../../lib/env'
import { cx } from '../../lib/cx'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'

export interface TopBarProps {
  route: RouteDefinition
  onOpenMenu: () => void
}

/**
 * Bar above the page content: name of the current section, storage status and
 * the theme toggle. The system theme option is available on the Settings page.
 */
export function TopBar({ route, onOpenMenu }: TopBarProps) {
  const { storage, settings } = useServices()
  const state = useStoreState(settings)
  const resolved = resolveTheme(state.theme, systemPrefersDark())
  const nextTheme = resolved === 'dark' ? 'light' : 'dark'

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-surface px-4 sm:px-6 lg:px-8">
      <Button variant="ghost" size="sm" className="-ml-2 lg:hidden" aria-label="Open menu" onClick={onOpenMenu}>
        <Menu className="h-5 w-5" />
      </Button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] leading-5 font-semibold text-ink">{route.title}</p>
        <p className="hidden truncate text-xs leading-4 text-ink-subtle sm:block">{route.description}</p>
      </div>
      <span
        className={cx(
          'hidden items-center gap-2 rounded-full border border-line px-2.5 text-xs leading-6 text-ink-muted sm:inline-flex',
        )}
        title={
          storage.isAvailable
            ? 'Settings and logs are saved in this browser.'
            : 'Local storage is unavailable. Settings and logs are kept for this session only.'
        }
      >
        <span className={cx('h-2 w-2 rounded-full', storage.isAvailable ? 'bg-success' : 'bg-warning')} aria-hidden />
        {storage.isAvailable ? 'Saved in this browser' : 'Session only'}
      </span>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Switch to the ${nextTheme} theme`}
        title={`Switch to the ${nextTheme} theme`}
        onClick={() => settings.update({ theme: nextTheme })}
      >
        {resolved === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
      </Button>
      <Badge className="hidden sm:inline-flex">v{APP_VERSION}</Badge>
    </header>
  )
}
