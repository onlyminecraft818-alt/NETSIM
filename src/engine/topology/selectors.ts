import type { Device, DeviceInterface, DeviceStatus, Connection, Topology } from '../types'

/** Returns the device with the given id, or `undefined`. */
export function findDevice(topology: Topology, deviceId: string): Device | undefined {
  return topology.devices.find((device) => device.id === deviceId)
}

/** Returns the interface of a device by its id such as `fa0/1`, or `undefined`. */
export function findInterface(device: Device | undefined, interfaceId: string): DeviceInterface | undefined {
  return device?.interfaces.find((networkInterface) => networkInterface.id === interfaceId)
}

/** Counts the devices whose status equals `status`. */
export function countDevicesByStatus(topology: Topology, status: DeviceStatus): number {
  return topology.devices.filter((device) => device.status === status).length
}

/** All connections attached to a device, in topology order. */
export function connectionsForDevice(topology: Topology, deviceId: string): Connection[] {
  return topology.connections.filter(
    (connection) => connection.sourceDeviceId === deviceId || connection.destinationDeviceId === deviceId,
  )
}

/** `true` when the connection attaches to the given device port. */
export function usesInterface(connection: Connection, deviceId: string, interfaceId: string): boolean {
  return (
    (connection.sourceDeviceId === deviceId && connection.sourceInterfaceId === interfaceId) ||
    (connection.destinationDeviceId === deviceId && connection.destinationInterfaceId === interfaceId)
  )
}

/** `true` when two connections join the same two ports, regardless of direction. */
export function sameEndpoints(a: Connection, b: Connection): boolean {
  const forward =
    a.sourceDeviceId === b.sourceDeviceId &&
    a.sourceInterfaceId === b.sourceInterfaceId &&
    a.destinationDeviceId === b.destinationDeviceId &&
    a.destinationInterfaceId === b.destinationInterfaceId
  const reversed =
    a.sourceDeviceId === b.destinationDeviceId &&
    a.sourceInterfaceId === b.destinationInterfaceId &&
    a.destinationDeviceId === b.sourceDeviceId &&
    a.destinationInterfaceId === b.sourceInterfaceId
  return forward || reversed
}

/**
 * Label of a connection endpoint such as `PC-1 · Ethernet0`.
 * Falls back to the raw ids when the device or interface no longer exists.
 */
export function describeEndpoint(topology: Topology, deviceId: string, interfaceId: string): string {
  const device = findDevice(topology, deviceId)
  const networkInterface = findInterface(device, interfaceId)
  const deviceLabel = device?.name ?? deviceId
  const interfaceLabel = networkInterface?.name ?? interfaceId
  return `${deviceLabel} · ${interfaceLabel}`
}
