import { useState, type FormEvent } from 'react'
import { Power, Trash2, Unplug } from 'lucide-react'
import { getDeviceCatalogEntry } from '../../engine/catalog/deviceCatalog'
import { CONNECTION_TYPE_LABELS, DEVICE_CATEGORY_LABELS } from '../../engine/topology/labels'
import { MAX_DEVICE_NAME_LENGTH } from '../../engine/topology/operations'
import { connectionsForDevice, describeEndpoint, findDevice, usesInterface } from '../../engine/topology/selectors'
import type { Device, InterfaceStatus } from '../../engine/types'
import type { TopologyStore, TopologyState } from '../../features/topology/topologyStore'
import { Badge, type BadgeTone } from '../ui/Badge'
import { Button } from '../ui/Button'

const INTERFACE_TONES: Record<InterfaceStatus, BadgeTone> = { up: 'success', down: 'neutral', disabled: 'warning' }

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]">
      <dt className="shrink-0 text-ink-muted">{label}</dt>
      <dd className="min-w-0 text-right break-words text-ink">{children}</dd>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line px-4 py-3">
      <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-ink-subtle uppercase">{title}</h3>
      {children}
    </section>
  )
}

/** Name field that saves on Enter or blur and explains a rejected name. Remounted per device and name. */
function NameField({ device, store }: { device: Device; store: TopologyStore }) {
  const [error, setError] = useState<string | null>(null)
  const [value, setValue] = useState(device.name)

  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    const result = store.renameDevice(device.id, value)
    if (result.ok) setError(null)
    else setError(result.message)
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <label htmlFor="device-name" className="text-sm leading-5 font-medium text-ink">Device name</label>
      <div className="flex gap-2">
        <input
          id="device-name"
          value={value}
          maxLength={MAX_DEVICE_NAME_LENGTH + 8}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => value.trim() !== device.name && submit()}
          aria-invalid={error !== null}
          aria-describedby={error ? 'device-name-error' : undefined}
          className="focus-ring h-9 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface-alt px-3 text-sm text-ink"
        />
        <Button type="submit" size="md" disabled={value.trim() === device.name}>Rename</Button>
      </div>
      {error && <p id="device-name-error" role="alert" className="text-xs leading-5 text-danger">{error}</p>}
    </form>
  )
}

export interface DeviceInspectorProps {
  store: TopologyStore
  state: TopologyState
}

/** Right-hand panel: details and editing of the selected device or connection. */
export function DeviceInspector({ store, state }: DeviceInspectorProps) {
  const { topology } = state
  const device = state.selectedDeviceId ? findDevice(topology, state.selectedDeviceId) : undefined
  const connection = state.selectedConnectionId ? topology.connections.find((c) => c.id === state.selectedConnectionId) : undefined

  if (connection) {
    const label = (deviceId: string, interfaceId: string) => describeEndpoint(topology, deviceId, interfaceId)
    return (
      <div aria-label="Connection inspector" role="region">
        <div className="px-4 py-3">
          <h2 className="text-[15px] leading-6 font-semibold text-ink">Connection</h2>
          <p className="text-xs text-ink-muted">Virtual simulated link</p>
        </div>
        <dl className="px-4 pb-3">
          <Row label="From">{label(connection.sourceDeviceId, connection.sourceInterfaceId)}</Row>
          <Row label="To">{label(connection.destinationDeviceId, connection.destinationInterfaceId)}</Row>
          <Row label="Type">{CONNECTION_TYPE_LABELS[connection.type]}</Row>
          <Row label="Status"><Badge tone={connection.status === 'up' ? 'success' : 'danger'}>{connection.status === 'up' ? 'Link up' : 'Link down'}</Badge></Row>
          <Row label="ID"><code className="text-xs">{connection.id}</code></Row>
        </dl>
        <div className="border-t border-line px-4 py-3">
          <Button variant="danger" onClick={() => store.disconnect(connection.id)}>
            <Unplug className="h-4 w-4" aria-hidden /> Delete connection
          </Button>
        </div>
      </div>
    )
  }

  if (!device) {
    return (
      <div className="px-4 py-6 text-sm leading-6 text-ink-muted">
        <p className="font-medium text-ink">Nothing selected</p>
        <p className="mt-1">Select a device or a connection on the canvas to see its details here. To connect two devices, drag from a handle on one device to the other.</p>
      </div>
    )
  }

  const entry = getDeviceCatalogEntry(device.type)
  const links = connectionsForDevice(topology, device.id)
  const online = device.status === 'online'
  const isEnd = entry.category === 'end'

  return (
    <div aria-label="Device inspector" role="region">
      <div className="flex items-start justify-between gap-2 px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] leading-6 font-semibold text-ink">{device.name}</h2>
          <p className="text-xs text-ink-muted">{entry.name} · {DEVICE_CATEGORY_LABELS[entry.category]}</p>
        </div>
        <Badge tone={online ? 'success' : 'neutral'}>{online ? 'Online' : 'Offline'}</Badge>
      </div>

      <div className="px-4 pb-3">
        <NameField key={`${device.id}:${device.name}`} device={device} store={store} />
      </div>

      <Section title="Details">
        <dl>
          <Row label="Type">{entry.name}</Row>
          <Row label="ID"><code className="text-xs">{device.id}</code></Row>
          <Row label="Source">{device.origin === 'demo' ? <Badge tone="accent">Demo data</Badge> : 'Created by you'}</Row>
          <Row label="Position">{Math.round(device.position.x)}, {Math.round(device.position.y)}</Row>
        </dl>
        <Button className="mt-2" size="sm" onClick={() => store.setDeviceStatus(device.id, online ? 'offline' : 'online')}>
          <Power className="h-4 w-4" aria-hidden /> {online ? 'Set offline' : 'Set online'}
        </Button>
      </Section>

      <Section title={`Interfaces (${device.interfaces.length})`}>
        <ul className="divide-y divide-line">
          {device.interfaces.map((networkInterface) => {
            const link = links.find((c) => usesInterface(c, device.id, networkInterface.id))
            const peer = link
              ? link.sourceDeviceId === device.id && link.sourceInterfaceId === networkInterface.id
                ? describeEndpoint(topology, link.destinationDeviceId, link.destinationInterfaceId)
                : describeEndpoint(topology, link.sourceDeviceId, link.sourceInterfaceId)
              : null
            return (
              <li key={networkInterface.id} className="py-2 text-[13px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-ink">{networkInterface.name}</span>
                  <Badge tone={INTERFACE_TONES[networkInterface.status]}>{networkInterface.status}</Badge>
                </div>
                <p className="text-xs text-ink-subtle">{networkInterface.kind === 'wireless' ? 'Wireless' : 'Ethernet'} · <span className="font-mono">{networkInterface.macAddress}</span></p>
                <p className="text-xs text-ink-muted">{peer ? `Connected to ${peer}` : 'Not connected'}</p>
              </li>
            )
          })}
        </ul>
      </Section>

      <Section title="Configuration">
        <p className="mb-1 text-xs leading-5 text-ink-muted">Addressing fields are prepared for Phase 3 and cannot be edited yet.</p>
        {device.interfaces.map((networkInterface) => {
          const config = device.config.interfaces[networkInterface.id] ?? {}
          return (
            <dl key={networkInterface.id} aria-label={`${networkInterface.name} configuration`} className="border-b border-line py-1 last:border-b-0">
              <dt className="sr-only">{networkInterface.name}</dt>
              <Row label={`${networkInterface.name} IPv4`}>{config.ipv4Address ?? <span className="text-ink-subtle">Not configured</span>}</Row>
              <Row label="Subnet mask">{config.subnetMask ?? <span className="text-ink-subtle">Not configured</span>}</Row>
              {isEnd && <Row label="Default gateway">{config.defaultGateway ?? <span className="text-ink-subtle">Not configured</span>}</Row>}
              <Row label="MAC address"><span className="font-mono text-xs">{networkInterface.macAddress}</span></Row>
            </dl>
          )
        })}
      </Section>

      <Section title={`Connections (${links.length})`}>
        {links.length === 0 ? (
          <p className="text-[13px] text-ink-muted">No connections.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {links.map((link) => {
              const otherId = link.sourceDeviceId === device.id ? link.destinationDeviceId : link.sourceDeviceId
              const otherName = findDevice(topology, otherId)?.name ?? otherId
              return (
                <li key={link.id} className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="min-w-0 truncate text-ink">{otherName} <span className="text-ink-subtle">({link.status})</span></span>
                  <Button size="sm" variant="ghost" aria-label={`Disconnect from ${otherName}`} onClick={() => store.disconnect(link.id)}>Disconnect</Button>
                </li>
              )
            })}
          </ul>
        )}
      </Section>

      <div className="border-t border-line px-4 py-3">
        <Button variant="danger" onClick={() => store.deleteDevice(device.id)}>
          <Trash2 className="h-4 w-4" aria-hidden /> Delete device
        </Button>
      </div>
    </div>
  )
}
