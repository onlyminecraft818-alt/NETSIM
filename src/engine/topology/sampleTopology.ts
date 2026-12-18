import type { Connection, Device, Point, Topology } from '../types'
import { createDeviceInterfaces } from '../catalog/deviceCatalog'

export interface SampleDeviceSpec {
  id: string
  name: string
  type: Device['type']
  position: Point
  /** Position in the sample network; also used to derive MAC addresses. */
  ordinal: number
}

/** Identifies the built-in example network wherever it is referenced. */
export const SAMPLE_TOPOLOGY_ID = 'sample'

export const SAMPLE_TOPOLOGY_NAME = 'Sample network'

/**
 * The demo network: three PCs, one Layer 2 switch, one router and one server.
 * It is the same topology Phase 2 offers as the "Load demo network" action.
 * Devices are 196 px wide. The columns are 260 px apart, which leaves 64 px
 * for the links between them, and the server sits below the router. Three
 * columns instead of four keep the network large enough to read when it is
 * fitted on a canvas.
 */
export const SAMPLE_DEVICES: readonly SampleDeviceSpec[] = [
  { id: 'pc-1', name: 'PC-1', type: 'pc', position: { x: 0, y: 0 }, ordinal: 1 },
  { id: 'pc-2', name: 'PC-2', type: 'pc', position: { x: 0, y: 150 }, ordinal: 2 },
  { id: 'pc-3', name: 'PC-3', type: 'pc', position: { x: 0, y: 300 }, ordinal: 3 },
  { id: 'switch-1', name: 'Switch-1', type: 'switch-l2', position: { x: 260, y: 150 }, ordinal: 4 },
  { id: 'router-1', name: 'Router-1', type: 'router', position: { x: 520, y: 0 }, ordinal: 5 },
  { id: 'server-1', name: 'Server-1', type: 'server', position: { x: 520, y: 300 }, ordinal: 6 },
]

/** Each link: source device, source port, destination device, destination port. */
export const SAMPLE_LINKS: readonly (readonly [string, string, string, string])[] = [
  ['pc-1', 'eth0', 'switch-1', 'fa0/1'],
  ['pc-2', 'eth0', 'switch-1', 'fa0/2'],
  ['pc-3', 'eth0', 'switch-1', 'fa0/3'],
  ['switch-1', 'gi0/1', 'router-1', 'gi0/0'],
  ['router-1', 'gi0/1', 'server-1', 'eth0'],
]

/**
 * Builds a fresh copy of the sample topology. Every call returns new objects
 * so callers can modify their copy without affecting other consumers.
 */
export function createSampleTopology(): Topology {
  const devices: Device[] = SAMPLE_DEVICES.map((spec) => ({
    id: spec.id,
    name: spec.name,
    type: spec.type,
    position: { ...spec.position },
    status: 'online',
    interfaces: createDeviceInterfaces(spec.type, spec.ordinal),
    config: { interfaces: {} },
  }))

  const connections: Connection[] = SAMPLE_LINKS.map((link) => {
    const [sourceId, sourcePort, destinationId, destinationPort] = link
    // A link is up at both ends, so both ports come up.
    bringInterfaceUp(devices, sourceId, sourcePort)
    bringInterfaceUp(devices, destinationId, destinationPort)
    return {
      id: sampleConnectionId(link),
      sourceDeviceId: sourceId,
      sourceInterfaceId: sourcePort,
      destinationDeviceId: destinationId,
      destinationInterfaceId: destinationPort,
      type: 'copper-straight',
      status: 'up',
    }
  })

  return { devices, connections }
}

function bringInterfaceUp(devices: Device[], deviceId: string, interfaceId: string): void {
  const device = devices.find((candidate) => candidate.id === deviceId)
  const networkInterface = device?.interfaces.find((candidate) => candidate.id === interfaceId)
  if (networkInterface) networkInterface.status = 'up'
}

/** Readable, deterministic connection id such as `con-pc-1-eth0-switch-1-fa0-1`. */
function sampleConnectionId(link: readonly [string, string, string, string]): string {
  return `con-${link.map((part) => part.replace('/', '-')).join('-')}`
}
