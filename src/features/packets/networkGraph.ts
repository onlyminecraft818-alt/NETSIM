import { parseIpv4 } from '../../engine/config/validation'
import { findDevice, findInterface, usesInterface } from '../../engine/topology/selectors'
import type { Connection, Device, DeviceInterface, DeviceType, Topology } from '../../engine/types'

/**
 * Layer 2 and Layer 3 view of a topology: which device is a transparent
 * bridge, who is attached to a broadcast domain, who owns an IP address and
 * which links can carry frames. Pure functions over the topology snapshot the
 * engine was started with.
 */

/** Device types that forward frames transparently without routing them. */
export const BRIDGE_DEVICE_TYPES: readonly DeviceType[] = ['switch-l2', 'access-point']

/** Device types that read the destination IP and forward between subnets. */
export const ROUTING_DEVICE_TYPES: readonly DeviceType[] = ['router', 'switch-l3', 'firewall']

/** `true` when frames pass through this device type without a routing decision. */
export function isBridge(type: DeviceType): boolean {
  return BRIDGE_DEVICE_TYPES.includes(type)
}

/** `true` when this device type routes between its connected subnets. */
export function isRoutingDevice(type: DeviceType): boolean {
  return ROUTING_DEVICE_TYPES.includes(type)
}

/** Category of a device as the engine sees it: transparent bridge or IP hop. */
export type DeviceRole = 'bridge' | 'routing' | 'host'

/** Role of a device type: bridges forward frames, routing devices forward packets, hosts send and receive. */
export function deviceRole(type: DeviceType): DeviceRole {
  if (isBridge(type)) return 'bridge'
  if (isRoutingDevice(type)) return 'routing'
  return 'host'
}

/** `true` when the device is online and the interface is up. */
export function interfaceReady(device: Device, networkInterface: DeviceInterface): boolean {
  return device.status === 'online' && networkInterface.status === 'up'
}

/** The peer of a connection seen from one side, with the peer's interface. */
export interface Neighbor {
  connection: Connection
  device: Device
  interface: DeviceInterface
}

/**
 * Returns the device and interface a connection attaches to on the far side of
 * `deviceId`/`interfaceId`, or `null` when the port has no connection.
 */
export function neighborVia(topology: Topology, deviceId: string, interfaceId: string): Neighbor | null {
  const device = findDevice(topology, deviceId)
  if (!device) return null
  const connection = topology.connections.find((candidate) => usesInterface(candidate, deviceId, interfaceId))
  if (!connection) return null
  const peerDevice =
    connection.sourceDeviceId === deviceId ? findDevice(topology, connection.destinationDeviceId) : findDevice(topology, connection.sourceDeviceId)
  const peerInterfaceId =
    connection.sourceDeviceId === deviceId ? connection.destinationInterfaceId : connection.sourceInterfaceId
  const peerInterface = findInterface(peerDevice, peerInterfaceId)
  if (!peerDevice || !peerInterface) return null
  return { connection, device: peerDevice, interface: peerInterface }
}

/**
 * `true` when a frame can cross this link right now: the link is up, the peer
 * device is online and the peer port is up. Used before every send, so a
 * cable pulled out during a run is reported honestly.
 */
export function linkReady(topology: Topology, deviceId: string, interfaceId: string): boolean {
  const peer = neighborVia(topology, deviceId, interfaceId)
  if (!peer) return false
  return peer.connection.status === 'up' && interfaceReady(peer.device, peer.interface)
}

/** An IPv4 address configured on a device: an interface address or the management address. */
export interface IpOwner {
  device: Device
  /** Interface id such as `eth0`, or `'management'`. */
  scope: string
  /** The interface when the address belongs to one, `null` for the management address. */
  networkInterface: DeviceInterface | null
  /** MAC the device answers this address from, or `null` when it has no usable interface. */
  mac: string | null
  /** `true` when the device can answer for this address right now: online, and its port up for interface addresses. */
  ready: boolean
}

/**
 * Finds the device that owns an IPv4 address. Interface addresses win over
 * management addresses; devices are searched in topology order, interfaces in
 * port order, so the result is deterministic.
 */
export function findIpOwner(topology: Topology, ip: string): IpOwner | null {
  let management: IpOwner | null = null
  for (const device of topology.devices) {
    for (const networkInterface of device.interfaces) {
      const config = device.config.interfaces[networkInterface.id]
      if (config?.ipv4Address?.trim() === ip && parseIpv4(ip) !== null) {
        return {
          device,
          scope: networkInterface.id,
          networkInterface,
          mac: networkInterface.macAddress,
          ready: interfaceReady(device, networkInterface),
        }
      }
    }
    if (!management && device.config.management?.ipv4Address?.trim() === ip && parseIpv4(ip) !== null) {
      const responder = device.interfaces.find((candidate) => candidate.status === 'up') ?? device.interfaces[0]
      management = {
        device,
        scope: 'management',
        networkInterface: null,
        mac: responder?.macAddress ?? null,
        ready: device.status === 'online' && responder !== undefined && responder.status !== 'disabled',
      }
    }
  }
  return management
}

/** Devices reachable in one broadcast domain, mapped to the interface they are attached through. */
export interface BroadcastDomain {
  /** Non-bridge devices of the domain (the start device included) and their attached interface. */
  endpoints: Map<string, string>
  /** Bridges inside the domain and the port each was reached through; they answer ARP for their management address. */
  bridgePorts: Map<string, string>
  /** Every connection inside the domain, in discovery order. */
  connections: string[]
}

/**
 * Walks a broadcast domain: broadcast frames cross transparent bridges but
 * never a router, Layer 3 switch or firewall. Returns the non-bridge devices
 * that hear a broadcast sent from `deviceId`, the bridges of the segment and
 * the links of the domain.
 */
export function broadcastDomain(topology: Topology, deviceId: string): BroadcastDomain {
  const endpoints = new Map<string, string>()
  const bridgePorts = new Map<string, string>()
  const connections: string[] = []
  const visited = new Set<string>([deviceId])
  let frontier: string[] = [deviceId]
  // The start device is part of its own domain: a switch answers ARP for its
  // management address, a host for its interface address.
  const startDevice = findDevice(topology, deviceId)
  const startPort = startDevice?.interfaces.find((candidate) => candidate.status === 'up')
  if (startDevice && startPort) {
    if (isBridge(startDevice.type)) bridgePorts.set(deviceId, startPort.id)
    else endpoints.set(deviceId, startPort.id)
  }

  while (frontier.length > 0) {
    const next: string[] = []
    for (const current of frontier) {
      const device = findDevice(topology, current)
      if (!device) continue
      for (const networkInterface of device.interfaces) {
        if (networkInterface.status !== 'up') continue
        const peer = neighborVia(topology, current, networkInterface.id)
        if (!peer || peer.connection.status !== 'up' || !interfaceReady(peer.device, peer.interface)) continue
        if (!connections.includes(peer.connection.id)) connections.push(peer.connection.id)
        if (visited.has(peer.device.id)) continue
        if (isBridge(peer.device.type)) {
          visited.add(peer.device.id)
          if (!bridgePorts.has(peer.device.id)) bridgePorts.set(peer.device.id, peer.interface.id)
          next.push(peer.device.id)
        } else {
          visited.add(peer.device.id)
          endpoints.set(peer.device.id, peer.interface.id)
        }
      }
    }
    frontier = next
  }
  return { endpoints, bridgePorts, connections }
}

/**
 * Ordered connections of the shortest path through bridges from one device to
 * another inside the same broadcast domain, or `null` when they are separated
 * by a routing device or a down link. Used to follow a flooded frame to the
 * one device that accepts it.
 */
export function l2Path(topology: Topology, fromDeviceId: string, toDeviceId: string): Connection[] | null {
  // The start can be the target: a flooded broadcast reaches the switch that sent it.
  if (fromDeviceId === toDeviceId) return []
  // Queue entries carry the path that led here, so the result is the path itself.
  let frontier: { deviceId: string; path: Connection[] }[] = [{ deviceId: fromDeviceId, path: [] }]
  const visited = new Set<string>([fromDeviceId])
  while (frontier.length > 0) {
    const next: { deviceId: string; path: Connection[] }[] = []
    for (const current of frontier) {
      const device = findDevice(topology, current.deviceId)
      if (!device) continue
      for (const networkInterface of device.interfaces) {
        if (networkInterface.status !== 'up') continue
        const peer = neighborVia(topology, current.deviceId, networkInterface.id)
        if (!peer || peer.connection.status !== 'up' || !interfaceReady(peer.device, peer.interface)) continue
        const path = [...current.path, peer.connection]
        if (peer.device.id === toDeviceId) return path
        if (visited.has(peer.device.id) || !isBridge(peer.device.type)) continue
        visited.add(peer.device.id)
        next.push({ deviceId: peer.device.id, path })
      }
    }
    frontier = next
  }
  return null
}

/** Human-readable scope label such as `Ethernet0` or `Management` for an IP owner. */
export function ownerScopeLabel(owner: IpOwner): string {
  return owner.networkInterface?.name ?? 'Management'
}
