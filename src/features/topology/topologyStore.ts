import { createDemoTopology, DEMO_NETWORK_NAME } from '../../engine/topology/demoTopology'
import { createFirewallScenario, createPacketScenario, FIREWALL_SCENARIO_NAME, SCENARIO_NAME } from '../packets/scenarioTopology'
import { summarizeFirewall } from '../firewall/firewall'
import {
  addConnection,
  addDevice,
  clearInterfaceConfig,
  clearManagementConfig,
  emptyTopology,
  moveDevices,
  removeConnection,
  removeDevice,
  renameDevice,
  setDeviceStatus,
  setInterfaceEnabled,
  updateFirewallConfig,
  updateInterfaceConfig,
  updateManagementConfig,
  type ConfigUpdateResult,
  type PortChoice,
} from '../../engine/topology/operations'
import { describeEndpoint, findDevice, findInterface } from '../../engine/topology/selectors'
import type { Connection, Device, DeviceType, FirewallConfig, InterfaceConfig, ManagementConfig, Point, Topology } from '../../engine/types'
import { createStore, type Store } from '../../lib/store'
import type { SafeStorage } from '../../lib/storage'
import type { LogStore } from '../logs/logStore'
import { loadWorkspace, saveWorkspace, type LoadStatus } from './workspacePersistence'

export const HISTORY_LIMIT = 100

/** Everything the workspace UI reads. Replaced, never mutated, on every change. */
export interface TopologyState {
  topology: Topology
  selectedDeviceId: string | null
  selectedConnectionId: string | null
  /** Earlier topologies, oldest first. */
  past: Topology[]
  /** Topologies undone and available for redo. */
  future: Topology[]
  /** Epoch ms of the last successful save, or `null` when nothing was saved this session. */
  savedAt: number | null
  loadStatus: LoadStatus
}

export type ActionResult = { ok: true } | { ok: false; message: string }

/**
 * Single source of truth for the workspace: devices, connections, selection,
 * positions and undo history. React Flow renders from this state and reports
 * user gestures back through these methods. Each successful edit is saved to
 * localStorage and written to the activity log.
 */
export class TopologyStore {
  private readonly store: Store<TopologyState>
  /** Topology before the drag that is in progress; `null` when no drag is running. */
  private dragBase: Topology | null = null

  private readonly storage: SafeStorage
  private readonly logs: LogStore | undefined

  constructor(storage: SafeStorage, logs?: LogStore) {
    this.storage = storage
    this.logs = logs
    const loaded = loadWorkspace(storage, emptyTopology)
    this.store = createStore<TopologyState>({
      topology: loaded.topology,
      selectedDeviceId: null,
      selectedConnectionId: null,
      past: [],
      future: [],
      savedAt: null,
      loadStatus: loaded.status,
    })
    if (loaded.status === 'restored' || loaded.status === 'recovered') {
      this.log('info', `Restored ${loaded.topology.devices.length} devices and ${loaded.topology.connections.length} connections from this browser.`)
    }
    if (loaded.status === 'recovered') {
      this.log('warning', `${loaded.dropped} invalid items in the saved workspace were skipped.`)
    }
    if (loaded.status === 'corrupt') {
      this.log('warning', 'The saved workspace could not be read and was ignored. Starting with an empty workspace.')
    }
  }

  getState = (): TopologyState => this.store.getState()
  subscribe = (listener: () => void): (() => void) => this.store.subscribe(listener)

  get topology(): Topology {
    return this.getState().topology
  }

  private log(level: 'info' | 'success' | 'warning' | 'error', message: string, detail?: string): void {
    this.logs?.append({ channel: 'activity', level, source: 'topology', message, ...(detail ? { detail } : {}) })
  }

  /** Applies an edit as one undoable step and saves it. */
  private commit(next: Topology, patch: Partial<TopologyState> = {}): void {
    const state = this.getState()
    if (next === state.topology) return
    const past = [...state.past, this.dragBase ?? state.topology].slice(-HISTORY_LIMIT)
    this.dragBase = null
    this.setAndSave({ ...state, ...patch, topology: next, past, future: [] })
  }

  private setAndSave(next: TopologyState): void {
    const saved = this.dragBase === null && saveWorkspace(this.storage, next.topology)
    this.store.setState({ ...next, savedAt: saved ? Date.now() : next.savedAt })
  }

  /* ---------- selection ---------- */

  selectDevice(deviceId: string | null): void {
    const state = this.getState()
    if (deviceId !== null && !findDevice(state.topology, deviceId)) deviceId = null
    if (state.selectedDeviceId === deviceId && (deviceId === null || state.selectedConnectionId === null)) return
    this.store.setState({ ...state, selectedDeviceId: deviceId, selectedConnectionId: deviceId ? null : state.selectedConnectionId })
  }

  selectConnection(connectionId: string | null): void {
    const state = this.getState()
    if (connectionId !== null && !state.topology.connections.some((c) => c.id === connectionId)) connectionId = null
    if (state.selectedConnectionId === connectionId && (connectionId === null || state.selectedDeviceId === null)) return
    this.store.setState({ ...state, selectedConnectionId: connectionId, selectedDeviceId: connectionId ? null : state.selectedDeviceId })
  }

  clearSelection(): void {
    const state = this.getState()
    if (state.selectedDeviceId === null && state.selectedConnectionId === null) return
    this.store.setState({ ...state, selectedDeviceId: null, selectedConnectionId: null })
  }

  /* ---------- devices ---------- */

  addDevice(type: DeviceType, position: Point): Device {
    const { topology, device } = addDevice(this.topology, type, position)
    this.commit(topology, { selectedDeviceId: device.id, selectedConnectionId: null })
    this.log('success', `Added ${device.name}.`, `${device.type} at ${device.position.x}, ${device.position.y}`)
    return device
  }

  deleteDevice(deviceId: string): boolean {
    const device = findDevice(this.topology, deviceId)
    if (!device) return false
    const links = this.topology.connections.filter((c) => c.sourceDeviceId === deviceId || c.destinationDeviceId === deviceId).length
    const state = this.getState()
    this.commit(removeDevice(this.topology, deviceId), {
      selectedDeviceId: state.selectedDeviceId === deviceId ? null : state.selectedDeviceId,
      selectedConnectionId: null,
    })
    this.log('info', `Deleted ${device.name}.`, links > 0 ? `${links} connection${links === 1 ? '' : 's'} removed with it.` : undefined)
    return true
  }

  renameDevice(deviceId: string, name: string): ActionResult {
    const before = findDevice(this.topology, deviceId)
    const result = renameDevice(this.topology, deviceId, name)
    if (!result.ok) return result
    if (before && before.name !== result.name) {
      this.commit(result.topology)
      this.log('info', `Renamed ${before.name} to ${result.name}.`)
    }
    return { ok: true }
  }

  setDeviceStatus(deviceId: string, status: Device['status']): void {
    const device = findDevice(this.topology, deviceId)
    const next = setDeviceStatus(this.topology, deviceId, status)
    if (!device || next === this.topology) return
    this.commit(next)
    this.log('info', `${device.name} is now ${status}.`)
  }

  /* ---------- configuration ---------- */

  setInterfaceEnabled(deviceId: string, interfaceId: string, enabled: boolean): void {
    const device = findDevice(this.topology, deviceId)
    const networkInterface = findInterface(device, interfaceId)
    const next = setInterfaceEnabled(this.topology, deviceId, interfaceId, enabled)
    if (!device || !networkInterface || next === this.topology) return
    this.commit(next)
    this.log('info', `${device.name} · ${networkInterface.name} ${enabled ? 'enabled' : 'disabled'}.`)
  }

  updateInterfaceConfig(deviceId: string, interfaceId: string, config: InterfaceConfig): Exclude<ConfigUpdateResult, { topology: Topology }> | { ok: true } {
    const device = findDevice(this.topology, deviceId)
    const networkInterface = findInterface(device, interfaceId)
    const result = updateInterfaceConfig(this.topology, deviceId, interfaceId, config)
    if (!result.ok) {
      this.log('warning', 'Interface configuration rejected.', result.message)
      return { ok: false, message: result.message, errors: result.errors }
    }
    const prev = device?.config.interfaces[interfaceId]
    const next = findDevice(result.topology, deviceId)?.config.interfaces[interfaceId]
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      this.commit(result.topology)
      if (device && networkInterface) {
        const detail = next?.ipv4Address ? `${next.ipv4Address}${next.subnetMask ? ` / ${next.subnetMask}` : ''}` : undefined
        this.log('success', `Saved configuration for ${device.name} · ${networkInterface.name}.`, detail)
      }
    }
    return { ok: true }
  }

  clearInterfaceConfig(deviceId: string, interfaceId: string): void {
    const device = findDevice(this.topology, deviceId)
    const networkInterface = findInterface(device, interfaceId)
    const next = clearInterfaceConfig(this.topology, deviceId, interfaceId)
    if (!device || !networkInterface || next === this.topology) return
    this.commit(next)
    this.log('info', `Cleared configuration for ${device.name} · ${networkInterface.name}.`)
  }

  updateManagementConfig(deviceId: string, config: ManagementConfig): Exclude<ConfigUpdateResult, { topology: Topology }> | { ok: true } {
    const device = findDevice(this.topology, deviceId)
    const result = updateManagementConfig(this.topology, deviceId, config)
    if (!result.ok) {
      this.log('warning', 'Management configuration rejected.', result.message)
      return { ok: false, message: result.message, errors: result.errors }
    }
    const prev = device?.config.management
    const next = findDevice(result.topology, deviceId)?.config.management
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      this.commit(result.topology)
      if (device) {
        const detail = next?.ipv4Address ? `${next.ipv4Address}${next.subnetMask ? ` / ${next.subnetMask}` : ''}` : undefined
        this.log('success', `Saved management configuration for ${device.name}.`, detail)
      }
    }
    return { ok: true }
  }

  /** Saves the ordered rule list of one firewall as one undoable step. */
  updateFirewallConfig(deviceId: string, config: FirewallConfig): { ok: true } | { ok: false; message: string } {
    const device = findDevice(this.topology, deviceId)
    const result = updateFirewallConfig(this.topology, deviceId, config)
    if (!result.ok) {
      this.log('warning', 'Firewall rules rejected.', result.message)
      return { ok: false, message: result.message }
    }
    const prev = device?.config.firewall
    const next = findDevice(result.topology, deviceId)?.config.firewall
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      this.commit(result.topology)
      if (device) {
        const summary = summarizeFirewall(next)
        this.log(
          'success',
          `Saved firewall rules for ${device.name}.`,
          `${summary.rules} rule${summary.rules === 1 ? '' : 's'} (${summary.enabledRules} enabled), default action ${summary.defaultAction}.`,
        )
      }
    }
    return { ok: true }
  }

  clearManagementConfig(deviceId: string): void {
    const device = findDevice(this.topology, deviceId)
    const next = clearManagementConfig(this.topology, deviceId)
    if (!device || next === this.topology) return
    this.commit(next)
    this.log('info', `Cleared management configuration for ${device.name}.`)
  }

  /** Live position update while a device is dragged: no history entry and no save until `endDrag`. */
  previewMove(positions: Record<string, Point>): void {
    const next = moveDevices(this.topology, positions)
    if (next === this.topology) return
    this.dragBase ??= this.topology
    this.store.setState({ ...this.getState(), topology: next })
  }

  /** Finishes a drag: records one undo step and saves. */
  endDrag(): void {
    const base = this.dragBase
    if (!base) return
    const state = this.getState()
    this.dragBase = null
    if (base === state.topology) return
    this.setAndSave({ ...state, past: [...state.past, base].slice(-HISTORY_LIMIT), future: [] })
  }

  /** Moves devices as a single undoable step (used by tests and keyboard nudging). */
  moveDevices(positions: Record<string, Point>): void {
    this.commit(moveDevices(this.topology, positions))
  }

  /* ---------- connections ---------- */

  connect(sourceDeviceId: string, destinationDeviceId: string, choice: PortChoice = {}): ActionResult & { connection?: Connection } {
    const result = addConnection(this.topology, sourceDeviceId, destinationDeviceId, choice)
    if (!result.ok) {
      this.log('warning', 'Connection rejected.', result.message)
      return { ok: false, message: result.message }
    }
    this.commit(result.topology, { selectedConnectionId: result.connection.id, selectedDeviceId: null })
    this.log('success', `Connected ${describeEndpoint(result.topology, result.connection.sourceDeviceId, result.connection.sourceInterfaceId)} to ${describeEndpoint(result.topology, result.connection.destinationDeviceId, result.connection.destinationInterfaceId)}.`)
    return { ok: true, connection: result.connection }
  }

  disconnect(connectionId: string): boolean {
    const connection = this.topology.connections.find((c) => c.id === connectionId)
    if (!connection) return false
    const label = `${findDevice(this.topology, connection.sourceDeviceId)?.name ?? '?'} and ${findDevice(this.topology, connection.destinationDeviceId)?.name ?? '?'}`
    const state = this.getState()
    this.commit(removeConnection(this.topology, connectionId), {
      selectedConnectionId: state.selectedConnectionId === connectionId ? null : state.selectedConnectionId,
    })
    this.log('info', `Removed the connection between ${label}.`)
    return true
  }

  /** Deletes whatever is selected: a device with its links, or a single connection. */
  deleteSelection(): boolean {
    const { selectedDeviceId, selectedConnectionId } = this.getState()
    if (selectedDeviceId) return this.deleteDevice(selectedDeviceId)
    if (selectedConnectionId) return this.disconnect(selectedConnectionId)
    return false
  }

  /* ---------- workspace ---------- */

  /** Replaces the workspace with the demo network (undoable). */
  loadDemo(): void {
    this.commit(createDemoTopology(), { selectedDeviceId: null, selectedConnectionId: null })
    this.log('info', `Loaded the ${DEMO_NETWORK_NAME}.`, 'Three PCs, one switch, one router and one server.')
  }

  /**
   * Replaces the workspace with the configured packet-simulation scenario
   * (undoable): the demo network plus a complete Phase 3 IPv4 plan, so the
   * Packet Simulator has a ready-to-run network.
   */
  loadPacketScenario(): void {
    this.commit(createPacketScenario(), { selectedDeviceId: null, selectedConnectionId: null })
    this.log('info', `Loaded the ${SCENARIO_NAME}.`, 'Two subnets with IPv4 addresses and default gateways, ready for packet simulation.')
  }

  /** Replaces the workspace with the firewall demo scenario (undoable): two zones separated by a configured firewall. */
  loadFirewallScenario(): void {
    this.commit(createFirewallScenario(), { selectedDeviceId: null, selectedConnectionId: null })
    this.log('info', `Loaded the ${FIREWALL_SCENARIO_NAME}.`, 'Two zones separated by Firewall-1 with an ordered rule list.')
  }

  /** Removes every device and connection (undoable). */
  clear(): void {
    const count = this.topology.devices.length
    if (count === 0) return
    this.commit(emptyTopology(), { selectedDeviceId: null, selectedConnectionId: null })
    this.log('info', 'Cleared the workspace.', `${count} device${count === 1 ? '' : 's'} removed.`)
  }

  /* ---------- history ---------- */

  get canUndo(): boolean {
    return this.getState().past.length > 0
  }
  get canRedo(): boolean {
    return this.getState().future.length > 0
  }

  undo(): boolean {
    const state = this.getState()
    const previous = state.past[state.past.length - 1]
    if (!previous) return false
    this.restore(previous, { past: state.past.slice(0, -1), future: [state.topology, ...state.future] })
    this.log('info', 'Undo.')
    return true
  }

  redo(): boolean {
    const state = this.getState()
    const [next, ...rest] = state.future
    if (!next) return false
    this.restore(next, { past: [...state.past, state.topology], future: rest })
    this.log('info', 'Redo.')
    return true
  }

  private restore(topology: Topology, history: Pick<TopologyState, 'past' | 'future'>): void {
    const state = this.getState()
    this.dragBase = null
    this.setAndSave({
      ...state,
      ...history,
      topology,
      selectedDeviceId: state.selectedDeviceId && findDevice(topology, state.selectedDeviceId) ? state.selectedDeviceId : null,
      selectedConnectionId:
        state.selectedConnectionId && topology.connections.some((c) => c.id === state.selectedConnectionId) ? state.selectedConnectionId : null,
    })
  }
}
