import { useState, type ReactNode } from 'react'
import { Download, RotateCcw, Trash2 } from 'lucide-react'
import { useServices } from '../app/ServicesContext'
import { ApplicationStatus } from '../components/app/ApplicationStatus'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { PageHeader } from '../components/ui/PageHeader'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Select, type SelectOption } from '../components/ui/Select'
import { Toggle } from '../components/ui/Toggle'
import type { LogChannel } from '../engine/types'
import { downloadTextFile, serializeLogsJson } from '../features/logs/logExport'
import { logActivity, logSystem } from '../features/logs/logger'
import { countByChannel } from '../features/logs/logStore'
import {
  LOG_RETENTION_OPTIONS,
  THEME_PREFERENCES,
  themeLabel,
  type AppSettings,
  type ThemePreference,
} from '../features/settings/settingsStore'
import { formatNumber } from '../lib/format'
import { useStoreState } from '../lib/useStore'

type PendingAction = 'reset' | LogChannel

const RETENTION_OPTIONS: readonly SelectOption<string>[] = LOG_RETENTION_OPTIONS.map((count) => ({
  value: String(count),
  label: `${formatNumber(count)} entries`,
}))

function channelLabel(channel: LogChannel): string {
  return channel === 'activity' ? 'the activity log' : 'the system log'
}

interface SettingRowProps {
  label: string
  description: ReactNode
  control: ReactNode
}

/** Label and explanation on the left, control on the right. Stacks on narrow screens. */
function SettingRow({ label, description, control }: SettingRowProps) {
  return (
    <div className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 sm:max-w-[60%]">
        <p className="text-sm leading-5 font-medium text-ink">{label}</p>
        <p className="mt-0.5 text-[13px] leading-5 text-ink-muted">{description}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
}

export function SettingsPage() {
  const { settings, logs } = useServices()
  const state = useStoreState(settings)
  const logState = useStoreState(logs)
  const counts = countByChannel(logState.entries)
  const [pending, setPending] = useState<PendingAction | null>(null)

  function update(patch: Partial<AppSettings>): void {
    settings.update(patch)
  }

  function setTheme(theme: ThemePreference): void {
    update({ theme })
  }

  function confirmPending(): void {
    if (pending === 'reset') {
      settings.reset()
      logSystem(logs, 'info', 'settings', 'Settings were reset to the defaults.', 'All appearance, workspace and log settings were restored.')
    } else if (pending) {
      const removed = logs.clear(pending)
      logSystem(logs, 'info', 'logs', `Cleared ${channelLabel(pending)}.`, `${removed} entries removed.`)
    }
    setPending(null)
  }

  function exportAllLogs(): void {
    downloadTextFile(
      `netsim-logs-${new Date().toISOString().slice(0, 10)}.json`,
      serializeLogsJson(logState.entries),
      'application/json',
    )
    logActivity(logs, 'logs', `Exported all ${logState.entries.length} log entries as JSON.`)
  }

  const themeDescription = THEME_PREFERENCES.find((option) => option.value === state.theme)?.description

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Preferences are stored in this browser only. NETSIM has no backend, so nothing leaves your computer."
      />

      {/* Two columns of similar height on wide screens. In one column the order
          stays appearance, workspace preview, logs, application. */}
      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <Card title="Appearance" description="Theme and motion of the interface.">
            <div className="divide-y divide-line">
              <SettingRow
                label="Theme"
                description={
                  <>
                    {themeDescription} Active theme: <span className="font-medium text-ink">{themeLabel(state.theme)}</span>.
                  </>
                }
                control={
                  <SegmentedControl
                    label="Theme"
                    value={state.theme}
                    onChange={setTheme}
                    options={THEME_PREFERENCES.map((option) => ({ value: option.value, label: option.label }))}
                  />
                }
              />
              <SettingRow
                label="Reduce motion"
                description="Disables interface transitions and the animated connections, regardless of the system setting."
                control={<Toggle label="Reduce motion" hideLabel checked={state.reduceMotion} onChange={(reduceMotion) => update({ reduceMotion })} className="py-0" />}
              />
            </div>
          </Card>

          <Card title="Workspace preview" description="Options of the topology canvas in the Dashboard and the Network Workspace.">
            <div className="divide-y divide-line">
              <SettingRow
                label="Show grid"
                description="Draws a grid of lines behind the devices."
                control={<Toggle label="Show grid" hideLabel checked={state.showGrid} onChange={(showGrid) => update({ showGrid })} className="py-0" />}
              />
              <SettingRow
                label="Show mini-map"
                description="Shows a small overview of the topology in the corner of canvases that are large enough for it, such as the Network Workspace on a desktop. Smaller canvases, for example on a phone, show the diagram only."
                control={<Toggle label="Show mini-map" hideLabel checked={state.showMiniMap} onChange={(showMiniMap) => update({ showMiniMap })} className="py-0" />}
              />
              <SettingRow
                label="Animate connections"
                description="Marks active links with a subtle animation. Reduce motion switches it off."
                control={<Toggle label="Animate connections" hideLabel checked={state.animateConnections} onChange={(animateConnections) => update({ animateConnections })} className="py-0" />}
              />
            </div>
          </Card>

        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <Card title="Logs" description="How many entries the activity and the system log keep, and how to remove or export them.">
            <div className="divide-y divide-line">
              <SettingRow
                label="Entries kept per log"
                description="When a log exceeds this number, its oldest entries are removed."
                control={
                  <Select
                    label="Entries kept per log"
                    hideLabel
                    value={String(state.logRetention)}
                    onChange={(value) => update({ logRetention: Number(value) })}
                    options={RETENTION_OPTIONS}
                    className="w-44"
                  />
                }
              />
              <SettingRow
                label="Stored entries"
                description={`${formatNumber(counts.activity)} in the activity log and ${formatNumber(counts.system)} in the system log.`}
                control={
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={exportAllLogs} disabled={logState.entries.length === 0}>
                      <Download className="h-4 w-4" aria-hidden />
                      Export all logs
                    </Button>
                  </div>
                }
              />
            </div>
            <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
              <Button size="sm" variant="danger" onClick={() => setPending('activity')} disabled={counts.activity === 0}>
                <Trash2 className="h-4 w-4" aria-hidden />
                Clear activity log
              </Button>
              <Button size="sm" variant="danger" onClick={() => setPending('system')} disabled={counts.system === 0}>
                <Trash2 className="h-4 w-4" aria-hidden />
                Clear system log
              </Button>
            </div>
          </Card>

          <Card
            title="Application"
            description="Facts about this NETSIM installation."
            actions={
              <Button size="sm" onClick={() => setPending('reset')}>
                <RotateCcw className="h-4 w-4" aria-hidden />
                Reset settings
              </Button>
            }
          >
            <ApplicationStatus />
            <p className="mt-5 border-t border-line pt-4 text-[13px] leading-5 text-ink-muted">
              Resetting restores the default theme, motion and workspace options and the log retention. The logs
              themselves are kept.
            </p>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={pending !== null}
        title={pending === 'reset' ? 'Reset all settings?' : `Clear ${pending ? channelLabel(pending) : 'the log'}?`}
        confirmLabel={pending === 'reset' ? 'Reset settings' : 'Clear log'}
        onConfirm={confirmPending}
        onCancel={() => setPending(null)}
      >
        {pending === 'reset'
          ? 'Appearance, workspace preview and log settings return to their defaults. The log entries are not removed.'
          : `Every entry in ${pending ? channelLabel(pending) : 'the log'} stored in this browser is removed. A system entry recording the clearing is added afterwards. This cannot be undone.`}
      </ConfirmDialog>
    </div>
  )
}
