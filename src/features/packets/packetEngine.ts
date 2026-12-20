import { isSameSubnet, isValidIpv4, parseIpv4, subnetMaskToPrefix } from '../../engine/config/validation'
import { findDevice, findInterface } from '../../engine/topology/selectors'
import type { Device, DeviceInterface, Topology } from '../../engine/types'
import { createId } from '../../lib/id'
import { broadcastDomain, deviceRole, findIpOwner, linkReady, l2Path, neighborVia } from './networkGraph'
import { evaluateFirewall, summarizeFirewall } from '../firewall/firewall'
import { connectedRoutes, longestPrefixMatch } from './routing'
import { SimTables } from './simTables'
import {
  DEFAULT_PACKET_TTL,
  MAX_PACKET_TTL,
  MIN_PACKET_TTL,
  type ArpEntry,
  type CreateRejectReason,
  type DropReason,
  type Packet,
  type PacketFrame,
  type PacketProtocol,
  type PacketRequest,
  type SimulationEvent,
  type SimulationOutcome,
  type SimulationTables,
} from './packetTypes'

/**
 * The Phase 4 packet engine.
 *
 * `createPacket` builds a packet from the real Phase 3 configuration of a
 * topology; it refuses when the source has no usable address or when no path
 * the configuration supports can reach the destination. `PacketSimulation`
 * then executes the journey one atomic operation per `step()`: every ARP
 * lookup, MAC learning, flooding and routing decision is a single timeline
 * event derived from the simulated state. The engine never reads the clock,
 * so the same start state always replays the same journey.
 *
 * The topology is snapshotted when a simulation starts; editing the workspace
 * while a run plays never changes the run in progress.
 */

/** Guard against runaway runs; reachable only if a topology breaks an invariant above. */
const MAX_STEPS = 400

const BROADCAST_MAC = 'ff:ff:ff:ff:ff:ff'

/** Everything the engine needs to build a packet. */
export interface PacketPlan {
  sourceInterfaceId: string
  sourceIp: string
  destinationIp: string
  /** Scope of the destination address: an interface id or `'management'`. */
  destinationScope: string
  /** `true` when the destination is in the source's own subnet. */
  localDelivery: boolean
  /** Default gateway used for cross-subnet traffic, or `null`. */
  gatewayIp: string | null
  /** Address the source must resolve with ARP first: the gateway or the destination. */
  arpTargetIp: string
}

export type CreatePacketResult =
  | { ok: true; packet: Packet; plan: PacketPlan }
  | { ok: false; reason: CreateRejectReason; message: string }

export interface CreatePacketOptions {
  /** Initial TTL; defaults to {@link DEFAULT_PACKET_TTL}. */
  ttl?: number
  /** Creation timestamp; defaults to the current time. Tests pass a fixed value. */
  now?: number
}

export interface PacketSimulationOptions {
  /** ARP entries that exist before the first step, e.g. to practise a warm cache. */
  prewarmArp?: Record<string, { ip: string; mac: string }[]>
}

interface SourceInterfaceChoice {
  networkInterface: DeviceInterface
  ip: string
  mask: string
  gatewayIp: string | null
}

interface AddressCandidate {
  ip: string
  scope: string
}

/** Every IPv4 address a device is configured with, interfaces first, management last. */
export function addressCandidates(topology: Topology, deviceId: string): AddressCandidate[] {
  const device = findDevice(topology, deviceId)
  if (!device) return []
  const candidates: AddressCandidate[] = []
  for (const networkInterface of device.interfaces) {
    const ip = device.config.interfaces[networkInterface.id]?.ipv4Address?.trim() ?? ''
    if (parseIpv4(ip) === null) continue
    candidates.push({ ip, scope: networkInterface.id })
  }
  const mgmt = device.config.management?.ipv4Address?.trim() ?? ''
  if (parseIpv4(mgmt) !== null) candidates.push({ ip: mgmt, scope: 'management' })
  return candidates
}

/**
 * Builds a packet from a valid network state. Rejects with an educational
 * reason when the source cannot send, or when no subnet rule (local match or
 * default gateway) can reach the destination.
 */
export function createPacket(topology: Topology, request: PacketRequest, options: CreatePacketOptions = {}): CreatePacketResult {
  const source = findDevice(topology, request.sourceDeviceId)
  const destination = findDevice(topology, request.destinationDeviceId)
  if (!source || !destination) {
    return { ok: false, reason: 'unknown-device', message: 'One of the selected devices no longer exists.' }
  }
  if (source.id === destination.id) {
    return { ok: false, reason: 'same-device', message: 'Choose two different devices; a device cannot send a packet to itself.' }
  }
  if (source.status !== 'online' || destination.status !== 'online') {
    const offline = source.status !== 'online' ? source.name : destination.name
    return { ok: false, reason: 'device-offline', message: `${offline} is offline. Bring it online in the Network Workspace first.` }
  }

  const ttl = options.ttl ?? DEFAULT_PACKET_TTL
  if (!Number.isInteger(ttl) || ttl < MIN_PACKET_TTL || ttl > MAX_PACKET_TTL) {
    return { ok: false, reason: 'invalid-ttl', message: `The TTL must be a whole number between ${MIN_PACKET_TTL} and ${MAX_PACKET_TTL}.` }
  }

  const sourceInterfaces = collectSourceInterfaces(source)
  if (sourceInterfaces.length === 0) {
    return {
      ok: false,
      reason: 'no-source-address',
      message: `${source.name} has no usable source address: configure an IPv4 address and a subnet mask on an up interface first.`,
    }
  }
  const candidates = addressCandidates(topology, destination.id)
  if (candidates.length === 0) {
    return {
      ok: false,
      reason: 'no-destination-address',
      message: `${destination.name} has no IPv4 address to send to. Configure one in the Network Workspace first.`,
    }
  }

  // A local match wins over a gateway match, so overlapping subnets behave deterministically.
  for (const candidate of candidates) {
    for (const choice of sourceInterfaces) {
      if (isSameSubnet(choice.ip, candidate.ip, choice.mask)) {
        return buildPacket(request, ttl, options, choice, candidate, {
          localDelivery: true,
          gatewayIp: null,
          arpTargetIp: candidate.ip,
        })
      }
    }
  }
  const gatewayChoice = sourceInterfaces.find((choice) => choice.gatewayIp !== null)
  const candidate = candidates[0]
  if (gatewayChoice && candidate) {
    return buildPacket(request, ttl, options, gatewayChoice, candidate, {
      localDelivery: false,
      gatewayIp: gatewayChoice.gatewayIp,
      arpTargetIp: gatewayChoice.gatewayIp ?? candidate.ip,
    })
  }
  const first = sourceInterfaces[0]
  return {
    ok: false,
    reason: 'no-gateway',
    message: `${destination.name} (${candidate?.ip ?? '?'}) is outside ${source.name}'s subnet ${subnetLabel(first)} and ${source.name} has no default gateway. Configure one on the source interface.`,
  }
}

function collectSourceInterfaces(device: Device): SourceInterfaceChoice[] {
  const choices: SourceInterfaceChoice[] = []
  for (const networkInterface of device.interfaces) {
    if (networkInterface.status !== 'up') continue
    const config = device.config.interfaces[networkInterface.id]
    const ip = config?.ipv4Address?.trim() ?? ''
    const mask = config?.subnetMask?.trim() ?? ''
    if (parseIpv4(ip) === null || subnetMaskToPrefix(mask) === null) continue
    const gateway = config?.defaultGateway?.trim() ?? ''
    choices.push({ networkInterface, ip, mask, gatewayIp: isValidIpv4(gateway) ? gateway : null })
  }
  return choices
}

function subnetLabel(choice: SourceInterfaceChoice | undefined): string {
  if (!choice) return ''
  const ipValue = parseIpv4(choice.ip)
  const prefix = subnetMaskToPrefix(choice.mask)
  if (ipValue === null || prefix === null) return ''
  const mask = (0xffffffff << (32 - prefix)) >>> 0
  const network = (ipValue & mask) >>> 0
  return `${network >>> 24}.${(network >>> 16) & 255}.${(network >>> 8) & 255}.${network & 255}/${prefix}`
}

function buildPacket(
  request: PacketRequest,
  ttl: number,
  options: CreatePacketOptions,
  choice: SourceInterfaceChoice,
  candidate: AddressCandidate,
  path: Pick<PacketPlan, 'localDelivery' | 'gatewayIp' | 'arpTargetIp'>,
): CreatePacketResult {
  const plan: PacketPlan = {
    sourceInterfaceId: choice.networkInterface.id,
    sourceIp: choice.ip,
    destinationIp: candidate.ip,
    destinationScope: candidate.scope,
    ...path,
  }
  const packet: Packet = {
    id: createId('pkt'),
    sourceDeviceId: request.sourceDeviceId,
    destinationDeviceId: request.destinationDeviceId,
    sourceIp: plan.sourceIp,
    destinationIp: plan.destinationIp,
    protocol: request.protocol,
    ttl,
    initialTtl: ttl,
    hopCount: 0,
    currentDeviceId: request.sourceDeviceId,
    currentInterfaceId: plan.sourceInterfaceId,
    status: 'created',
    frame: { sourceMac: choice.networkInterface.macAddress, destinationMac: null },
    createdAt: options.now ?? Date.now(),
  }
  return { ok: true, packet, plan }
}

/* ---------- the journey ---------- */

/** Which operation the next `step()` performs. */
type Stage =
  | { kind: 'begin' }
  | { kind: 'egress' }
  | { kind: 'gateway' }
  | { kind: 'local-subnet' }
  | { kind: 'arp'; phase: 'check' | 'evaluate' | 'request'; deviceId: string; interfaceId: string; targetIp: string }
  | { kind: 'arp-reply-send'; deviceId: string; ingressInterfaceId: string; requesterMac: string; replyMac: string; targetIp: string }
  | { kind: 'frame-arrive'; deviceId: string; interfaceId: string; connectionId: string | null; frame: PacketFrame; via: 'unicast' | 'flood' | 'broadcast'; floodNote?: string }
  | { kind: 'bridge-decide'; deviceId: string; interfaceId: string; frame: PacketFrame; via: 'unicast' | 'broadcast' }
  | { kind: 'bridge-learn'; deviceId: string; interfaceId: string; frame: PacketFrame; via: 'unicast' | 'broadcast' }
  | { kind: 'bridge-flood'; deviceId: string; interfaceId: string; frame: PacketFrame; via: 'unicast' | 'broadcast'; targetDeviceId: string; targetInterfaceId: string }
  | { kind: 'send'; deviceId: string; interfaceId: string }
  | { kind: 'route-lookup'; deviceId: string }
  | { kind: 'route-matched'; deviceId: string; routeInterfaceId: string; network: string; prefixLength: number }
  | { kind: 'ttl'; deviceId: string; routeInterfaceId: string }
  | { kind: 'firewall-check'; deviceId: string; interfaceId: string }
  | { kind: 'firewall-verdict'; deviceId: string; interfaceId: string }
  | { kind: 'pending-drop'; reason: DropReason; connectionId: string | null; message: string; explanation: string }
  | { kind: 'done' }

interface PendingArp {
  /** Device waiting for the answer. */
  deviceId: string
  /** Interface the answer is used on. */
  interfaceId: string
  targetIp: string
  /** IP address of the sender interface, recorded by the devices that receive the request. */
  senderIp: string
}

/**
 * Runs one packet journey. Create it with a packet from {@link createPacket}
 * and call `step()` until `finished`; every call performs exactly one
 * networking operation and returns the timeline event it produced.
 */
export class PacketSimulation {
  private readonly topology: Topology
  private readonly tableStore = new SimTables()
  private readonly eventLog: SimulationEvent[] = []
  private readonly visited: string[] = []
  private readonly traversedConnections: string[] = []
  private readonly packetValue: Packet
  private readonly planValue: PacketPlan
  private stage: Stage = { kind: 'begin' }
  private pendingArp: PendingArp | null = null
  private seq = 0
  private steps = 0
  private finishedFlag = false
  private outcomeValue: SimulationOutcome | null = null
  private activeLinkId: string | null = null
  private failedLinkId: string | null = null

  constructor(topology: Topology, packet: Packet, plan: PacketPlan, options: PacketSimulationOptions = {}) {
    // A structured clone freezes the network for this run: workspace edits mid-run never change it.
    this.topology = structuredClone(topology)
    this.packetValue = packet
    this.planValue = plan
    this.visited.push(packet.currentDeviceId)
    for (const [deviceId, entries] of Object.entries(options.prewarmArp ?? {})) {
      for (const entry of entries) this.tableStore.arpLearn(deviceId, { ...entry, learnedVia: 'arp-reply' })
    }
  }

  /* ----- state for the store and the UI ----- */

  get packet(): Packet {
    return this.packetValue
  }

  get events(): readonly SimulationEvent[] {
    return this.eventLog
  }

  get tables(): SimulationTables {
    return this.tableStore.snapshot()
  }

  get visitedDeviceIds(): readonly string[] {
    return this.visited
  }

  get traversedConnectionIds(): readonly string[] {
    return this.traversedConnections
  }

  get activeConnectionId(): string | null {
    return this.activeLinkId
  }

  get failedConnectionId(): string | null {
    return this.failedLinkId
  }

  get outcome(): SimulationOutcome | null {
    return this.outcomeValue
  }

  get finished(): boolean {
    return this.finishedFlag
  }

  get plan(): PacketPlan {
    return this.planValue
  }

  /**
   * Performs the next operation and returns its timeline event, or `null` when
   * the journey has ended.
   */
  step(): SimulationEvent | null {
    if (this.finishedFlag) return null
    this.steps += 1
    if (this.steps > MAX_STEPS) {
      return this.drop('safety-stop', null, 'The simulation stopped after too many steps.', 'Internal guard: the journey did not converge, which points at an unsupported topology shape.')
    }
    const event = this.runStage()
    if (event) this.eventLog.push(event)
    return event
  }

  private runStage(): SimulationEvent {
    const stage = this.stage
    switch (stage.kind) {
      case 'begin':
        return this.stageBegin()
      case 'egress':
        return this.stageEgress()
      case 'gateway':
        return this.stageGateway()
      case 'local-subnet':
        return this.stageLocalSubnet()
      case 'arp':
        return this.stageArp(stage)
      case 'arp-reply-send':
        return this.stageArpReplySend(stage)
      case 'frame-arrive':
        return this.stageFrameArrive(stage)
      case 'bridge-decide':
        return this.stageBridgeDecide(stage)
      case 'bridge-learn':
        return this.decideForward(stage.deviceId, stage.interfaceId, stage.frame, stage.via)
      case 'bridge-flood':
        return this.stageBridgeFlood(stage)
      case 'send':
        return this.stageSend(stage)
      case 'route-lookup':
        return this.stageRouteLookup(stage)
      case 'route-matched':
        return this.stageRouteMatched(stage)
      case 'ttl':
        return this.stageTtl(stage)
      case 'firewall-check':
        return this.stageFirewallCheck(stage)
      case 'firewall-verdict':
        return this.stageFirewallVerdict(stage)
      case 'pending-drop':
        return this.drop(stage.reason, stage.connectionId, stage.message, stage.explanation)
      case 'done':
        return this.dropGuard()
    }
  }

  /* ----- origin: creation and egress selection ----- */

  private stageBegin(): SimulationEvent {
    const source = this.device(this.packetValue.sourceDeviceId)
    const destination = this.device(this.packetValue.destinationDeviceId)
    this.stage = { kind: 'egress' }
    return this.emit({
      kind: 'packet-created',
      layer: 3,
      deviceId: this.packetValue.currentDeviceId,
      interfaceId: this.packetValue.currentInterfaceId ?? undefined,
      title: 'Packet created',
      description: `${source?.name ?? 'The source'} builds a ${protocolName(this.packetValue.protocol)} packet for ${destination?.name ?? 'the destination'} and hands it to its IP stack.`,
      details: [
        { label: 'Packet ID', value: this.packetValue.id },
        { label: 'Protocol', value: protocolName(this.packetValue.protocol) },
        { label: 'Source IP', value: this.packetValue.sourceIp },
        { label: 'Destination IP', value: this.packetValue.destinationIp },
        { label: 'TTL', value: String(this.packetValue.ttl) },
      ],
    })
  }

  private stageEgress(): SimulationEvent {
    const networkInterface = this.iface(this.packetValue.currentDeviceId, this.planValue.sourceInterfaceId)
    this.stage = this.planValue.localDelivery ? { kind: 'local-subnet' } : { kind: 'gateway' }
    return this.emit({
      kind: 'egress-selected',
      layer: 3,
      deviceId: this.packetValue.currentDeviceId,
      interfaceId: this.planValue.sourceInterfaceId,
      title: 'Egress interface selected',
      description: `The IP stack compares the destination address with every local subnet and picks ${networkInterface?.name ?? this.planValue.sourceInterfaceId} as the outgoing interface.`,
      details: [
        { label: 'Interface', value: networkInterface?.name ?? this.planValue.sourceInterfaceId },
        { label: 'Source IP', value: this.packetValue.sourceIp },
        { label: 'Destination IP', value: this.packetValue.destinationIp },
      ],
    })
  }

  private stageGateway(): SimulationEvent {
    this.stage = { kind: 'arp', phase: 'check', deviceId: this.packetValue.currentDeviceId, interfaceId: this.planValue.sourceInterfaceId, targetIp: this.planValue.arpTargetIp }
    return this.emit({
      kind: 'gateway-selected',
      layer: 3,
      deviceId: this.packetValue.currentDeviceId,
      interfaceId: this.planValue.sourceInterfaceId,
      title: 'Default gateway selected',
      description: `${this.packetValue.destinationIp} is outside the local subnet, so the host addresses the frame to its default gateway ${this.planValue.gatewayIp ?? '?'} and lets the router continue the journey.`,
      details: [
        { label: 'Default gateway', value: this.planValue.gatewayIp ?? '?' },
        { label: 'Destination IP', value: this.packetValue.destinationIp },
        { label: 'Destination MAC', value: 'resolved with ARP next' },
      ],
    })
  }

  private stageLocalSubnet(): SimulationEvent {
    this.stage = { kind: 'arp', phase: 'check', deviceId: this.packetValue.currentDeviceId, interfaceId: this.planValue.sourceInterfaceId, targetIp: this.planValue.arpTargetIp }
    return this.emit({
      kind: 'local-subnet',
      layer: 3,
      deviceId: this.packetValue.currentDeviceId,
      interfaceId: this.planValue.sourceInterfaceId,
      title: 'Destination is local',
      description: `${this.packetValue.destinationIp} is inside the local subnet, so the frame is addressed directly to the destination. No router is needed.`,
      details: [
        { label: 'Destination IP', value: this.packetValue.destinationIp },
        { label: 'Delivery', value: 'direct on the local subnet' },
      ],
    })
  }

  /* ----- ARP resolution ----- */

  private stageArp(stage: Extract<Stage, { kind: 'arp' }>): SimulationEvent {
    if (stage.phase === 'check') {
      const cached = this.tableStore.arpLookup(stage.deviceId, stage.targetIp)
      this.stage = { ...stage, phase: 'evaluate' }
      return this.emit({
        kind: 'arp-cache-check',
        layer: 2,
        deviceId: stage.deviceId,
        interfaceId: stage.interfaceId,
        title: 'ARP cache checked',
        description: cached
          ? `Before spending a round trip, ${this.deviceName(stage.deviceId)} checks its ARP cache for ${stage.targetIp} and finds an entry.`
          : `Before anything is sent, ${this.deviceName(stage.deviceId)} checks its ARP cache for ${stage.targetIp} and finds no entry.`,
        details: [
          { label: 'Lookup', value: `${this.deviceName(stage.deviceId)} → ${stage.targetIp}` },
          { label: 'Result', value: cached ? 'entry found' : 'no entry' },
          { label: 'Cache entries', value: String(this.tableStore.snapshot().arp[stage.deviceId]?.length ?? 0) },
        ],
      })
    }
    if (stage.phase === 'evaluate') {
      const cached = this.tableStore.arpLookup(stage.deviceId, stage.targetIp)
      if (cached) {
        this.applyFrameAddress(stage.deviceId, stage.interfaceId, cached.mac)
        this.stage = { kind: 'send', deviceId: stage.deviceId, interfaceId: stage.interfaceId }
        return this.emit({
          kind: 'arp-cache-hit',
          layer: 2,
          deviceId: stage.deviceId,
          interfaceId: stage.interfaceId,
          title: 'ARP cache hit',
          description: `${stage.targetIp} resolves to ${cached.mac} without any network traffic. The frame can be addressed immediately.`,
          details: [
            { label: 'IP address', value: stage.targetIp },
            { label: 'MAC address', value: cached.mac },
            { label: 'Learned via', value: cached.learnedVia },
          ],
        })
      }
      this.stage = { ...stage, phase: 'request' }
      return this.emit({
        kind: 'arp-cache-miss',
        layer: 2,
        deviceId: stage.deviceId,
        interfaceId: stage.interfaceId,
        title: 'ARP cache miss',
        description: `Nobody on ${this.deviceName(stage.deviceId)} knows the MAC address for ${stage.targetIp} yet. An ARP request has to be broadcast first.`,
        details: [
          { label: 'IP address', value: stage.targetIp },
          { label: 'Next step', value: 'ARP request' },
        ],
      })
    }

    // phase === 'request'
    const owner = findIpOwner(this.topology, stage.targetIp)
    // The address belongs to the resolving device itself: no wire traffic is needed.
    if (owner && owner.device.id === stage.deviceId && owner.ready) {
      this.applyFrameAddress(stage.deviceId, stage.interfaceId, owner.mac ?? '')
      this.stage = { kind: 'send', deviceId: stage.deviceId, interfaceId: stage.interfaceId }
      return this.emit({
        kind: 'arp-resolved',
        layer: 2,
        deviceId: stage.deviceId,
        interfaceId: stage.interfaceId,
        title: 'ARP resolved locally',
        description: `${stage.targetIp} belongs to ${this.deviceName(stage.deviceId)} itself, so the address is used directly without sending an ARP request.`,
        details: [
          { label: 'IP address', value: stage.targetIp },
          { label: 'MAC address', value: owner.mac ?? '?' },
          { label: 'Traffic', value: 'none — local address' },
        ],
      })
    }
    const target = this.resolveArpTarget(stage.deviceId, stage.targetIp)
    if (!target) {
      return this.drop('arp-failed', null, `No device answered the ARP request for ${stage.targetIp}.`, 'No reachable device inside this broadcast domain owns the address, or the owning interface is down. The frame cannot be addressed.')
    }
    this.pendingArp = { deviceId: stage.deviceId, interfaceId: stage.interfaceId, targetIp: stage.targetIp, senderIp: this.interfaceIp(stage.deviceId, stage.interfaceId) }
    const frame: PacketFrame = { sourceMac: this.egressMac(stage.deviceId, stage.interfaceId), destinationMac: BROADCAST_MAC }
    const peer = neighborVia(this.topology, stage.deviceId, stage.interfaceId)
    this.stage = {
      kind: 'frame-arrive',
      deviceId: peer?.device.id ?? stage.deviceId,
      interfaceId: peer?.interface.id ?? stage.interfaceId,
      connectionId: peer?.connection.id ?? null,
      frame,
      via: 'broadcast',
    }
    return this.emit({
      kind: 'arp-request',
      layer: 2,
      deviceId: stage.deviceId,
      interfaceId: stage.interfaceId,
      connectionId: peer?.connection.id,
      title: 'ARP request',
      description: `${this.deviceName(stage.deviceId)} broadcasts "Who has ${stage.targetIp}?". The frame carries no IP routing; every device in the broadcast domain receives a copy.`,
      details: [
        { label: 'Sender', value: `${this.deviceName(stage.deviceId)} · ${frame.sourceMac}` },
        { label: 'Question', value: `Who has ${stage.targetIp}?` },
        { label: 'Destination MAC', value: BROADCAST_MAC },
        { label: 'Frame', value: 'broadcast' },
      ],
    })
  }

  private stageArpReplySend(stage: Extract<Stage, { kind: 'arp-reply-send' }>): SimulationEvent {
    const peer = neighborVia(this.topology, stage.deviceId, stage.ingressInterfaceId)
    this.stage = {
      kind: 'frame-arrive',
      deviceId: peer?.device.id ?? stage.deviceId,
      interfaceId: peer?.interface.id ?? stage.ingressInterfaceId,
      connectionId: peer?.connection.id ?? null,
      frame: { sourceMac: stage.replyMac, destinationMac: stage.requesterMac },
      via: 'unicast',
    }
    return this.emit({
      kind: 'arp-reply',
      layer: 2,
      deviceId: stage.deviceId,
      interfaceId: stage.ingressInterfaceId,
      connectionId: peer?.connection.id,
      title: 'ARP reply',
      description: `${this.deviceName(stage.deviceId)} owns ${stage.targetIp} and answers with a unicast frame: "${stage.targetIp} is at ${stage.replyMac}".`,
      details: [
        { label: 'Answer', value: `${stage.targetIp} → ${stage.replyMac}` },
        { label: 'Reply to', value: stage.requesterMac },
        { label: 'Frame', value: 'unicast' },
      ],
    })
  }

  /* ----- L2 movement and delivery ----- */

  private stageFrameArrive(stage: Extract<Stage, { kind: 'frame-arrive' }>): SimulationEvent {
    const device = this.device(stage.deviceId)
    if (!device) return this.dropGuard()
    if (!this.visited.includes(stage.deviceId)) this.visited.push(stage.deviceId)
    this.packetValue.currentDeviceId = stage.deviceId
    this.packetValue.currentInterfaceId = stage.interfaceId
    if (stage.connectionId) {
      this.activeLinkId = stage.connectionId
      if (!this.traversedConnections.includes(stage.connectionId)) this.traversedConnections.push(stage.connectionId)
    }

    const isBroadcast = stage.frame.destinationMac === BROADCAST_MAC

    // The ARP reply has come back to the device that asked. Checked first: the asker can be a router.
    if (!isBroadcast && this.pendingArp && stage.deviceId === this.pendingArp.deviceId && stage.frame.destinationMac === this.egressMac(stage.deviceId, this.pendingArp.interfaceId)) {
      const answered = this.pendingArp
      this.pendingArp = null
      const entry: ArpEntry = { ip: answered.targetIp, mac: stage.frame.sourceMac, learnedVia: 'arp-reply' }
      this.tableStore.arpLearn(stage.deviceId, entry)
      this.applyFrameAddress(stage.deviceId, answered.interfaceId, entry.mac)
      this.stage = { kind: 'send', deviceId: stage.deviceId, interfaceId: answered.interfaceId }
      return this.emit({
        kind: 'arp-resolved',
        layer: 2,
        deviceId: stage.deviceId,
        interfaceId: stage.interfaceId,
        title: 'ARP resolved',
        description: `${this.deviceName(stage.deviceId)} stores the answer in its ARP cache (${entry.ip} → ${entry.mac}) and can now address the frame.`,
        details: [
          { label: 'ARP cache', value: `${this.deviceName(stage.deviceId)}: ${entry.ip} → ${entry.mac}` },
          { label: 'Learned via', value: 'ARP reply' },
          { label: 'Frame destination MAC', value: entry.mac },
        ],
      })
    }

    // The IP packet itself arrived at a device that owns the destination address.
    if (!isBroadcast && this.ownsDestination(stage.deviceId)) {
      return this.deliver(stage.deviceId, stage.interfaceId, stage.connectionId)
    }

    if (deviceRole(device.type) === 'bridge') {
      this.stage = { kind: 'bridge-decide', deviceId: stage.deviceId, interfaceId: stage.interfaceId, frame: stage.frame, via: isBroadcast ? 'broadcast' : 'unicast' }
      return this.emit({
        kind: 'frame-received',
        layer: 2,
        deviceId: stage.deviceId,
        interfaceId: stage.interfaceId,
        connectionId: stage.connectionId ?? undefined,
        title: 'Frame received',
        description: `The frame enters ${device.name} on ${this.ifaceName(stage.deviceId, stage.interfaceId)}. A switch reads the Layer 2 addresses only; the IP packet inside is not touched.`,
        details: [
          { label: 'Ingress port', value: this.ifaceName(stage.deviceId, stage.interfaceId) },
          { label: 'Source MAC', value: stage.frame.sourceMac },
          { label: 'Destination MAC', value: stage.frame.destinationMac ?? '?' },
          { label: 'Frame type', value: isBroadcast ? 'broadcast' : 'unicast' },
        ],
      })
    }

    if (isBroadcast) {
      // The ARP request reached the device that owns the asked address; every other copy is ignored silently.
      const target = this.pendingArp
      const owner = target ? findIpOwner(this.topology, target.targetIp) : null
      if (!target || !owner || owner.device.id !== stage.deviceId || !owner.mac) return this.dropGuard()
      this.tableStore.arpLearn(stage.deviceId, { ip: target.senderIp, mac: stage.frame.sourceMac, learnedVia: 'arp-request' })
      this.stage = { kind: 'arp-reply-send', deviceId: stage.deviceId, ingressInterfaceId: stage.interfaceId, requesterMac: stage.frame.sourceMac, replyMac: owner.mac, targetIp: target.targetIp }
      return this.emit({
        kind: 'frame-received',
        layer: 2,
        deviceId: stage.deviceId,
        interfaceId: stage.interfaceId,
        connectionId: stage.connectionId ?? undefined,
        title: 'ARP request received',
        description: `${device.name} sees the broadcast and recognises its own address in "Who has ${target.targetIp}?". It records the sender in its ARP cache and prepares the reply.`,
        details: [
          { label: 'Question', value: `Who has ${target.targetIp}?` },
          { label: 'Answer', value: `${target.targetIp} is at ${owner.mac}` },
          { label: 'Sender recorded', value: `${target.senderIp} → ${stage.frame.sourceMac}` },
        ],
      })
    }

    if (deviceRole(device.type) === 'routing') {
      const isFirewall = device.type === 'firewall'
      this.stage = isFirewall
        ? { kind: 'firewall-check', deviceId: stage.deviceId, interfaceId: stage.interfaceId }
        : { kind: 'route-lookup', deviceId: stage.deviceId }
      return this.emit({
        kind: 'frame-received',
        layer: 2,
        deviceId: stage.deviceId,
        interfaceId: stage.interfaceId,
        connectionId: stage.connectionId ?? undefined,
        title: 'Frame received',
        description: `The frame's destination MAC matches ${device.name}, so the interface accepts it and hands the IP packet inside to ${isFirewall ? 'the firewall rule engine' : 'the routing process'}.`,
        details: [
          { label: 'Destination MAC', value: stage.frame.destinationMac ?? '?' },
          { label: 'Encapsulated packet', value: `${this.packetValue.sourceIp} → ${this.packetValue.destinationIp}` },
          { label: 'Next step', value: isFirewall ? 'firewall rule evaluation' : 'routing table lookup' },
        ],
      })
    }

    // A unicast frame that no one here owns: the NIC would discard it silently.
    return this.drop('destination-unreachable', stage.connectionId, `The frame reached ${device.name}, but none of its addresses own ${this.packetValue.destinationIp}.`, 'The receiver is not the addressee, so it discards the frame.')
  }

  /* ----- bridges: learning, known unicast, flooding ----- */

  private stageBridgeDecide(stage: Extract<Stage, { kind: 'bridge-decide' }>): SimulationEvent {
    const existing = this.tableStore.macLookup(stage.deviceId, stage.frame.sourceMac)
    if (!existing || existing.interfaceId !== stage.interfaceId) {
      this.tableStore.macLearn(stage.deviceId, { mac: stage.frame.sourceMac, interfaceId: stage.interfaceId })
      this.stage = { kind: 'bridge-learn', deviceId: stage.deviceId, interfaceId: stage.interfaceId, frame: stage.frame, via: stage.via }
      return this.emit({
        kind: 'mac-learned',
        layer: 2,
        deviceId: stage.deviceId,
        interfaceId: stage.interfaceId,
        title: 'MAC address learned',
        description: `${this.deviceName(stage.deviceId)} reads the source address of every frame and notes that ${stage.frame.sourceMac} lives on ${this.ifaceName(stage.deviceId, stage.interfaceId)}. Future frames for this address leave through this port instead of being flooded.`,
        details: [
          { label: 'MAC table', value: `${this.deviceName(stage.deviceId)}: ${stage.frame.sourceMac} → ${this.ifaceName(stage.deviceId, stage.interfaceId)}` },
          { label: 'Learned from', value: 'source address of the incoming frame' },
        ],
      })
    }
    return this.decideForward(stage.deviceId, stage.interfaceId, stage.frame, stage.via)
  }

  private decideForward(deviceId: string, interfaceId: string, frame: PacketFrame, via: 'unicast' | 'broadcast'): SimulationEvent {
    const isBroadcast = via === 'broadcast'
    const entry = isBroadcast ? null : this.tableStore.macLookup(deviceId, frame.destinationMac ?? '')
    const knownPeer = entry ? neighborVia(this.topology, deviceId, entry.interfaceId) : null
    if (!isBroadcast && entry && knownPeer) {
      // Known unicast: the table has the port, the frame leaves through exactly this one link.
      this.stage = { kind: 'frame-arrive', deviceId: knownPeer.device.id, interfaceId: knownPeer.interface.id, connectionId: knownPeer.connection.id, frame, via: 'unicast' }
      this.activeLinkId = knownPeer.connection.id
      return this.emit({
        kind: 'frame-forwarded',
        layer: 2,
        deviceId,
        interfaceId: entry.interfaceId,
        connectionId: knownPeer.connection.id,
        title: 'Frame forwarded',
        description: `Known unicast: the MAC table says ${frame.destinationMac} is reachable through ${this.ifaceName(deviceId, entry.interfaceId)}, so the frame leaves through exactly this port.`,
        details: [
          { label: 'MAC table hit', value: `${frame.destinationMac} → ${this.ifaceName(deviceId, entry.interfaceId)}` },
          { label: 'Forwarding', value: 'known unicast — one port only' },
        ],
      })
    }
    const chosen = isBroadcast
      ? this.pendingArp
        ? this.resolveArpTarget(deviceId, this.pendingArp.targetIp)
        : null
      : this.deviceByMac(frame.destinationMac ?? '')
    const ports = this.floodPorts(deviceId, interfaceId)

    if (!chosen) {
      if (isBroadcast) {
        // Defensive: the engine only floods a broadcast when it knows who answers.
        return this.drop('destination-unreachable', null, 'No device in this segment answers the broadcast.', 'The broadcast found no owner for the requested address.')
      }
      this.stage = { kind: 'pending-drop', reason: 'destination-unreachable', connectionId: null, message: `${frame.destinationMac ?? '?'} is unknown in this segment: the flooded copies found no receiver.`, explanation: 'Unknown unicast flooding found no device with this MAC address.' }
      return this.emit({
        kind: 'mac-table-miss',
        layer: 2,
        deviceId,
        interfaceId,
        title: 'MAC table miss',
        description: `The MAC table has no entry for ${frame.destinationMac ?? '?'}. Without an entry a switch cannot choose a port and must flood the frame.`,
        details: [
          { label: 'MAC address', value: frame.destinationMac ?? '?' },
          { label: 'Table entries', value: String(this.tableStore.snapshot().mac[deviceId]?.length ?? 0) },
          { label: 'Next step', value: 'unknown unicast flooding' },
        ],
      })
    }

    if (isBroadcast && chosen.deviceId === deviceId) {
      // The bridge itself owns the asked address (management traffic): no flooding needed.
      const targetIp = this.pendingArp?.targetIp ?? ''
      const owner = targetIp ? findIpOwner(this.topology, targetIp) : null
      if (!this.pendingArp || !owner || !owner.mac) return this.dropGuard()
      this.tableStore.arpLearn(deviceId, { ip: this.pendingArp.senderIp, mac: frame.sourceMac, learnedVia: 'arp-request' })
      this.stage = { kind: 'arp-reply-send', deviceId, ingressInterfaceId: interfaceId, requesterMac: frame.sourceMac, replyMac: owner.mac, targetIp: this.pendingArp.targetIp }
      return this.emit({
        kind: 'frame-received',
        layer: 2,
        deviceId,
        interfaceId,
        title: 'ARP request received',
        description: `${this.deviceName(deviceId)} sees the broadcast and recognises its own address in "Who has ${targetIp}?". It records the sender in its ARP cache and prepares the reply.`,
        details: [
          { label: 'Question', value: `Who has ${targetIp}?` },
          { label: 'Answer', value: `${targetIp} is at ${owner.mac}` },
          { label: 'Sender recorded', value: `${this.pendingArp.senderIp} → ${frame.sourceMac}` },
        ],
      })
    }

    if (isBroadcast) {
      // Broadcast: this flood event already carries the copies to the answering device.
      const path = l2Path(this.topology, deviceId, chosen.deviceId)
      if (!path) {
        return this.drop('destination-unreachable', null, 'No copy of the broadcast frame found its receiver.', 'The broadcast could not reach the owner of the requested address inside this segment.')
      }
      const last = path[path.length - 1]
      for (const connection of path) {
        if (!this.traversedConnections.includes(connection.id)) this.traversedConnections.push(connection.id)
      }
      this.activeLinkId = last?.id ?? this.activeConnectionId
      this.stage = {
        kind: 'frame-arrive',
        deviceId: chosen.deviceId,
        interfaceId: chosen.interfaceId,
        connectionId: last?.id ?? null,
        frame,
        via: 'broadcast',
        floodNote: 'received a copy of the flooded broadcast',
      }
      return this.emit({
        kind: 'frame-flooded',
        layer: 2,
        deviceId,
        interfaceId,
        title: 'Broadcast flooded',
        description: 'Broadcast frames are always copied out of every other port, so the ARP request reaches the whole local segment.',
        details: [
          { label: 'Copied to ports', value: ports.map((port) => this.ifaceName(deviceId, port)).join(', ') || '(no other port)' },
          { label: 'Frame', value: 'broadcast' },
        ],
      })
    }

    this.stage = { kind: 'bridge-flood', deviceId, interfaceId, frame, via, targetDeviceId: chosen.deviceId, targetInterfaceId: chosen.interfaceId }
    return this.emit({
      kind: 'mac-table-miss',
      layer: 2,
      deviceId,
      interfaceId,
      title: 'MAC table miss',
      description: `The MAC table has no entry for ${frame.destinationMac ?? '?'}. Without an entry a switch cannot choose a port and must flood the frame.`,
      details: [
        { label: 'MAC address', value: frame.destinationMac ?? '?' },
        { label: 'Table entries', value: String(this.tableStore.snapshot().mac[deviceId]?.length ?? 0) },
        { label: 'Next step', value: 'unknown unicast flooding' },
      ],
    })
  }


  private stageBridgeFlood(stage: Extract<Stage, { kind: 'bridge-flood' }>): SimulationEvent {
    const path = l2Path(this.topology, stage.deviceId, stage.targetDeviceId)
    if (!path) {
      return this.drop('destination-unreachable', null, 'No copy of the flooded frame found its receiver.', 'The flooded copies could not reach the destination inside this segment.')
    }
    const last = path[path.length - 1]
    for (const connection of path) {
      if (!this.traversedConnections.includes(connection.id)) this.traversedConnections.push(connection.id)
    }
    this.stage = {
      kind: 'frame-arrive',
      deviceId: stage.targetDeviceId,
      interfaceId: stage.targetInterfaceId,
      connectionId: last?.id ?? null,
      frame: stage.frame,
      via: stage.via === 'broadcast' ? 'broadcast' : 'flood',
      floodNote: 'received a copy of the flooded frame',
    }
    return this.emit({
      kind: 'frame-flooded',
      layer: 2,
      deviceId: stage.deviceId,
      interfaceId: stage.interfaceId,
      title: stage.via === 'broadcast' ? 'Broadcast flooded' : 'Frame flooded',
      description:
        stage.via === 'broadcast'
          ? 'The broadcast copy travels through every bridge of the segment. The device that owns the asked address will answer; the others discard their copies silently.'
          : 'The unknown-unicast copies travel through the segment. The device whose MAC matches keeps its copy; every other receiver discards it.',
      details: [
        { label: 'Copied to ports', value: this.floodPorts(stage.deviceId, stage.interfaceId).map((port) => this.ifaceName(stage.deviceId, port)).join(', ') || '(no other port)' },
        { label: 'Receiver', value: this.deviceName(stage.targetDeviceId) },
        { label: 'VLAN', value: 'default VLAN (VLANs arrive in Phase 6)' },
      ],
    })
  }

  /* ----- hosts and routers: sending the IP packet ----- */

  private stageSend(stage: Extract<Stage, { kind: 'send' }>): SimulationEvent {
    if (!linkReady(this.topology, stage.deviceId, stage.interfaceId)) {
      const peer = neighborVia(this.topology, stage.deviceId, stage.interfaceId)
      return this.drop('link-down', peer?.connection.id ?? null, `The link on ${this.ifaceName(stage.deviceId, stage.interfaceId)} is down, so the frame cannot leave.`, 'The connection is down or the peer port is not up. Check devices, ports and cables in the Network Workspace.')
    }
    const peer = neighborVia(this.topology, stage.deviceId, stage.interfaceId)
    if (!peer) {
      return this.drop('link-down', null, `${this.deviceName(stage.deviceId)} has no link on ${this.ifaceName(stage.deviceId, stage.interfaceId)}.`, 'The egress interface has no connection attached.')
    }
    this.packetValue.status = 'in-transit'
    this.packetValue.hopCount += 1
    const frame: PacketFrame = { sourceMac: this.egressMac(stage.deviceId, stage.interfaceId), destinationMac: this.packetValue.frame?.destinationMac ?? null }
    this.packetValue.frame = frame
    this.activeLinkId = peer.connection.id
    if (!this.traversedConnections.includes(peer.connection.id)) this.traversedConnections.push(peer.connection.id)
    this.stage = { kind: 'frame-arrive', deviceId: peer.device.id, interfaceId: peer.interface.id, connectionId: peer.connection.id, frame, via: 'unicast' }
    return this.emit({
      kind: 'frame-forwarded',
      layer: 2,
      deviceId: stage.deviceId,
      interfaceId: stage.interfaceId,
      connectionId: peer.connection.id,
      title: 'Frame forwarded',
      description: `The frame is placed on the link toward ${peer.device.name} with destination MAC ${frame.destinationMac ?? '?'}.`,
      details: [
        { label: 'Egress interface', value: this.ifaceName(stage.deviceId, stage.interfaceId) },
        { label: 'Destination MAC', value: frame.destinationMac ?? '?' },
        { label: 'Link type', value: peer.connection.type },
      ],
    })
  }

  /* ----- routing ----- */

  private stageRouteLookup(stage: Extract<Stage, { kind: 'route-lookup' }>): SimulationEvent {
    const routes = connectedRoutes(this.topology, stage.deviceId)
    const match = longestPrefixMatch(routes, this.packetValue.destinationIp)
    if (!match) {
      this.stage = {
        kind: 'pending-drop',
        reason: 'no-route',
        connectionId: null,
        message: `${this.deviceName(stage.deviceId)} has no route to ${this.packetValue.destinationIp}.`,
        explanation: 'The destination network is not directly connected, and NETSIM has no static routes yet (they arrive in Phase 6).',
      }
      return this.emit({
        kind: 'route-missing',
        layer: 3,
        deviceId: stage.deviceId,
        title: 'No matching route',
        description: `No route in the table of ${this.deviceName(stage.deviceId)} covers ${this.packetValue.destinationIp}. A router never guesses: without a route the packet is dropped.`,
        details: [
          { label: 'Destination IP', value: this.packetValue.destinationIp },
          { label: 'Routes examined', value: String(routes.length) },
          { label: 'Static routes', value: 'not configured in this phase (Phase 6)' },
        ],
      })
    }
    this.stage = { kind: 'route-matched', deviceId: stage.deviceId, routeInterfaceId: match.interfaceId, network: match.network, prefixLength: match.prefixLength }
    return this.emit({
      kind: 'route-lookup',
      layer: 3,
      deviceId: stage.deviceId,
      title: 'Routing table checked',
      description: `${this.deviceName(stage.deviceId)} compares the destination IP with every route in its table and keeps the most specific match (longest prefix).`,
      details: [
        { label: 'Destination IP', value: this.packetValue.destinationIp },
        { label: 'Routes examined', value: String(routes.length) },
        { label: 'Table', value: 'connected routes (static routes arrive in Phase 6)' },
      ],
    })
  }

  private stageRouteMatched(stage: Extract<Stage, { kind: 'route-matched' }>): SimulationEvent {
    this.stage = { kind: 'ttl', deviceId: stage.deviceId, routeInterfaceId: stage.routeInterfaceId }
    return this.emit({
      kind: 'route-matched',
      layer: 3,
      deviceId: stage.deviceId,
      interfaceId: stage.routeInterfaceId,
      title: 'Route matched',
      description: `${this.packetValue.destinationIp} belongs to the connected network ${stage.network}/${stage.prefixLength}, reachable through ${this.ifaceName(stage.deviceId, stage.routeInterfaceId)}.`,
      details: [
        { label: 'Network', value: `${stage.network}/${stage.prefixLength}` },
        { label: 'Interface', value: this.ifaceName(stage.deviceId, stage.routeInterfaceId) },
        { label: 'Route type', value: 'directly connected' },
      ],
    })
  }

  private stageTtl(stage: Extract<Stage, { kind: 'ttl' }>): SimulationEvent {
    const nextTtl = this.packetValue.ttl - 1
    if (nextTtl <= 0) {
      return this.drop('ttl-expired', null, `TTL expired: the packet arrived with TTL ${this.packetValue.ttl}, and forwarding through ${this.deviceName(stage.deviceId)} would drop it to 0.`, 'Every router decrements TTL by one; at zero the packet is discarded so it can never loop forever.')
    }
    this.packetValue.ttl = nextTtl
    this.stage = { kind: 'arp', phase: 'check', deviceId: stage.deviceId, interfaceId: stage.routeInterfaceId, targetIp: this.packetValue.destinationIp }
    return this.emit({
      kind: 'ttl-decremented',
      layer: 3,
      deviceId: stage.deviceId,
      interfaceId: stage.routeInterfaceId,
      title: 'TTL decremented',
      description: `Forwarding through a router costs one TTL step: ${this.packetValue.ttl + 1} → ${this.packetValue.ttl}. At zero the packet would be discarded.`,
      details: [
        { label: 'TTL before', value: String(this.packetValue.ttl + 1) },
        { label: 'TTL after', value: String(this.packetValue.ttl) },
        { label: 'Forwarded via', value: this.ifaceName(stage.deviceId, stage.routeInterfaceId) },
      ],
    })
  }

  /* ----- firewall (Phase 5) ----- */

  private stageFirewallCheck(stage: Extract<Stage, { kind: 'firewall-check' }>): SimulationEvent {
    const device = this.device(stage.deviceId)
    const summary = summarizeFirewall(device?.config.firewall)
    this.stage = { kind: 'firewall-verdict', deviceId: stage.deviceId, interfaceId: stage.interfaceId }
    return this.emit({
      kind: 'firewall-check',
      layer: 3,
      deviceId: stage.deviceId,
      interfaceId: stage.interfaceId,
      title: 'Firewall rules checked',
      description: `${this.deviceName(stage.deviceId)} reads its rule list from the top: the first enabled rule that matches the source network, the destination network and the protocol decides what happens to the packet.`,
      details: [
        { label: 'Rules', value: `${summary.rules} (${summary.enabledRules} enabled)` },
        { label: 'Default policy', value: summary.defaultAction },
        { label: 'Packet', value: `${this.packetValue.sourceIp} → ${this.packetValue.destinationIp} · ${protocolName(this.packetValue.protocol)}` },
      ],
    })
  }

  private stageFirewallVerdict(stage: Extract<Stage, { kind: 'firewall-verdict' }>): SimulationEvent {
    const device = this.device(stage.deviceId)
    const verdict = evaluateFirewall(device?.config.firewall, {
      sourceIp: this.packetValue.sourceIp,
      destinationIp: this.packetValue.destinationIp,
      protocol: this.packetValue.protocol,
    })
    const matched = verdict.matchedRule ? firewallRuleLabel(verdict.matchedRule) : 'default policy'
    if (verdict.action === 'allow') {
      this.stage = { kind: 'route-lookup', deviceId: stage.deviceId }
      return this.emit({
        kind: 'firewall-allowed',
        layer: 3,
        deviceId: stage.deviceId,
        interfaceId: stage.interfaceId,
        title: 'Packet allowed',
        description: `The firewall allows the packet to continue. ${verdict.reason}`,
        details: [
          { label: 'Verdict', value: 'allow' },
          { label: 'Decided by', value: matched },
          { label: 'Next step', value: 'routing table lookup' },
        ],
      })
    }
    this.stage = {
      kind: 'pending-drop',
      reason: 'firewall-blocked',
      connectionId: this.activeLinkId,
      message: `${this.deviceName(stage.deviceId)} blocked the packet. ${verdict.reason}`,
      explanation: 'A firewall enforces the rule list it was configured with; blocked packets never reach the routing table.',
    }
    return this.emit({
      kind: 'firewall-blocked',
      layer: 3,
      deviceId: stage.deviceId,
      interfaceId: stage.interfaceId,
      title: 'Packet blocked',
      description: `The firewall blocks the packet. ${verdict.reason}`,
      details: [
        { label: 'Verdict', value: 'block' },
        { label: 'Decided by', value: matched },
        { label: 'Next step', value: 'none — the packet is discarded' },
      ],
    })
  }

  /* ----- helpers ----- */

  private emit(input: Omit<SimulationEvent, 'id' | 'seq'>): SimulationEvent {
    this.seq += 1
    return { ...input, id: createId('evt'), seq: this.seq }
  }

  /** Ends the run and returns the terminal drop event. */
  private drop(reason: DropReason, connectionId: string | null, message: string, explanation: string): SimulationEvent {
    this.finishedFlag = true
    this.stage = { kind: 'done' }
    this.packetValue.status = 'dropped'
    if (connectionId) this.failedLinkId = connectionId
    this.outcomeValue = { kind: 'dropped', reason, message }
    return this.emit({
      kind: 'packet-dropped',
      layer: 3,
      deviceId: this.packetValue.currentDeviceId,
      interfaceId: this.packetValue.currentInterfaceId ?? undefined,
      connectionId: connectionId ?? undefined,
      title: 'Packet dropped',
      description: message,
      details: [
        { label: 'Reason', value: reason },
        { label: 'Why', value: explanation },
        { label: 'Device', value: this.deviceName(this.packetValue.currentDeviceId) },
      ],
    })
  }

  private dropGuard(): SimulationEvent {
    return this.drop('safety-stop', this.failedLinkId, 'The journey reached a state the engine could not continue.', 'Internal guard: this indicates an unsupported topology shape, not a networking verdict.')
  }

  private deliver(deviceId: string, interfaceId: string, connectionId: string | null): SimulationEvent {
    this.finishedFlag = true
    this.stage = { kind: 'done' }
    this.packetValue.status = 'delivered'
    this.packetValue.currentDeviceId = deviceId
    this.packetValue.currentInterfaceId = interfaceId
    this.outcomeValue = { kind: 'delivered', hops: this.packetValue.hopCount }
    const scope = this.planValue.destinationScope
    return this.emit({
      kind: 'packet-delivered',
      layer: 3,
      deviceId,
      interfaceId,
      connectionId: connectionId ?? undefined,
      title: 'Packet delivered',
      description: `${this.deviceName(deviceId)} owns ${this.packetValue.destinationIp} and the frame was addressed to it, so the IP packet is accepted and handed to the ${protocolName(this.packetValue.protocol)} handler. Delivery complete.`,
      details: [
        { label: 'Delivered to', value: `${this.deviceName(deviceId)} · ${scope === 'management' ? 'Management' : this.ifaceName(deviceId, scope)}` },
        { label: 'TTL remaining', value: String(this.packetValue.ttl) },
        { label: 'L2 hops', value: String(this.packetValue.hopCount) },
      ],
    })
  }

  /** `true` when `deviceId` owns the address the packet is sent to. */
  private ownsDestination(deviceId: string): boolean {
    const owner = findIpOwner(this.topology, this.packetValue.destinationIp)
    return owner !== null && owner.device.id === deviceId
  }

  private applyFrameAddress(deviceId: string, interfaceId: string, destinationMac: string): void {
    this.packetValue.frame = { sourceMac: this.egressMac(deviceId, interfaceId), destinationMac }
    this.packetValue.currentDeviceId = deviceId
    this.packetValue.currentInterfaceId = interfaceId
  }

  private egressMac(deviceId: string, interfaceId: string): string {
    return this.iface(deviceId, interfaceId)?.macAddress ?? BROADCAST_MAC
  }

  private iface(deviceId: string, interfaceId: string): DeviceInterface | undefined {
    return findInterface(findDevice(this.topology, deviceId), interfaceId)
  }

  private interfaceIp(deviceId: string, interfaceId: string): string {
    const device = findDevice(this.topology, deviceId)
    return device?.config.interfaces[interfaceId]?.ipv4Address?.trim() ?? this.packetValue.sourceIp
  }

  private ifaceName(deviceId: string, interfaceId: string): string {
    return this.iface(deviceId, interfaceId)?.name ?? interfaceId
  }

  private deviceName(deviceId: string): string {
    return this.device(deviceId)?.name ?? deviceId
  }

  private device(deviceId: string): Device | undefined {
    return findDevice(this.topology, deviceId)
  }

  private deviceByMac(mac: string): { deviceId: string; interfaceId: string } | null {
    if (!mac) return null
    const needle = mac.toLowerCase()
    for (const device of this.topology.devices) {
      for (const networkInterface of device.interfaces) {
        if (networkInterface.macAddress.toLowerCase() === needle) return { deviceId: device.id, interfaceId: networkInterface.id }
      }
    }
    return null
  }

  private floodPorts(deviceId: string, ingressInterfaceId: string): string[] {
    const device = this.device(deviceId)
    if (!device) return []
    return device.interfaces
      .filter((candidate) => candidate.status === 'up' && candidate.id !== ingressInterfaceId)
      .map((candidate) => candidate.id)
  }

  /** Finds who must answer an ARP request for `ip`, inside the requester's broadcast domain. */
  private resolveArpTarget(requesterDeviceId: string, ip: string): { deviceId: string; interfaceId: string; mac: string } | null {
    const owner = findIpOwner(this.topology, ip)
    if (!owner || !owner.ready || !owner.mac) return null
    const domain = broadcastDomain(this.topology, requesterDeviceId)
    const attachedInterface = domain.endpoints.get(owner.device.id) ?? domain.bridgePorts.get(owner.device.id)
    if (attachedInterface === undefined) return null
    if (owner.scope === 'management') {
      return { deviceId: owner.device.id, interfaceId: attachedInterface, mac: owner.mac }
    }
    if (owner.scope !== attachedInterface) return null
    return { deviceId: owner.device.id, interfaceId: attachedInterface, mac: owner.mac }
  }
}

function firewallRuleLabel(rule: { action: string; protocol: string; sourceNetwork: string; destinationNetwork: string; description?: string }): string {
  const base = `${rule.action} ${rule.protocol} ${rule.sourceNetwork} → ${rule.destinationNetwork}`
  return rule.description ? `${base} ("${rule.description}")` : base
}

function protocolName(protocol: PacketProtocol): string {
  return protocol === 'icmp' ? 'ICMP' : protocol === 'tcp' ? 'TCP' : 'UDP'
}

/** Devices that can send a packet right now: online, with an up interface carrying a valid address and mask. */
export function eligibleSources(topology: Topology): Device[] {
  return topology.devices.filter((device) => device.status === 'online' && collectSourceInterfaces(device).length > 0)
}

/** Devices a packet can be addressed to right now: online, with at least one configured IPv4 address. */
export function eligibleDestinations(topology: Topology): Device[] {
  return topology.devices.filter((device) => device.status === 'online' && addressCandidates(topology, device.id).length > 0)
}
