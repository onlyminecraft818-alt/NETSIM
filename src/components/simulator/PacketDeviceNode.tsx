import { Handle, Position, type NodeProps } from '@xyflow/react'
import { getDeviceCatalogEntry } from '../../engine/catalog/deviceCatalog'
import { cx } from '../../lib/cx'
import { DeviceIcon } from '../devices/DeviceIcon'
import { PACKET_HANDLES, type PacketFlowNode, type PacketMarker } from '../../features/packets/packetFlow'

/** Label of every marker chip shown on top of a device node. */
const MARKER_LABELS: Record<PacketMarker, string> = {
  source: 'Source',
  destination: 'Destination',
  current: 'Packet here',
  visited: 'Visited',
  dropped: 'Dropped here',
}

/**
 * Canvas node of the packet simulator: the same device card the other canvases
 * draw, plus a journey marker chip and a colored outline for the current
 * state. The marker comes from the engine event sequence, never from guesswork.
 */
export function PacketDeviceNode({ data }: NodeProps<PacketFlowNode>) {
  const { device, marker } = data
  const entry = getDeviceCatalogEntry(device.type)
  const isNetworkDevice = entry.category === 'network'
  const online = device.status === 'online'
  const statusLabel = online ? 'Online' : 'Offline'

  return (
    <div
      className={cx(
        'relative flex w-[196px] items-center gap-3 rounded-lg border border-line-strong bg-surface-alt p-3 shadow-card',
        marker && `netsim-marker-${marker}`,
      )}
      data-device-id={device.id}
      data-device-type={device.type}
      data-device-status={device.status}
      data-marker={marker ?? undefined}
    >
      <Handle id={PACKET_HANDLES.inTop} type="target" position={Position.Top} isConnectable={false} />
      <Handle id={PACKET_HANDLES.inLeft} type="target" position={Position.Left} isConnectable={false} />
      {marker && (
        <span className={cx('netsim-marker-chip', marker === 'current' && 'text-accent')} data-marker-chip={marker}>
          {MARKER_LABELS[marker]}
        </span>
      )}
      <span
        className={cx(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-md',
          isNetworkDevice ? 'bg-accent/15 text-accent' : 'bg-accent-strong/15 text-accent-strong',
        )}
      >
        <DeviceIcon type={device.type} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] leading-5 font-semibold text-ink">{device.name}</span>
        <span className="block truncate text-xs leading-4 text-ink-subtle" title={entry.name}>
          {entry.name}
        </span>
      </span>
      <span
        role="img"
        aria-label={`Status: ${statusLabel}`}
        title={statusLabel}
        className={cx('h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-surface-alt', online ? 'bg-success' : 'bg-ink-subtle')}
      />
      <Handle id={PACKET_HANDLES.outRight} type="source" position={Position.Right} isConnectable={false} />
      <Handle id={PACKET_HANDLES.outBottom} type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  )
}
