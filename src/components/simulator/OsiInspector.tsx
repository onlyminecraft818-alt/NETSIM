import type { Packet, SimulationEvent } from '../../features/packets/packetTypes'
import { eventLayerExplanation, osiLayers } from '../../features/packets/osi'
import { Badge } from '../ui/Badge'
import { cx } from '../../lib/cx'

export interface OsiInspectorProps {
  packet: Packet | null
  /** The selected timeline entry, which focuses the layer explanations. */
  event: SimulationEvent | null
}

/** The seven OSI layers, each stating honestly what NETSIM models at that layer right now. */
export function OsiInspector({ packet, event }: OsiInspectorProps) {
  if (!packet) {
    return (
      <p className="text-[13px] leading-5 text-ink-muted">
        The layer view appears once a packet exists. It follows the selected timeline event and shows which layers take part in each decision.
      </p>
    )
  }
  const layers = osiLayers(packet, event)
  return (
    <ol className="flex flex-col gap-3">
      {layers.map((info) => (
        <li
          key={info.layer}
          className={cx(
            'rounded-lg border p-3',
            event && event.layer === info.layer ? 'border-accent/40 bg-accent/5' : 'border-line',
          )}
          data-osi-layer={info.layer}
        >
          <p className="flex items-center gap-2 text-[13px] leading-5 font-semibold text-ink">
            <span className="flex h-5 w-5 items-center justify-center rounded bg-raised text-xs tabular-nums text-ink-muted" aria-hidden>
              {info.layer}
            </span>
            {info.name}
            {event && event.layer === info.layer && <Badge tone="accent">This step</Badge>}
            {!info.involved && <Badge>not simulated</Badge>}
          </p>
          {info.fields.length > 0 && (
            <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs leading-5">
              {info.fields.map((field) => (
                <div key={field.label} className="col-span-1 col-start-1 col-end-3 grid grid-cols-subgrid">
                  <dt className="text-ink-subtle">{field.label}</dt>
                  <dd className="min-w-0 break-words font-medium text-ink">{field.value}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-2 text-xs leading-5 text-ink-muted">{info.explanation}</p>
          {event && event.layer === info.layer && <p className="mt-1 text-xs leading-5 text-accent">{eventLayerExplanation(event)}</p>}
        </li>
      ))}
    </ol>
  )
}
