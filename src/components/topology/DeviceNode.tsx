import { Handle, Position, type NodeProps } from '@xyflow/react'
import { getDeviceCatalogEntry } from '../../engine/catalog/deviceCatalog'
import { cx } from '../../lib/cx'
import { DeviceIcon } from '../devices/DeviceIcon'
import { DEVICE_HANDLES, type DeviceFlowNode } from '../../features/topology/flowAdapter'

/**
 * Canvas node for a device: icon tile, name, device type and a status dot.
 * The four handles are invisible anchors where links attach.
 */
export function DeviceNode({ data }: NodeProps<DeviceFlowNode>) {
  const { device } = data
  const entry = getDeviceCatalogEntry(device.type)
  const isNetworkDevice = entry.category === 'network'
  const online = device.status === 'online'
  const statusLabel = online ? 'Online' : 'Offline'

  return (
    <div
      className="relative flex w-[196px] items-center gap-3 rounded-lg border border-line-strong bg-surface-alt p-3 shadow-card"
      data-device-id={device.id}
      data-device-type={device.type}
      data-device-status={device.status}
    >
      <Handle id={DEVICE_HANDLES.inTop} type="target" position={Position.Top} isConnectable={false} />
      <Handle id={DEVICE_HANDLES.inLeft} type="target" position={Position.Left} isConnectable={false} />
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
        <span className="block truncate text-xs leading-4 text-ink-subtle" title={entry.name}>{entry.name}</span>
      </span>
      <span
        role="img"
        aria-label={`Status: ${statusLabel}`}
        title={statusLabel}
        className={cx(
          'h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-surface-alt',
          online ? 'bg-success' : 'bg-ink-subtle',
        )}
      />
      <Handle id={DEVICE_HANDLES.outRight} type="source" position={Position.Right} isConnectable={false} />
      <Handle id={DEVICE_HANDLES.outBottom} type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  )
}
