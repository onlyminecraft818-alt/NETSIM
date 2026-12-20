/**
 * Data model of the Phase 4 packet simulation: the packet itself, the event
 * timeline entries the engine produces, and the simulated ARP and MAC tables.
 *
 * Everything here is plain data with no React and no topology dependency, so
 * the engine, the stores and the UI can share the exact same shapes.
 */

/** Protocols a simulated packet can carry. Ports are not part of Phase 4. */
export type PacketProtocol = 'icmp' | 'tcp' | 'udp'

/** Display name of every protocol. */
export const PROTOCOL_LABELS: Record<PacketProtocol, string> = { icmp: 'ICMP', tcp: 'TCP', udp: 'UDP' }

/** The protocol number an IPv4 header would carry for each protocol. */
export const PROTOCOL_NUMBERS: Record<PacketProtocol, number> = { icmp: 1, tcp: 6, udp: 17 }

/** TTL a host starts with, the classic default of 64. */
export const DEFAULT_PACKET_TTL = 64

/** Lowest TTL a packet may be created with; 1 still reaches the first router. */
export const MIN_PACKET_TTL = 1

/** Highest TTL an IPv4 header can hold. */
export const MAX_PACKET_TTL = 255

/** What happened to the packet: created, on the wire, or terminal. */
export type PacketStatus = 'created' | 'in-transit' | 'delivered' | 'dropped'

/** Layer 2 addressing of the packet at its current position. */
export interface PacketFrame {
  /** MAC address that sent the current frame: the egress interface of the previous hop. */
  sourceMac: string
  /** MAC address the current frame is addressed to, or `null` while ARP has not resolved it. */
  destinationMac: string | null
}

/** The packet that travels through the network. */
export interface Packet {
  id: string
  sourceDeviceId: string
  destinationDeviceId: string
  /** IPv4 address the packet is sent from: the chosen egress interface at the source. */
  sourceIp: string
  /** IPv4 address the packet is addressed to: an interface or management address of the destination. */
  destinationIp: string
  protocol: PacketProtocol
  /** Remaining TTL; every Layer 3 forward decrements it by one. */
  ttl: number
  /** TTL the packet was created with, shown next to the remaining value. */
  initialTtl: number
  /** Number of L2 sends the packet has completed. */
  hopCount: number
  /** Device currently holding the packet. */
  currentDeviceId: string
  /** Interface of the current device the packet sits on, or the chosen egress interface at the origin. */
  currentInterfaceId: string | null
  status: PacketStatus
  /** Current frame addressing, or `null` before the first ARP resolution. */
  frame: PacketFrame | null
  /** Wall-clock creation time of the simulation. Never used by the engine logic. */
  createdAt: number
}

/** One `[label, value]` pair shown under a timeline event or an OSI layer. */
export interface EventDetail {
  label: string
  value: string
}

/**
 * Kind of a timeline entry. Every entry maps to exactly one operation the
 * engine performed against the simulated network state.
 */
export type SimulationEventKind =
  | 'packet-created'
  | 'egress-selected'
  | 'gateway-selected'
  | 'local-subnet'
  | 'arp-cache-check'
  | 'arp-cache-hit'
  | 'arp-cache-miss'
  | 'arp-request'
  | 'arp-reply'
  | 'arp-resolved'
  | 'arp-failed'
  | 'frame-received'
  | 'mac-learned'
  | 'mac-table-miss'
  | 'frame-forwarded'
  | 'frame-flooded'
  | 'route-lookup'
  | 'route-matched'
  | 'route-missing'
  | 'next-hop-selected'
  | 'ttl-decremented'
  | 'ttl-expired'
  | 'firewall-check'
  | 'firewall-allowed'
  | 'firewall-blocked'
  | 'link-down'
  | 'packet-delivered'
  | 'packet-dropped'

/** Primary OSI layer an event belongs to, used by the layer inspector. */
export type EventLayer = 1 | 2 | 3

/** A single entry of the simulation event timeline. */
export interface SimulationEvent {
  id: string
  /** Position in the timeline, starting at 1. Deterministic per run. */
  seq: number
  kind: SimulationEventKind
  layer: EventLayer
  /** Device that performed the operation. */
  deviceId: string
  /** Interface of the device the operation concerns, when there is one. */
  interfaceId?: string
  /** Link the operation used, when there is one. */
  connectionId?: string
  /** Short heading, e.g. `ARP request`. */
  title: string
  /** One or two sentences explaining the decision for a student. */
  description: string
  /** Structured facts of the operation, e.g. the TTL before and after. */
  details: readonly EventDetail[]
}

/** Severity used to color a timeline entry. */
export type EventTone = 'info' | 'success' | 'warning' | 'danger'

/** Maps an event kind to the tone its timeline entry is rendered with. */
export function eventTone(kind: SimulationEventKind): EventTone {
  switch (kind) {
    case 'packet-delivered':
    case 'arp-cache-hit':
    case 'arp-reply':
    case 'arp-resolved':
    case 'mac-learned':
    case 'frame-forwarded':
    case 'route-matched':
    case 'firewall-allowed':
      return 'success'
    case 'arp-cache-miss':
    case 'mac-table-miss':
    case 'frame-flooded':
    case 'ttl-decremented':
    case 'gateway-selected':
    case 'local-subnet':
      return 'info'
    case 'arp-failed':
    case 'ttl-expired':
    case 'route-missing':
    case 'firewall-blocked':
    case 'link-down':
    case 'packet-dropped':
      return 'danger'
    default:
      return 'info'
  }
}

/** An entry of the simulated ARP cache of one device. */
export interface ArpEntry {
  ip: string
  mac: string
  /** How the entry was learned: from an ARP reply, or from the sender fields of an ARP request. */
  learnedVia: 'arp-reply' | 'arp-request'
}

/** An entry of the simulated MAC address table of one bridge. */
export interface MacTableEntry {
  mac: string
  /** Port the bridge reaches this MAC through. */
  interfaceId: string
}

/** Read-only snapshot of the simulated ARP and MAC tables, keyed by device id. */
export interface SimulationTables {
  arp: Record<string, ArpEntry[]>
  mac: Record<string, MacTableEntry[]>
}

/** Playback state of a simulation run inside the store. */
export type SimulationRunStatus = 'idle' | 'ready' | 'running' | 'paused' | 'finished'

/** Playback speed: the delay between two engine steps while playing. */
export type SimulationSpeed = 'slow' | 'normal' | 'fast'

/** Delay in milliseconds between two engine steps for every speed. */
export const SPEED_MS: Record<SimulationSpeed, number> = { slow: 1500, normal: 700, fast: 260 }

/** Why a packet was dropped. Every reason maps to state the engine actually observed. */
export type DropReason =
  | 'no-source-address'
  | 'no-destination-address'
  | 'no-gateway'
  | 'device-offline'
  | 'interface-down'
  | 'link-down'
  | 'no-route'
  | 'arp-failed'
  | 'ttl-expired'
  | 'firewall-blocked'
  | 'destination-unreachable'
  | 'safety-stop'

/** How a finished run ended. */
export type SimulationOutcome =
  | { kind: 'delivered'; hops: number }
  | { kind: 'dropped'; reason: DropReason; message: string }

/** A packet request as chosen in the UI: source device, destination device and protocol. */
export interface PacketRequest {
  sourceDeviceId: string
  destinationDeviceId: string
  protocol: PacketProtocol
}

/** Reason a packet could not even be created from the current network state. */
export type CreateRejectReason =
  | 'unknown-device'
  | 'same-device'
  | 'device-offline'
  | 'not-a-host-address'
  | 'no-source-address'
  | 'no-gateway'
  | 'no-destination-address'
  | 'invalid-ttl'
