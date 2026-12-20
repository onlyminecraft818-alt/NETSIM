import { useMemo, useState } from 'react'
import { Search, SearchX } from 'lucide-react'
import { DeviceIcon } from '../components/devices/DeviceIcon'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Notice } from '../components/ui/Notice'
import { PageHeader } from '../components/ui/PageHeader'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { TextInput } from '../components/ui/TextInput'
import type { DeviceCategory } from '../engine/types/device'
import { DEVICE_CATALOG, DEVICE_TYPES, groupInterfaces, type DeviceCatalogEntry } from '../engine/catalog/deviceCatalog'
import { DEVICE_CATEGORY_LABELS } from '../engine/topology/labels'
import { cx } from '../lib/cx'

type CategoryFilter = 'all' | DeviceCategory

function matchesQuery(entry: DeviceCatalogEntry, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (needle === '') return true
  const haystack = [entry.name, entry.summary, entry.role, ...entry.interfaces.map((template) => template.family)]
    .join(' ')
    .toLowerCase()
  return haystack.includes(needle)
}

export function DevicesPage() {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<CategoryFilter>('all')

  const visible = useMemo(
    () =>
      DEVICE_TYPES.map((type) => DEVICE_CATALOG[type]).filter(
        (entry) => (category === 'all' || entry.category === category) && matchesQuery(entry, query),
      ),
    [category, query],
  )

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Device Catalog"
        badge={<Badge>Catalog</Badge>}
        description="The devices NETSIM can place on a topology, with their ports and the configuration options later phases add."
      />

      <Notice tone="info" title="Device catalog" className="lg:max-w-4xl">
        Explore available end devices and network devices, their interfaces, ports, and configuration capabilities. Add devices to your topology and use the simulator to explore network behaviour.
      </Notice>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedControl
          label="Device category"
          value={category}
          onChange={setCategory}
          options={[
            { value: 'all', label: 'All devices' },
            { value: 'end', label: 'End devices' },
            { value: 'network', label: 'Network devices' },
          ]}
        />
        <TextInput
          label="Search devices"
          hideLabel
          icon={Search}
          placeholder="Search by name, port or role"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="sm:w-80"
        />
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong">
          <EmptyState
            icon={SearchX}
            title="No device matches your filters"
            description="Try another search term or show all device categories."
            action={
              <Button
                onClick={() => {
                  setQuery('')
                  setCategory('all')
                }}
              >
                Clear filters
              </Button>
            }
          />
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((entry) => (
            <DeviceCatalogCard key={entry.type} entry={entry} />
          ))}
        </ul>
      )}
    </div>
  )
}

function DeviceCatalogCard({ entry }: { entry: DeviceCatalogEntry }) {
  return (
    <li className="flex flex-col rounded-xl border border-line bg-surface p-5 shadow-card">
      <div className="flex items-start gap-3">
        <span
          className={cx(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
            entry.category === 'network' ? 'bg-accent/15 text-accent' : 'bg-accent-strong/15 text-accent-strong',
          )}
        >
          <DeviceIcon type={entry.type} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] leading-6 font-semibold text-ink">{entry.name}</h2>
          <Badge className="mt-1">{DEVICE_CATEGORY_LABELS[entry.category]}</Badge>
        </div>
        <span className="shrink-0 text-xs leading-4 tabular-nums text-ink-subtle">
          {entry.interfaces.length} {entry.interfaces.length === 1 ? 'port' : 'ports'}
        </span>
      </div>

      <p className="mt-3 text-sm leading-6 text-ink-muted">{entry.summary}</p>
      <p className="mt-1 text-[13px] leading-5 text-ink-subtle">{entry.role}</p>

      <h3 className="mt-4 text-xs leading-4 font-medium tracking-wide text-ink-subtle uppercase">Ports</h3>
      <ul className="mt-1.5 flex flex-wrap gap-1.5">
        {groupInterfaces(entry.interfaces).map((group) => (
          <li key={group.range}>
            <code className="rounded-md bg-raised px-2 py-0.5 font-mono text-xs leading-5 text-ink">
              {group.range}
              <span className="text-ink-subtle"> · {group.speedLabel}</span>
            </code>
          </li>
        ))}
      </ul>

      <h3 className="mt-4 text-xs leading-4 font-medium tracking-wide text-ink-subtle uppercase">Configuration later</h3>
      <ul className="mt-1.5 flex flex-col gap-1">
        {entry.capabilities.map((capability) => (
          <li key={capability} className="flex gap-2 text-[13px] leading-5 text-ink-muted">
            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-ink-subtle" aria-hidden />
            {capability}
          </li>
        ))}
      </ul>
    </li>
  )
}
