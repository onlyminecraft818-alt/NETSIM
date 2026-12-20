import type { EventDetail, Packet, SimulationEvent } from './packetTypes'
import { PROTOCOL_LABELS, PROTOCOL_NUMBERS } from './packetTypes'

/**
 * OSI layer inspector: derives what each of the seven layers can honestly say
 * about the packet and its latest event. Nothing is fabricated — a layer only
 * shows fields the packet model or the event actually carries, and layers the
 * simulation does not model say so explicitly.
 */

export interface OsiLayerInfo {
  /** OSI layer number, 1 (Physical) to 7 (Application). */
  layer: number
  name: string
  /** `true` when this phase of NETSIM models something at this layer right now. */
  involved: boolean
  /** Concrete facts for this layer, empty when not involved. */
  fields: EventDetail[]
  /** One or two sentences explaining what this layer does here, or why it stays empty. */
  explanation: string
}

const LAYER_NAMES: readonly string[] = ['Physical', 'Data Link', 'Network', 'Transport', 'Session', 'Presentation', 'Application']

function layerName(layer: number): string {
  return LAYER_NAMES[layer - 1] ?? `Layer ${layer}`
}

/**
 * Builds the seven layers for a packet and its latest event.
 *
 * @param topology Device list of the snapshot the simulation runs on (for names).
 * @param packet The packet being inspected.
 * @param event The event to explain, usually the selected timeline entry.
 */
export function osiLayers(packet: Packet, event: SimulationEvent | null): OsiLayerInfo[] {
  const eventLayer = event?.layer ?? null

  const physical: OsiLayerInfo = {
    layer: 1,
    name: layerName(1),
    involved: true,
    fields:
      event?.connectionId !== undefined
        ? [
            { label: 'Link', value: 'the connection carrying this step' },
            { label: 'Signals', value: 'simulated as "link is up" — no voltages or timings are modelled' },
          ]
        : [{ label: 'Medium', value: 'the virtual links of the workspace topology' }],
    explanation:
      'NETSIM models the physical layer as the existence of a link: a connection that is up can carry frames, a down link cannot. Cable types and wireless links come from the workspace.',
  }

  const dataLink: OsiLayerInfo = {
    layer: 2,
    name: layerName(2),
    involved: true,
    fields: [
      { label: 'Source MAC', value: packet.frame?.sourceMac ?? 'pending ARP' },
      { label: 'Destination MAC', value: packet.frame?.destinationMac ?? 'pending ARP' },
      ...(event && eventLayer === 2
        ? [{ label: 'Current decision', value: event.title }]
        : [{ label: 'Switching', value: 'frames are forwarded, flooded or learned by the simulated MAC tables' }]),
    ],
    explanation:
      'Ethernet frames carry the packet between two directly connected devices. ARP resolves IP addresses to MAC addresses here, switches learn source addresses and forward or flood, and broadcasts stay inside the local segment.',
  }

  const network: OsiLayerInfo = {
    layer: 3,
    name: layerName(3),
    involved: true,
    fields: [
      { label: 'Source IP', value: packet.sourceIp },
      { label: 'Destination IP', value: packet.destinationIp },
      { label: 'TTL', value: `${packet.ttl} of ${packet.initialTtl}` },
      { label: 'Protocol number', value: String(PROTOCOL_NUMBERS[packet.protocol]) },
      ...(event && eventLayer === 3 ? [{ label: 'Current decision', value: event.title }] : []),
    ],
    explanation:
      'The IP header stays end to end: same source and destination address at every hop, while every router decrements TTL and looks the destination up in its routing table before forwarding.',
  }

  const transport: OsiLayerInfo = {
    layer: 4,
    name: layerName(4),
    involved: packet.protocol !== 'icmp',
    fields:
      packet.protocol === 'icmp'
        ? [{ label: 'Protocol', value: 'ICMP — no ports; an echo request rides directly on IP' }]
        : [
            { label: 'Protocol', value: `${PROTOCOL_LABELS[packet.protocol]} (IP protocol ${PROTOCOL_NUMBERS[packet.protocol]})` },
            { label: 'Ports', value: 'not simulated in this phase — NETSIM tracks addressing and delivery only' },
          ],
    explanation:
      packet.protocol === 'icmp'
        ? 'ICMP has no port numbers; an echo request is a small payload directly inside the IP packet, which is why ping works without a listening service.'
        : `${PROTOCOL_LABELS[packet.protocol]} would add ports and connections on top of IP. Phase 4 simulates the addressing and forwarding; port-level behaviour arrives with later phases.`,
  }

  const upper = (layer: number): OsiLayerInfo => ({
    layer,
    name: layerName(layer),
    involved: false,
    fields: [{ label: 'Simulated', value: 'no' }],
    explanation:
      layer === 5
        ? 'Sessions (connection setup, authentication, dialogues) are not part of this simulation. The packet is a single self-contained exchange.'
        : layer === 6
          ? 'Encoding and encryption of the payload are not simulated; the bytes inside the packet are not modelled.'
          : 'The payload itself is not simulated. Think of the packet as a ping-like probe: it proves a path exists, but carries no application data.',
  })

  return [physical, dataLink, network, transport, upper(5), upper(6), upper(7)]
}

/** Sentence that places an event in its OSI context, shown under the selected timeline entry. */
export function eventLayerExplanation(event: SimulationEvent): string {
  switch (event.layer) {
    case 1:
      return 'Layer 1 — this step concerns the link itself: whether the cable or radio between two ports can carry a frame.'
    case 2:
      return 'Layer 2 — this step is a decision about MAC addresses and Ethernet frames: ARP, learning, forwarding or flooding.'
    case 3:
      return 'Layer 3 — this step is a decision about IP addresses: routing, TTL, or final delivery of the packet.'
  }
}
