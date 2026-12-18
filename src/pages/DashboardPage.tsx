import { useMemo, useState } from 'react'
import { ArrowRight, Cable, CircleAlert, CircleCheck, Info, MonitorSmartphone, TriangleAlert } from 'lucide-react'
import { useServices } from '../app/ServicesContext'
import { buildHash } from '../app/router'
import { ApplicationStatus } from '../components/app/ApplicationStatus'
import { LogList } from '../components/logs/LogList'
import { TopologyCanvas } from '../components/topology/TopologyCanvas'
import { buttonClasses } from '../components/ui/buttonStyles'
import { Card } from '../components/ui/Card'
import { PageHeader } from '../components/ui/PageHeader'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { StatCard } from '../components/ui/StatCard'
import { Badge } from '../components/ui/Badge'
import type { LogLevel } from '../engine/types'
import { countDevicesByStatus } from '../engine/topology/selectors'
import { createSampleTopology } from '../engine/topology/sampleTopology'
import { SAMPLE_EVENTS } from '../features/logs/sampleEvents'
import { SAMPLE_TRAFFIC, dropRate } from '../features/stats/sampleStats'
import { useCanvasOptions } from '../features/topology/useCanvasOptions'
import { cx } from '../lib/cx'
import { formatFraction, formatNumber } from '../lib/format'
import { useStoreState } from '../lib/useStore'

/** Number of events shown in the live feed of the dashboard. Network Monitoring lists every entry. */
const RECENT_ACTIVITY_LIMIT = 5

type ActivityTab = 'live' | 'sample'

export function DashboardPage() {
  // Rebuilt once per mount so that no page shares mutable topology objects with another.
  const topology = useMemo(() => createSampleTopology(), [])
  const canvasOptions = useCanvasOptions()
  const online = countDevicesByStatus(topology, 'online')
  const linksUp = topology.connections.filter((connection) => connection.status === 'up').length

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Dashboard"
        description="Overview of the sample network workspace and of the activity recorded by the application."
      />

      <section aria-label="Workspace statistics" className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Devices"
            value={formatNumber(topology.devices.length)}
            hint={`${formatNumber(online)} online, from the sample workspace`}
            icon={MonitorSmartphone}
          />
          <StatCard
            label="Connections"
            value={formatNumber(topology.connections.length)}
            hint={`${formatNumber(linksUp)} links up, from the sample workspace`}
            icon={Cable}
          />
          <StatCard
            label="Packets transmitted"
            value={formatNumber(SAMPLE_TRAFFIC.transmitted)}
            hint="Illustrative value. Live counters arrive in Phase 4."
            sample
          />
          <StatCard
            label="Packets dropped"
            value={formatNumber(SAMPLE_TRAFFIC.dropped)}
            hint={`${formatFraction(dropRate(SAMPLE_TRAFFIC))} of transmitted packets. Illustrative value.`}
            sample
          />
        </div>
        <p className="max-w-3xl text-xs leading-5 text-ink-subtle">
          Device and connection counts are computed from the sample workspace. Values marked{' '}
          <Badge tone="warning">Sample</Badge> are illustrative; the simulation engine delivers live packet
          counters in Phase 4.
        </p>
      </section>

      {/* On wide screens the activity feed and the application status sit beside the canvas,
          which fills the height of the row (up to a maximum). */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card
          title="Sample workspace"
          description="Three PCs, one Layer 2 switch, one router and one server."
          className="xl:col-span-2"
          bodyClassName="flex flex-1 flex-col p-3 sm:p-4"
          actions={
            <a href={buildHash('workspace')} className={buttonClasses('secondary', 'sm')}>
              Open workspace
              <ArrowRight className="h-4 w-4" aria-hidden />
            </a>
          }
        >
          <TopologyCanvas
            topology={topology}
            options={canvasOptions}
            label="Preview of the sample network"
            className="h-[320px] sm:h-[400px] xl:h-auto xl:max-h-[560px] xl:min-h-[400px] xl:flex-1"
          />
        </Card>

        <div className="flex min-w-0 flex-col gap-6">
          <ActivityCard />
          <Card title="Application status" description="Facts about this NETSIM installation.">
            <ApplicationStatus />
          </Card>
        </div>
      </div>
    </div>
  )
}

function ActivityCard() {
  const { logs } = useServices()
  const state = useStoreState(logs)
  const [tab, setTab] = useState<ActivityTab>('live')
  const recent = useMemo(() => state.entries.slice(-RECENT_ACTIVITY_LIMIT).reverse(), [state.entries])

  return (
    <Card
      title="Activity"
      description={
        tab === 'live'
          ? `The latest ${recent.length === 1 ? 'event' : 'events'} recorded by the application.`
          : 'What the feed will show once packets travel through the sample network.'
      }
      actions={
        <SegmentedControl
          label="Activity source"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'live', label: 'Live' },
            { value: 'sample', label: 'Sample' },
          ]}
        />
      }
    >
      {tab === 'live' ? (
        <>
          <LogList
            entries={recent}
            emptyTitle="No activity recorded yet"
            emptyDescription="Actions such as changing the theme or clearing the logs are listed here."
          />
          <a href={buildHash('monitoring')} className={cx(buttonClasses('ghost', 'sm'), 'mt-4')}>
            Open Network Monitoring
            <ArrowRight className="h-4 w-4" aria-hidden />
          </a>
        </>
      ) : (
        <SampleEventList />
      )}
    </Card>
  )
}

const SAMPLE_EVENT_ICONS: Record<LogLevel, { icon: typeof Info; color: string }> = {
  info: { icon: Info, color: 'text-ink-subtle' },
  success: { icon: CircleCheck, color: 'text-success' },
  warning: { icon: TriangleAlert, color: 'text-warning' },
  error: { icon: CircleAlert, color: 'text-danger' },
}

function SampleEventList() {
  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-lg bg-accent/5 px-3 py-2 text-xs leading-5 text-ink-muted">
        <span className="font-medium text-ink">Sample events.</span> The simulation engine arrives in Phase 4.
        Until then these entries illustrate how packet events will be reported for the sample network.
      </p>
      <ol className="divide-y divide-line">
        {SAMPLE_EVENTS.map((event) => {
          const { icon: Glyph, color } = SAMPLE_EVENT_ICONS[event.level]
          return (
            <li key={event.title} className="flex gap-3 py-3 first:pt-0 last:pb-0">
              <Glyph className={cx('mt-0.5 h-4 w-4 shrink-0', color)} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-5 font-medium text-ink">{event.title}</p>
                <p className="mt-0.5 text-xs leading-5 text-ink-muted">{event.detail}</p>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
