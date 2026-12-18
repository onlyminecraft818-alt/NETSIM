import { DEVICE_TYPES, getDeviceCatalogEntry } from '../../engine/catalog/deviceCatalog'
import type { DeviceCategory, DeviceType } from '../../engine/types'
import { DEVICE_CATEGORY_LABELS } from '../../engine/topology/labels'
import { DEVICE_DRAG_TYPE } from '../topology/EditorCanvas'
import { DeviceIcon } from '../devices/DeviceIcon'

export interface DeviceToolboxProps {
  /** Adds a device without dragging (click or keyboard). */
  onAdd: (type: DeviceType) => void
}

const CATEGORIES: DeviceCategory[] = ['end', 'network']

/** Palette of the nine device types. Items are dragged onto the canvas, or clicked to add at the centre of the view. */
export function DeviceToolbox({ onAdd }: DeviceToolboxProps) {
  return (
    <div className="flex flex-col gap-4 p-3">
      <p className="text-xs leading-5 text-ink-muted">Drag a device onto the canvas, or click it to add it to the middle of the view.</p>
      {CATEGORIES.map((category) => (
        <section key={category} aria-label={DEVICE_CATEGORY_LABELS[category]}>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-ink-subtle uppercase">{DEVICE_CATEGORY_LABELS[category]}s</h3>
          <ul className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            {DEVICE_TYPES.filter((type) => getDeviceCatalogEntry(type).category === category).map((type) => {
              const entry = getDeviceCatalogEntry(type)
              return (
                <li key={type}>
                  <button
                    type="button"
                    draggable
                    aria-label={`Add ${entry.name}`}
                    title={entry.summary}
                    onClick={() => onAdd(type)}
                    onDragStart={(event) => {
                      event.dataTransfer.setData(DEVICE_DRAG_TYPE, type)
                      event.dataTransfer.effectAllowed = 'copy'
                    }}
                    className="focus-ring flex w-full cursor-grab items-center gap-2.5 rounded-lg border border-line bg-surface-alt px-2.5 py-2 text-left text-[13px] font-medium text-ink transition-colors duration-150 hover:border-accent/50 hover:bg-raised active:cursor-grabbing"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent/15 text-accent">
                      <DeviceIcon type={type} />
                    </span>
                    <span className="min-w-0 truncate">{entry.name}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
