import { useServices } from '../../app/ServicesContext'
import { systemPrefersDark } from '../../features/settings/theme'
import { themeLabel } from '../../features/settings/settingsStore'
import { APP_NAME, APP_VERSION, CURRENT_PHASE, buildMode } from '../../lib/env'
import { useStoreState } from '../../lib/useStore'

const TOTAL_PHASES = 8

/** Facts about the running application: version, build, theme, storage and engine availability. */
export function ApplicationStatus() {
  const { storage, settings } = useServices()
  const state = useStoreState(settings)

  const theme =
    state.theme === 'system'
      ? `System (currently ${systemPrefersDark() ? 'dark' : 'light'})`
      : themeLabel(state.theme)

  const facts: readonly (readonly [string, string])[] = [
    ['Version', `${APP_NAME} ${APP_VERSION}`],
    ['Build', buildMode()],
    ['Theme', theme],
    ['Local storage', storage.isAvailable ? 'Available' : 'Unavailable'],
    ['Simulation engine', 'Available — Packet Simulator'],
    ['Development phase', `Phase ${CURRENT_PHASE} of ${TOTAL_PHASES}`],
  ]

  const storageNote = storage.isAvailable
    ? 'Settings and logs are kept in this browser.'
    : 'Settings and logs last for this session only.'

  return (
    <div className="@container">
      {/* Two columns in the narrow card beside the dashboard canvas, three in a wider card. */}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 @md:grid-cols-3">
        {facts.map(([term, definition]) => (
          <div key={term} className="min-w-0">
            <dt className="text-xs leading-5 font-medium tracking-wide text-ink-subtle uppercase">{term}</dt>
            <dd className="mt-0.5 text-sm leading-5 font-medium break-words text-ink">{definition}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 border-t border-line pt-4 text-xs leading-5 text-ink-muted">
        {storageNote} This build contains Phase {CURRENT_PHASE} of {TOTAL_PHASES}; packet simulation and firewall
        rules are live, VLANs arrive in Phase 6.
      </p>
    </div>
  )
}
