import type { Topology } from '../../engine/types'
import type { LogStore } from '../logs/logStore'
import { createPacket, PacketSimulation, type PacketPlan } from './packetEngine'
import {
  PROTOCOL_LABELS,
  SPEED_MS,
  type Packet,
  type PacketRequest,
  type SimulationEvent,
  type SimulationOutcome,
  type SimulationRunStatus,
  type SimulationSpeed,
  type SimulationTables,
} from './packetTypes'
import { createStore, type Store } from '../../lib/store'

/**
 * Playback orchestration for one packet simulation.
 *
 * The networking itself lives in {@link PacketSimulation}; this store only
 * drives it: generate, start, pause, resume, step, restart, clear — plus the
 * speed and the timeline selection. The engine is advanced one operation per
 * step, so automatic playback and manual stepping run through exactly the
 * same code path. The store owns no timers: the page schedules the ticks so
 * the engine stays deterministic and testable.
 */

/** Everything the simulator UI reads. Replaced, never mutated, on every change. */
export interface SimulatorState {
  status: SimulationRunStatus
  packet: Packet | null
  /** The request the packet was generated from; kept for restart. */
  request: PacketRequest | null
  events: SimulationEvent[]
  /** Timeline entry shown in the detail and OSI panels; follows the newest event until the user picks one. */
  selectedEventId: string | null
  visitedDeviceIds: string[]
  traversedConnectionIds: string[]
  activeConnectionId: string | null
  failedConnectionId: string | null
  tables: SimulationTables
  speed: SimulationSpeed
  outcome: SimulationOutcome | null
}

const EMPTY_STATE: SimulatorState = {
  status: 'idle',
  packet: null,
  request: null,
  events: [],
  selectedEventId: null,
  visitedDeviceIds: [],
  traversedConnectionIds: [],
  activeConnectionId: null,
  failedConnectionId: null,
  tables: { arp: {}, mac: {} },
  speed: 'normal',
  outcome: null,
}

export type GenerateResult = { ok: true } | { ok: false; reason: string; message: string }

export class PacketSimulatorStore {
  private readonly store: Store<SimulatorState>
  private simulation: PacketSimulation | null = null
  private plan: PacketPlan | null = null
  private followedEventId: string | null = null
  private deviceNames = new Map<string, string>()
  private readonly logs: LogStore | undefined

  constructor(logs?: LogStore) {
    this.logs = logs
    this.store = createStore<SimulatorState>({ ...EMPTY_STATE })
  }

  getState = (): SimulatorState => this.store.getState()

  subscribe = (listener: () => void): (() => void) => this.store.subscribe(listener)

  /**
   * Validates the request against the live topology and builds a packet from
   * it. The run itself starts later, with `start`, so students can inspect the
   * packet before the first frame is sent.
   */
  generate(topology: Topology, request: PacketRequest): GenerateResult {
    const result = createPacket(topology, request)
    if (!result.ok) {
      this.log('warning', 'Packet not created.', result.message)
      return { ok: false, reason: result.reason, message: result.message }
    }
    const source = topology.devices.find((device) => device.id === request.sourceDeviceId)?.name ?? '?'
    const destination = topology.devices.find((device) => device.id === request.destinationDeviceId)?.name ?? '?'
    this.simulation = null
    this.plan = result.plan
    this.followedEventId = null
    this.commit({
      ...EMPTY_STATE,
      speed: this.getState().speed,
      status: 'ready',
      packet: result.packet,
      request,
    })
    this.log('info', `Prepared a ${PROTOCOL_LABELS[request.protocol]} packet from ${source} to ${destination}.`, `${result.packet.sourceIp} → ${result.packet.destinationIp}, TTL ${result.packet.initialTtl}.`)
    return { ok: true }
  }

  /** Starts automatic playback of a generated packet on the given topology snapshot. */
  start(topology: Topology): boolean {
    if (this.getState().status !== 'ready' || !this.getState().packet || !this.plan) return false
    this.initSimulation(topology)
    this.commit(this.stateFromEngine('running'))
    this.log('info', `Started packet simulation ${this.label()}.`)
    return true
  }

  pause(): boolean {
    if (this.getState().status !== 'running') return false
    this.commit(this.stateFromEngine('paused'))
    return true
  }

  resume(): boolean {
    if (this.getState().status !== 'paused') return false
    this.commit(this.stateFromEngine('running'))
    return true
  }

  /**
   * Performs exactly one engine operation. In `ready` the simulation is
   * started first and paused, so the first click of Step shows the first
   * operation without starting playback.
   */
  stepForward(topology: Topology): boolean {
    const status = this.getState().status
    if (status !== 'running' && status !== 'paused' && status !== 'ready') return false
    let engine = this.simulation
    if (!engine) {
      if (!this.getState().packet || !this.plan) return false
      this.initSimulation(topology)
      engine = this.simulation
      if (!engine) return false
    }
    const event = engine.step()
    if (event) this.logFirewallVerdict(event)
    const finished = engine.finished
    const nextStatus: SimulationRunStatus = finished ? 'finished' : status === 'running' ? 'running' : 'paused'
    this.commit(this.stateFromEngine(nextStatus))
    if (finished) this.logOutcome()
    return true
  }

  /** Replays the same request on a fresh run against the current topology. */
  restart(topology: Topology): boolean {
    const request = this.getState().request
    if (!request) return false
    if (!this.generate(topology, request).ok) return false
    this.initSimulation(topology)
    this.commit(this.stateFromEngine('running'))
    this.log('info', `Restarted packet simulation ${this.label()}.`)
    return true
  }

  /** Back to the empty state: packet, timeline and tables are forgotten. */
  clear(): void {
    if (this.getState().status === 'idle' && !this.simulation) return
    this.simulation = null
    this.plan = null
    this.followedEventId = null
    this.commit({ ...EMPTY_STATE, speed: this.getState().speed })
    this.log('info', 'Cleared the packet simulation.')
  }

  setSpeed(speed: SimulationSpeed): void {
    this.store.setState({ ...this.getState(), speed })
  }

  /** Selects a timeline entry for the detail and OSI panels; `null` follows the newest event again. */
  selectEvent(eventId: string | null): void {
    this.store.setState({ ...this.getState(), selectedEventId: eventId })
  }

  /** Milliseconds between two steps at the current speed. */
  get intervalMs(): number {
    return SPEED_MS[this.getState().speed]
  }

  /* ----- internals ----- */

  private initSimulation(topology: Topology): void {
    const packet = this.getState().packet
    if (!packet || !this.plan) return
    this.deviceNames = new Map(topology.devices.map((device) => [device.id, device.name]))
    this.simulation = new PacketSimulation(topology, structuredClone(packet), this.plan)
    this.followedEventId = null
  }

  private stateFromEngine(status: SimulationRunStatus): SimulatorState {
    const engine = this.simulation
    if (!engine) return this.getState()
    const previous = this.getState()
    const events = [...engine.events]
    const newest = events[events.length - 1]?.id ?? null
    const following = previous.selectedEventId === null || previous.selectedEventId === this.followedEventId
    const selectedEventId = following ? newest : previous.selectedEventId
    this.followedEventId = newest
    return {
      status,
      packet: engine.packet,
      request: previous.request,
      events,
      selectedEventId,
      visitedDeviceIds: [...engine.visitedDeviceIds],
      traversedConnectionIds: [...engine.traversedConnectionIds],
      activeConnectionId: engine.activeConnectionId,
      failedConnectionId: engine.failedConnectionId,
      tables: engine.tables,
      speed: previous.speed,
      outcome: engine.outcome,
    }
  }

  private commit(next: SimulatorState): void {
    this.store.setState(next)
  }

  private label(): string {
    const { packet } = this.getState()
    if (!packet) return 'packet'
    const source = packet.sourceIp
    const destination = packet.destinationIp
    return `${source} → ${destination}`
  }

  /** Records every firewall verdict as a security entry in the activity log. */
  private logFirewallVerdict(event: SimulationEvent): void {
    if (event.kind !== 'firewall-allowed' && event.kind !== 'firewall-blocked') return
    const packet = this.getState().packet
    if (!packet) return
    const name = this.deviceNames.get(event.deviceId) ?? event.deviceId
    const journey = `${packet.sourceIp} → ${packet.destinationIp}`
    const detail = event.details.find((entry) => entry.label === 'Decided by')?.value
    // Security entries carry their own source, so they are filterable in Network Monitoring.
    this.logs?.append({
      channel: 'activity',
      level: event.kind === 'firewall-blocked' ? 'warning' : 'info',
      source: 'firewall',
      message: `Firewall ${name} ${event.kind === 'firewall-blocked' ? 'blocked' : 'allowed'} ${PROTOCOL_LABELS[packet.protocol]} ${journey}.`,
      ...(detail ? { detail } : {}),
    })
  }

  private logOutcome(): void {
    const outcome = this.getState().outcome
    if (!outcome) return
    if (outcome.kind === 'delivered') {
      const destinationId = this.getState().packet?.destinationDeviceId
      const name = destinationId ? (this.deviceNames.get(destinationId) ?? destinationId) : 'the destination'
      this.log('success', `Packet delivered to ${name}.`, `${outcome.hops} frame hop${outcome.hops === 1 ? '' : 's'} on the wire.`)
    } else {
      this.log('warning', 'Packet dropped.', outcome.message)
    }
  }

  private log(level: 'info' | 'success' | 'warning' | 'error', message: string, detail?: string): void {
    this.logs?.append({ channel: 'activity', level, source: 'simulator', message, ...(detail ? { detail } : {}) })
  }
}
