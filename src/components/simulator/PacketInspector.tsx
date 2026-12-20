import type { ReactNode } from 'react'
import { ScanLine } from 'lucide-react'
import type { Device } from '../../engine/types'
import { PROTOCOL_LABELS, PROTOCOL_NUMBERS } from '../../features/packets/packetTypes'
import type { SimulatorState } from '../../features/packets/simulationStore'
import { EmptyState } from '../ui/EmptyState'
import { Badge } from '../ui/Badge'

export interface PacketInspectorProps {
  state: SimulatorState
  devices: Map<string, Device>
}

const STATUS_BADGES = {
  created: { tone: 'neutral', label: 'Created' },
  'in-transit': { tone: 'accent', label: 'In transit' },
  delivered: { tone: 'success', label: 'Delivered' },
  dropped: { tone: 'danger', label: 'Dropped' },
} as const

/** Every field of the simulated packet, exactly as the engine holds it. */
export function PacketInspector({ state, devices }: PacketInspectorProps) {
  const packet = state.packet
  if (!packet) {
    return (
      <EmptyState
        icon={ScanLine}
        title="No packet yet"
        description="Pick a source and a destination, choose a protocol and press Generate packet. The packet's addresses, TTL and journey appear here."
      />
    )
  }

  const status = STATUS_BADGES[packet.status]
  const name = (deviceId: string): string => devices.get(deviceId)?.name ?? deviceId
  const interfaceName =
    packet.currentInterfaceId !== null
      ? (devices.get(packet.currentDeviceId)?.interfaces.find((candidate) => candidate.id === packet.currentInterfaceId)?.name ?? packet.currentInterfaceId)
      : '—'

  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px] leading-5">
      <Row label="Packet ID" value={packet.id} mono />
      <Row
        label="Status"
        value={
          <Badge tone={status.tone}>{status.label}</Badge>
        }
      />
      <Row label="Source" value={`${name(packet.sourceDeviceId)} · ${packet.sourceIp}`} />
      <Row label="Destination" value={`${name(packet.destinationDeviceId)} · ${packet.destinationIp}`} />
      <Row label="Protocol" value={`${PROTOCOL_LABELS[packet.protocol]} (IP protocol ${PROTOCOL_NUMBERS[packet.protocol]})`} />
      <Row label="Source MAC" value={packet.frame?.sourceMac ?? 'pending ARP'} mono />
      <Row label="Destination MAC" value={packet.frame?.destinationMac ?? 'pending ARP'} mono />
      <Row label="TTL" value={`${packet.ttl} of ${packet.initialTtl}`} />
      <Row label="Current device" value={`${name(packet.currentDeviceId)} · ${interfaceName}`} />
      <Row label="L2 hops" value={String(packet.hopCount)} />
      <Row label="Visited devices" value={state.visitedDeviceIds.map((id) => name(id)).join(' → ') || '—'} />
    </dl>
  )
}

function Row({ label, value, mono = false }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="col-span-1 col-start-1 col-end-3 grid grid-cols-subgrid">
      <dt className="text-ink-subtle">{label}</dt>
      <dd className={`min-w-0 break-words font-medium text-ink ${mono ? 'font-mono text-xs leading-5' : ''}`}>{value}</dd>
    </div>
  )
}
