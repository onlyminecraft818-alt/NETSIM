import { useMemo, useState } from 'react'
import { Download, Search, ScrollText, Trash2 } from 'lucide-react'
import { useServices } from '../app/ServicesContext'
import { Badge, type BadgeTone } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { EmptyState } from '../components/ui/EmptyState'
import { Notice } from '../components/ui/Notice'
import { PageHeader } from '../components/ui/PageHeader'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Select, type SelectOption } from '../components/ui/Select'
import { TextInput } from '../components/ui/TextInput'
import type { LogChannel, LogLevel } from '../engine/types'
import { downloadTextFile, serializeLogsCsv, serializeLogsJson } from '../features/logs/logExport'
import { logActivity, logSystem } from '../features/logs/logger'
import { countByChannel, filterEntries } from '../features/logs/logStore'
import { formatDateTime } from '../lib/format'
import { useStoreState } from '../lib/useStore'

type ChannelFilter = 'all' | LogChannel
type LevelFilter = 'all' | LogLevel
type ClearTarget = LogChannel | 'all'

const LEVEL_FILTERS: readonly SelectOption<LevelFilter>[] = [
  { value: 'all', label: 'All levels' },
  { value: 'info', label: 'Info' },
  { value: 'success', label: 'Success' },
  { value: 'warning', label: 'Warning' },
  { value: 'error', label: 'Error' },
]

const LEVEL_BADGES: Record<LogLevel, BadgeTone> = {
  info: 'neutral',
  success: 'success',
  warning: 'warning',
  error: 'danger',
}

function clearTargetLabel(target: ClearTarget): string {
  if (target === 'all') return 'the activity and the system log'
  return target === 'activity' ? 'the activity log' : 'the system log'
}

export function MonitoringPage() {
  const { logs } = useServices()
  const state = useStoreState(logs)
  const [channel, setChannel] = useState<ChannelFilter>('all')
  const [level, setLevel] = useState<LevelFilter>('all')
  const [query, setQuery] = useState('')
  const [pendingClear, setPendingClear] = useState<ClearTarget | null>(null)

  const counts = countByChannel(state.entries)
  const filtered = useMemo(
    () =>
      filterEntries(state.entries, {
        channel: channel === 'all' ? undefined : channel,
        level: level === 'all' ? undefined : level,
        text: query,
      }),
    [state.entries, channel, level, query],
  )
  // Newest entry first for display.
  const entries = useMemo(() => filtered.slice().reverse(), [filtered])

  function confirmClear(): void {
    if (!pendingClear) return
    const target = pendingClear
    const removed = logs.clear(target === 'all' ? undefined : target)
    logSystem(logs, 'info', 'logs', `Cleared ${clearTargetLabel(target)}.`, `${removed} entries removed.`)
    setPendingClear(null)
  }

  function exportLogs(format: 'json' | 'csv'): void {
    const content = format === 'json' ? serializeLogsJson(entries) : serializeLogsCsv(entries)
    const mediaType = format === 'json' ? 'application/json' : 'text/csv;charset=utf-8'
    downloadTextFile(`netsim-logs-${new Date().toISOString().slice(0, 10)}.${format}`, content, mediaType)
    logActivity(
      logs,
      'logs',
      `Exported ${entries.length} log entries as ${format.toUpperCase()}.`,
      `Filter: ${channel === 'all' ? 'all channels' : `${channel} channel`}, ${
        level === 'all' ? 'all levels' : `${level} level`
      }.`,
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Network Monitoring"
        badge={<Badge>Application logs</Badge>}
        description="Search, filter and export the activity and system logs. Firewall decisions are recorded here since Phase 5 under the source `firewall`; packet statistics and traffic history arrive in Phase 7."
      />

      <Notice tone="info" title="Packet monitoring arrives in Phase 7" className="lg:max-w-4xl">
        These logs record the application and the workspaces, and since Phase 5 also every firewall verdict:
        run the Packet Simulator against a firewall and its allowed and blocked decisions appear under the
        source `firewall`. Packet statistics and traffic history arrive in Phase 7.
      </Notice>

      <Card
        title="Logs"
        description={`${state.entries.length} ${state.entries.length === 1 ? 'entry' : 'entries'} in total. The list shows the newest entry first.`}
        bodyClassName="p-0"
        actions={
          <>
            <Button
              size="sm"
              onClick={() => exportLogs('json')}
              disabled={entries.length === 0}
              title={entries.length === 0 ? 'Nothing to export' : 'Export the filtered entries as a JSON file'}
            >
              <Download className="h-4 w-4" aria-hidden />
              Export JSON
            </Button>
            <Button
              size="sm"
              onClick={() => exportLogs('csv')}
              disabled={entries.length === 0}
              title={entries.length === 0 ? 'Nothing to export' : 'Export the filtered entries as a CSV file'}
            >
              <Download className="h-4 w-4" aria-hidden />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => setPendingClear('all')}
              disabled={state.entries.length === 0}
            >
              <Trash2 className="h-4 w-4" aria-hidden />
              Clear logs
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-end">
          <SegmentedControl
            label="Log channel"
            value={channel}
            onChange={setChannel}
            options={[
              { value: 'all', label: `All (${state.entries.length})` },
              { value: 'activity', label: `Activity (${counts.activity})` },
              { value: 'system', label: `System (${counts.system})` },
            ]}
          />
          <Select
            label="Log level"
            hideLabel
            value={level}
            onChange={setLevel}
            options={LEVEL_FILTERS}
            className="lg:w-40"
          />
          <TextInput
            label="Search logs"
            hideLabel
            icon={Search}
            placeholder="Search message or detail"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="lg:ml-auto lg:w-80"
          />
        </div>
        {entries.length === 0 ? (
          <EmptyState
            icon={ScrollText}
            title={state.entries.length === 0 ? 'No log entries' : 'No log entries match the filters'}
            description={
              state.entries.length === 0
                ? 'Actions such as changing the theme or exporting logs are recorded here.'
                : 'Choose another channel or level, or clear the search to see the other entries.'
            }
            action={
              state.entries.length > 0 ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setChannel('all')
                    setLevel('all')
                    setQuery('')
                  }}
                >
                  Reset filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs leading-5 tracking-wide text-ink-subtle uppercase">
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Time
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Channel
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Level
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Source
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Message
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} className="border-b border-line align-top last:border-b-0">
                    <td className="px-4 py-3 text-xs leading-5 whitespace-nowrap tabular-nums text-ink-muted">
                      <time dateTime={new Date(entry.timestamp).toISOString()}>{formatDateTime(entry.timestamp)}</time>
                    </td>
                    <td className="px-4 py-3">
                      <Badge>{entry.channel === 'activity' ? 'Activity' : 'System'}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={LEVEL_BADGES[entry.level]}>{entry.level}</Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs leading-5 text-ink-muted">{entry.source}</td>
                    <td className="min-w-[280px] px-4 py-3 text-ink">
                      <span className="block leading-5">{entry.message}</span>
                      {entry.detail && <span className="mt-0.5 block text-xs leading-5 text-ink-muted">{entry.detail}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={pendingClear !== null}
        title="Clear logs?"
        confirmLabel="Clear logs"
        onConfirm={confirmClear}
        onCancel={() => setPendingClear(null)}
      >
        This removes every entry from{' '}
        {pendingClear ? clearTargetLabel(pendingClear) : 'the activity and the system log'} stored in this
        browser. A system entry recording the clearing is added afterwards. This cannot be undone.
      </ConfirmDialog>
    </div>
  )
}
