import { ListOrdered } from 'lucide-react'
import type { Device } from '../../engine/types'
import { eventTone, type EventTone, type SimulationEvent } from '../../features/packets/packetTypes'
import type { SimulatorState } from '../../features/packets/simulationStore'
import { EmptyState } from '../ui/EmptyState'
import { cx } from '../../lib/cx'

export interface SimulationTimelineProps {
  state: SimulatorState
  devices: Map<string, Device>
  onSelect: (eventId: string | null) => void
}

const TONE_DOT: Record<EventTone, string> = {
  info: 'bg-accent',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
}

/** Event timeline: one selectable entry per engine operation, newest at the bottom. */
export function SimulationTimeline({ state, devices, onSelect }: SimulationTimelineProps) {
  if (state.events.length === 0) {
    return (
      <EmptyState
        icon={ListOrdered}
        title="No simulation events yet"
        description="Generate a packet and start the simulation, or press Step to walk through the journey one operation at a time."
      />
    )
  }
  const selected = state.events.find((event) => event.id === state.selectedEventId) ?? null

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ol
        aria-label="Simulation timeline"
        role="radiogroup"
        aria-orientation="vertical"
        className="max-h-72 min-h-0 divide-y divide-line overflow-y-auto lg:max-h-[320px]"
      >
        {state.events.map((event) => (
          <li key={event.id}>
            <button
              type="button"
              role="radio"
              aria-checked={event.id === state.selectedEventId}
              onClick={() => onSelect(event.id === state.selectedEventId ? null : event.id)}
              className={cx(
                'focus-ring flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-left transition-colors duration-150',
                event.id === state.selectedEventId ? 'bg-accent/10' : 'hover:bg-surface-alt',
              )}
            >
              <span className={cx('h-2 w-2 shrink-0 rounded-full', TONE_DOT[eventTone(event.kind)])} aria-hidden />
              <span className="shrink-0 text-xs leading-5 tabular-nums text-ink-subtle">{event.seq}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] leading-5 font-medium text-ink">{event.title}</span>
                <span className="block truncate text-xs leading-4 text-ink-muted">
                  {devices.get(event.deviceId)?.name ?? event.deviceId}
                  {event.interfaceId ? ` · ${interfaceName(devices, event)}` : ''}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      <div className="border-t border-line p-4" aria-live="polite">
        {selected ? (
          <div>
            <p className="flex items-center gap-2 text-[13px] leading-5 font-semibold text-ink">
              {selected.title}
              <span className="text-xs font-normal tabular-nums text-ink-subtle">#{selected.seq}</span>
            </p>
            <p className="mt-1 text-[13px] leading-5 text-ink-muted">{selected.description}</p>
            {selected.details.length > 0 && (
              <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[13px] leading-5">
                {selected.details.map((detail) => (
                  <div key={detail.label} className="col-span-1 col-start-1 col-end-3 grid grid-cols-subgrid">
                    <dt className="text-ink-subtle">{detail.label}</dt>
                    <dd className="min-w-0 break-words font-medium text-ink">{detail.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <p className="mt-3 text-xs leading-5 text-ink-subtle">{deviceLine(selected, devices)}</p>
          </div>
        ) : (
          <p className="text-[13px] leading-5 text-ink-muted">Select an event to inspect what happened at that moment.</p>
        )}
      </div>
    </div>
  )
}

function interfaceName(devices: Map<string, Device>, event: SimulationEvent): string {
  const device = devices.get(event.deviceId)
  return device?.interfaces.find((candidate) => candidate.id === event.interfaceId)?.name ?? event.interfaceId ?? ''
}

function deviceLine(event: SimulationEvent, devices: Map<string, Device>): string {
  const name = devices.get(event.deviceId)?.name ?? event.deviceId
  return `${name} performed this operation at OSI layer ${event.layer}.`
}
