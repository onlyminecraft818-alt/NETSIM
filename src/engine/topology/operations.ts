/**
 * Pure topology operations for the Phase 2 editor. Every function takes a
 * topology and returns a new one (or a rejection); nothing is mutated, which
 * keeps undo/redo snapshots safe and the functions easy to test.
 */
import { createDeviceInterfaces, DEVICE_CATALOG, getDeviceCatalogEntry } from '../catalog/deviceCatalog'
import type { Connection, ConnectionType, Device, DeviceInterface, DeviceType, Point, Topology } from '../types'
import { createId } from '../../lib/id'
import { connectionsForDevice, findDevice, usesInterface } from './selectors'

export const MAX_DEVICE_NAME_LENGTH = 32

export type ConnectionRejectionCode =
  | 'unknown-device'
  | 'unknown-interface'
  | 'self-connection'
  | 'duplicate-connection'
  | 'interface-in-use'
  | 'incompatible-interface'
  | 'invalid-pair'
  | 'no-free-interface'

export interface ConnectionRejection {
  ok: false
  code: ConnectionRejectionCode
  message: string
}

export interface ConnectionPlan {
  ok: true
  sourceInterfaceId: string
  destinationInterfaceId: string
  type: ConnectionType
}

/** Optional explicit ports; when omitted the first free compatible port is used. */
export interface PortChoice {
  sourceInterfaceId?: string
  destinationInterfaceId?: string
}

function reject(code: ConnectionRejectionCode, message: string): ConnectionRejection {
  return { ok: false, code, message }
}

/* ---------- link state ---------- */

/**
 * Recomputes derived state: a connection is `up` when both devices are online,
 * and an interface is `up` only when it has an `up` connection. Interfaces the
 * user disabled stay `disabled`. Always run after structural changes so the
 * visual state and the data model cannot drift apart.
 */
export function recomputeLinkState(topology: Topology): Topology {
  const online = new Map(topology.devices.map((device) => [device.id, device.status === 'online']))
  const connections = topology.connections.map((connection) => {
    const up = online.get(connection.sourceDeviceId) === true && online.get(connection.destinationDeviceId) === true
    const status: Connection['status'] = up ? 'up' : 'down'
    return connection.status === status ? connection : { ...connection, status }
  })
  const devices = topology.devices.map((device) => {
    let changed = false
    const interfaces = device.interfaces.map((networkInterface): DeviceInterface => {
      if (networkInterface.status === 'disabled') return networkInterface
      const linkUp = connections.some(
        (connection) => connection.status === 'up' && usesInterface(connection, device.id, networkInterface.id),
      )
      const status: DeviceInterface['status'] = linkUp ? 'up' : 'down'
      if (status === networkInterface.status) return networkInterface
      changed = true
      return { ...networkInterface, status }
    })
    return changed ? { ...device, interfaces } : device
  })
  return { devices, connections }
}

/* ---------- devices ---------- */

/** Next free default name for a type, e.g. `PC-3` when `PC-1` and `PC-2` exist. */
export function nextDeviceName(topology: Topology, type: DeviceType): string {
  const base = DEVICE_CATALOG[type].name.replace('Layer ', 'L').replace('Wireless Access Point', 'AP').replace(/\s+/g, '')
  const names = new Set(topology.devices.map((device) => device.name.toLowerCase()))
  let index = 1
  while (names.has(`${base}-${index}`.toLowerCase())) index += 1
  return `${base}-${index}`
}

function nextOrdinal(topology: Topology): number {
  return topology.devices.length + 1
}

/** Adds a new device of `type` at `position`. Returns the new topology and the device. */
export function addDevice(
  topology: Topology,
  type: DeviceType,
  position: Point,
): { topology: Topology; device: Device } {
  const safe = Number.isFinite(position.x) && Number.isFinite(position.y) ? position : { x: 0, y: 0 }
  const device: Device = {
    id: createId('dev'),
    name: nextDeviceName(topology, type),
    type,
    position: { x: Math.round(safe.x), y: Math.round(safe.y) },
    status: 'online',
    interfaces: createDeviceInterfaces(type, nextOrdinal(topology)),
    config: { interfaces: {} },
    origin: 'user',
  }
  return { topology: { ...topology, devices: [...topology.devices, device] }, device }
}

/** Removes a device and every connection attached to it; freed peer ports go down. */
export function removeDevice(topology: Topology, deviceId: string): Topology {
  if (!findDevice(topology, deviceId)) return topology
  const next: Topology = {
    devices: topology.devices.filter((device) => device.id !== deviceId),
    connections: topology.connections.filter((connection) => !connectionsForDevice(topology, deviceId).includes(connection)),
  }
  return recomputeLinkState(next)
}

export type RenameResult = { ok: true; topology: Topology; name: string } | { ok: false; message: string }

/** Renames a device. Names are trimmed, 1–32 characters and unique (case-insensitive). */
export function renameDevice(topology: Topology, deviceId: string, rawName: string): RenameResult {
  const name = rawName.trim()
  if (!findDevice(topology, deviceId)) return { ok: false, message: 'The device no longer exists.' }
  if (name.length === 0) return { ok: false, message: 'The name cannot be empty.' }
  if (name.length > MAX_DEVICE_NAME_LENGTH) {
    return { ok: false, message: `The name can have at most ${MAX_DEVICE_NAME_LENGTH} characters.` }
  }
  const taken = topology.devices.some((device) => device.id !== deviceId && device.name.toLowerCase() === name.toLowerCase())
  if (taken) return { ok: false, message: `The name "${name}" is already used by another device.` }
  return {
    ok: true,
    name,
    topology: { ...topology, devices: topology.devices.map((device) => (device.id === deviceId ? { ...device, name } : device)) },
  }
}

/** Moves devices to new positions; unknown ids are ignored. */
export function moveDevices(topology: Topology, positions: Record<string, Point>): Topology {
  let changed = false
  const devices = topology.devices.map((device) => {
    const target = positions[device.id]
    if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return device
    if (target.x === device.position.x && target.y === device.position.y) return device
    changed = true
    return { ...device, position: { x: target.x, y: target.y } }
  })
  return changed ? { ...topology, devices } : topology
}

/** Switches a device between online and offline, which brings its links down or up. */
export function setDeviceStatus(topology: Topology, deviceId: string, status: Device['status']): Topology {
  const device = findDevice(topology, deviceId)
  if (!device || device.status === status) return topology
  return recomputeLinkState({
    ...topology,
    devices: topology.devices.map((candidate) => (candidate.id === deviceId ? { ...candidate, status } : candidate)),
  })
}

/* ---------- connections ---------- */

function isEndDevice(device: Device): boolean {
  return getDeviceCatalogEntry(device.type).category === 'end'
}

function interfaceInUse(topology: Topology, deviceId: string, interfaceId: string): boolean {
  return topology.connections.some((connection) => usesInterface(connection, deviceId, interfaceId))
}

/** Device-level rules that no choice of ports can fix. Returns a rejection or `null`. */
function checkPair(source: Device, destination: Device, wireless: boolean): ConnectionRejection | null {
  if (wireless) {
    const accessPoints = [source, destination].filter((device) => device.type === 'access-point').length
    if (accessPoints !== 1) {
      return reject('invalid-pair', 'A wireless link needs exactly one wireless access point and one device with a wireless adapter.')
    }
    return null
  }
  if (isEndDevice(source) && isEndDevice(destination)) {
    return reject('invalid-pair', 'Two end devices cannot be cabled together. Connect them through a switch, access point or router.')
  }
  const ap = [source, destination].find((device) => device.type === 'access-point')
  const other = ap === source ? destination : source
  if (ap && (isEndDevice(other) || other.type === 'access-point')) {
    return reject('invalid-pair', 'An access point uplink connects to a switch, router or firewall.')
  }
  return null
}

/**
 * Checks whether two devices may be connected and decides the ports and cable
 * type. Without explicit ports, the first free port of the matching kind on
 * each device is used (wired first; wireless only when no wired link can work).
 */
export function planConnection(
  topology: Topology,
  sourceDeviceId: string,
  destinationDeviceId: string,
  choice: PortChoice = {},
): ConnectionPlan | ConnectionRejection {
  const source = findDevice(topology, sourceDeviceId)
  const destination = findDevice(topology, destinationDeviceId)
  if (!source || !destination) return reject('unknown-device', 'One of the devices no longer exists.')
  if (source.id === destination.id) return reject('self-connection', 'A device cannot be connected to itself.')

  if (
    topology.connections.some(
      (connection) =>
        (connection.sourceDeviceId === source.id && connection.destinationDeviceId === destination.id) ||
        (connection.sourceDeviceId === destination.id && connection.destinationDeviceId === source.id),
    )
  ) {
    return reject('duplicate-connection', `${source.name} and ${destination.name} are already connected.`)
  }

  const explicit = choice.sourceInterfaceId !== undefined || choice.destinationInterfaceId !== undefined
  const free = (device: Device, kind: DeviceInterface['kind']) =>
    device.interfaces.filter((candidate) => candidate.kind === kind && candidate.status !== 'disabled' && !interfaceInUse(topology, device.id, candidate.id))

  let sourcePort: DeviceInterface | undefined
  let destinationPort: DeviceInterface | undefined

  if (explicit) {
    // A side without a choice takes its first free port of the other side's kind.
    const find = (device: Device, id: string | undefined, otherId: string | undefined, other: Device) => {
      if (id !== undefined) return device.interfaces.find((candidate) => candidate.id === id)
      const kind = other.interfaces.find((candidate) => candidate.id === otherId)?.kind
      return kind ? free(device, kind)[0] : undefined
    }
    sourcePort = find(source, choice.sourceInterfaceId, choice.destinationInterfaceId, destination)
    destinationPort = find(destination, choice.destinationInterfaceId, choice.sourceInterfaceId, source)
    if (!sourcePort || !destinationPort) return reject('unknown-interface', 'One of the selected ports does not exist or has no free match.')
    if (sourcePort.kind !== destinationPort.kind) {
      return reject('incompatible-interface', 'Wired and wireless ports cannot be joined.')
    }
    if (interfaceInUse(topology, source.id, sourcePort.id) || interfaceInUse(topology, destination.id, destinationPort.id)) {
      return reject('interface-in-use', 'A selected port is already connected.')
    }
    if (sourcePort.status === 'disabled' || destinationPort.status === 'disabled') {
      return reject('interface-in-use', 'A selected port is disabled.')
    }
    const pairError = checkPair(source, destination, sourcePort.kind === 'wireless')
    if (pairError) return pairError
  } else {
    const wiredPair = checkPair(source, destination, false)
    if (!wiredPair) {
      sourcePort = free(source, 'ethernet')[0]
      destinationPort = free(destination, 'ethernet')[0]
      if (!sourcePort || !destinationPort) {
        const full = !sourcePort ? source : destination
        return reject('no-free-interface', `${full.name} has no free Ethernet port left.`)
      }
    } else {
      const bothWireless = source.interfaces.some((i) => i.kind === 'wireless') && destination.interfaces.some((i) => i.kind === 'wireless')
      if (!bothWireless) return wiredPair
      const wirelessPair = checkPair(source, destination, true)
      if (wirelessPair) return wirelessPair
      sourcePort = free(source, 'wireless')[0]
      destinationPort = free(destination, 'wireless')[0]
      if (!sourcePort || !destinationPort) {
        return reject('no-free-interface', 'No free wireless adapter is available for this link.')
      }
    }
  }

  const wireless = sourcePort.kind === 'wireless'
  // Like-for-like devices (switch to switch, router to router) use a crossover cable.
  const type: ConnectionType = wireless ? 'wireless' : source.type === destination.type ? 'copper-cross' : 'copper-straight'
  return { ok: true, sourceInterfaceId: sourcePort.id, destinationInterfaceId: destinationPort.id, type }
}

export type ConnectResult =
  | { ok: true; topology: Topology; connection: Connection }
  | ConnectionRejection

/** Validates and creates a connection; both ports come up when both devices are online. */
export function addConnection(
  topology: Topology,
  sourceDeviceId: string,
  destinationDeviceId: string,
  choice: PortChoice = {},
): ConnectResult {
  const plan = planConnection(topology, sourceDeviceId, destinationDeviceId, choice)
  if (!plan.ok) return plan
  const connection: Connection = {
    id: createId('con'),
    sourceDeviceId,
    sourceInterfaceId: plan.sourceInterfaceId,
    destinationDeviceId,
    destinationInterfaceId: plan.destinationInterfaceId,
    type: plan.type,
    status: 'down',
  }
  const next = recomputeLinkState({ ...topology, connections: [...topology.connections, connection] })
  return { ok: true, connection: next.connections.find((candidate) => candidate.id === connection.id) ?? connection, topology: next }
}

/** Removes a connection; its ports go down. */
export function removeConnection(topology: Topology, connectionId: string): Topology {
  if (!topology.connections.some((connection) => connection.id === connectionId)) return topology
  return recomputeLinkState({ ...topology, connections: topology.connections.filter((connection) => connection.id !== connectionId) })
}

/** The empty workspace. */
export function emptyTopology(): Topology {
  return { devices: [], connections: [] }
}
