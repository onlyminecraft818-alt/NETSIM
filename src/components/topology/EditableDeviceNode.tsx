import { Handle, Position, type NodeProps } from '@xyflow/react'
import { getDeviceCatalogEntry } from '../../engine/catalog/deviceCatalog'
import { EDITOR_HANDLES, type EditorFlowNode } from '../../features/topology/editorFlow'
import { cx } from '../../lib/cx'
import { DeviceIcon } from '../devices/DeviceIcon'

/** Device node of the editable canvas. Its four handles are connection anchors that appear on hover. */
export function EditableDeviceNode({ data, selected }: NodeProps<EditorFlowNode>) {
  const { device } = data
  const entry = getDeviceCatalogEntry(device.type)
  const online = device.status === 'online'
  const statusLabel = online ? 'Online' : 'Offline'

  return (
    <div
      className={cx(
        'netsim-device relative flex w-[196px] items-center gap-3 rounded-lg border bg-surface-alt p-3 shadow-card transition-shadow duration-150',
        selected ? 'border-accent ring-2 ring-accent/40' : 'border-line-strong',
        !online && 'opacity-70',
      )}
      data-device-id={device.id}
      data-device-type={device.type}
      data-device-status={device.status}
      data-device-origin={device.origin ?? 'user'}
    >
      <Handle id={EDITOR_HANDLES.top} type="source" position={Position.Top} />
      <Handle id={EDITOR_HANDLES.left} type="source" position={Position.Left} />
      <span
        className={cx(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-md',
          entry.category === 'network' ? 'bg-accent/15 text-accent' : 'bg-accent-strong/15 text-accent-strong',
        )}
      >
        <DeviceIcon type={device.type} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] leading-5 font-semibold text-ink">{device.name}</span>
        <span className="block truncate text-xs leading-4 text-ink-subtle">
          {entry.name}
          {device.origin === 'demo' && <span className="ml-1.5 rounded border border-line px-1 text-[10px] tracking-wide text-ink-muted uppercase">Demo</span>}
        </span>
      </span>
      <span
        role="img"
        aria-label={`Status: ${statusLabel}`}
        title={statusLabel}
        className={cx('h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-surface-alt', online ? 'bg-success' : 'bg-ink-subtle')}
      />
      <Handle id={EDITOR_HANDLES.right} type="source" position={Position.Right} />
      <Handle id={EDITOR_HANDLES.bottom} type="source" position={Position.Bottom} />
    </div>
  )
}
