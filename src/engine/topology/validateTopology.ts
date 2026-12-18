import { isDeviceType } from '../catalog/deviceCatalog'
import type { Connection, Topology } from '../types'
import { sameEndpoints } from './selectors'

export type TopologyIssueCode =
  | 'duplicate-device-id'
  | 'duplicate-device-name'
  | 'unknown-device-type'
  | 'invalid-position'
  | 'duplicate-interface-id'
  | 'duplicate-connection-id'
  | 'self-connection'
  | 'unknown-endpoint-device'
  | 'unknown-endpoint-interface'
  | 'duplicate-connection'
  | 'interface-in-use'

export interface TopologyIssue {
  code: TopologyIssueCode
  /** Id of the device or connection the issue is about. */
  subjectId: string
  message: string
}

function isValidPosition(position: { x: number; y: number }): boolean {
  return Number.isFinite(position.x) && Number.isFinite(position.y)
}

/**
 * Checks that a topology is structurally sound: unique ids and names, known
 * device types, valid positions, and connections that join two distinct,
 * existing ports that are not already in use.
 *
 * Returns every issue found; an empty array means the topology is valid.
 */
export function validateTopology(topology: Topology): TopologyIssue[] {
  const issues: TopologyIssue[] = []
  const deviceIds = new Set<string>()
  const deviceNames = new Set<string>()

  for (const device of topology.devices) {
    if (deviceIds.has(device.id)) {
      issues.push({ code: 'duplicate-device-id', subjectId: device.id, message: `Device id "${device.id}" is used more than once.` })
      continue
    }
    deviceIds.add(device.id)

    if (deviceNames.has(device.name)) {
      issues.push({ code: 'duplicate-device-name', subjectId: device.id, message: `Device name "${device.name}" is used more than once.` })
    }
    deviceNames.add(device.name)

    if (!isDeviceType(device.type)) {
      issues.push({ code: 'unknown-device-type', subjectId: device.id, message: `Device "${device.name}" has unknown type "${String(device.type)}".` })
    }

    if (!isValidPosition(device.position)) {
      issues.push({ code: 'invalid-position', subjectId: device.id, message: `Device "${device.name}" has an invalid canvas position.` })
    }

    const interfaceIds = new Set<string>()
    for (const networkInterface of device.interfaces) {
      if (interfaceIds.has(networkInterface.id)) {
        issues.push({
          code: 'duplicate-interface-id',
          subjectId: device.id,
          message: `Device "${device.name}" declares interface "${networkInterface.id}" more than once.`,
        })
      }
      interfaceIds.add(networkInterface.id)
    }
  }

  const connectionIds = new Set<string>()
  const devicesById = new Map(topology.devices.map((device) => [device.id, device]))
  const usedPorts = new Map<string, Connection>()

  for (const connection of topology.connections) {
    if (connectionIds.has(connection.id)) {
      issues.push({
        code: 'duplicate-connection-id',
        subjectId: connection.id,
        message: `Connection id "${connection.id}" is used more than once.`,
      })
      continue
    }
    connectionIds.add(connection.id)

    const sourceKey = `${connection.sourceDeviceId}\u0000${connection.sourceInterfaceId}`
    const destinationKey = `${connection.destinationDeviceId}\u0000${connection.destinationInterfaceId}`

    if (sourceKey === destinationKey) {
      issues.push({
        code: 'self-connection',
        subjectId: connection.id,
        message: `Connection "${connection.id}" joins a port to itself.`,
      })
      continue
    }

    let endpointsKnown = true
    const endpoints = [
      { side: 'source', deviceId: connection.sourceDeviceId, interfaceId: connection.sourceInterfaceId },
      { side: 'destination', deviceId: connection.destinationDeviceId, interfaceId: connection.destinationInterfaceId },
    ] as const
    for (const endpoint of endpoints) {
      const device = devicesById.get(endpoint.deviceId)
      if (!device) {
        endpointsKnown = false
        issues.push({
          code: 'unknown-endpoint-device',
          subjectId: connection.id,
          message: `Connection "${connection.id}" refers to missing ${endpoint.side} device "${endpoint.deviceId}".`,
        })
      } else if (!device.interfaces.some((networkInterface) => networkInterface.id === endpoint.interfaceId)) {
        endpointsKnown = false
        issues.push({
          code: 'unknown-endpoint-interface',
          subjectId: connection.id,
          message: `Connection "${connection.id}" refers to missing ${endpoint.side} interface "${endpoint.interfaceId}" on "${device.name}".`,
        })
      }
    }

    if (!endpointsKnown) continue

    const previousSource = usedPorts.get(sourceKey)
    const previousDestination = usedPorts.get(destinationKey)
    if (previousSource && sameEndpoints(previousSource, connection)) {
      issues.push({
        code: 'duplicate-connection',
        subjectId: connection.id,
        message: `Connection "${connection.id}" duplicates connection "${previousSource.id}".`,
      })
      continue
    }
    if (previousSource || previousDestination) {
      issues.push({
        code: 'interface-in-use',
        subjectId: connection.id,
        message: `Connection "${connection.id}" uses a port that is already connected.`,
      })
      continue
    }

    usedPorts.set(sourceKey, connection)
    usedPorts.set(destinationKey, connection)
  }

  return issues
}
