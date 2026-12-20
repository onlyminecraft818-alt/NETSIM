import type { Edge, Node } from '@xyflow/react'
import type { Device, Topology } from '../../engine/types'
import type { SimulatorState } from './simulationStore'

/**
 * Converts a topology plus the simulation state into React Flow elements for
 * the packet journey. Pure function: which device carries which marker and
 * which link is active, traversed or failed is derived here, so the canvas
 * always reflects the real event sequence of the engine.
 */

/** Visual state a device node can carry during a simulation. */
export type PacketMarker = 'source' | 'destination' | 'current' | 'visited' | 'dropped'

/** React Flow node of the simulation canvas. */
export type PacketFlowNode = Node<{ device: Device; marker: PacketMarker | null }, 'packet-device'>

export interface PacketFlowElements {
  nodes: PacketFlowNode[]
  edges: Edge[]
}

/** Handle ids of the device node: two incoming and two outgoing anchors (shared with the read-only canvas). */
export const PACKET_HANDLES = { inLeft: 'in-left', outRight: 'out-right', inTop: 'in-top', outBottom: 'out-bottom' } as const

function isBefore(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  if (a.x !== b.x) return a.x < b.x
  return a.y <= b.y
}

/**
 * Builds the canvas elements.
 *
 * @param topology The topology the simulation runs on.
 * @param state The store state, or `null` before a packet exists (plain devices).
 * @param animate Sets the running dash on links that are up.
 */
export function toPacketFlowElements(topology: Topology, state: SimulatorState | null, animate: boolean): PacketFlowElements {
  const packet = state?.packet ?? null
  const visited = new Set(state?.visitedDeviceIds ?? [])
  const currentId = packet && !state?.outcome ? packet.currentDeviceId : null
  const dropped = packet?.status === 'dropped'
  const traversed = new Set(state?.traversedConnectionIds ?? [])
  const activeId = state?.activeConnectionId ?? null
  const failedId = state?.failedConnectionId ?? null
  const destinationName = packet?.destinationDeviceId

  const nodes: PacketFlowNode[] = topology.devices.map((device) => {
    let marker: PacketMarker | null = null
    if (packet) {
      if (dropped && device.id === packet.currentDeviceId) marker = 'dropped'
      else if (device.id === currentId) marker = 'current'
      else if (device.id === packet.sourceDeviceId) marker = 'source'
      else if (device.id === destinationName) marker = 'destination'
      else if (visited.has(device.id)) marker = 'visited'
    }
    return {
      id: device.id,
      type: 'packet-device',
      position: { x: device.position.x, y: device.position.y },
      data: { device, marker },
    }
  })

  const edges: Edge[] = topology.connections.map((connection) => {
    const source = topology.devices.find((device) => device.id === connection.sourceDeviceId)
    const target = topology.devices.find((device) => device.id === connection.destinationDeviceId)
    const up = connection.status === 'up'
    const classes = ['netsim-edge', up ? 'netsim-edge-up' : 'netsim-edge-down']
    if (connection.id === failedId) classes.push('netsim-edge-failed')
    else if (connection.id === activeId) classes.push('netsim-edge-active')
    else if (traversed.has(connection.id)) classes.push('netsim-edge-traversed')
    const horizontal = source && target ? Math.abs(source.position.x - target.position.x) >= Math.abs(source.position.y - target.position.y) : true
    const [from, to] = source && target && !isBefore(source.position, target.position) ? [target, source] : [source, target]
    return {
      id: connection.id,
      source: from?.id ?? connection.sourceDeviceId,
      target: to?.id ?? connection.destinationDeviceId,
      sourceHandle: horizontal ? PACKET_HANDLES.outRight : PACKET_HANDLES.outBottom,
      targetHandle: horizontal ? PACKET_HANDLES.inLeft : PACKET_HANDLES.inTop,
      type: 'straight',
      animated: animate && up && connection.id === activeId,
      interactionWidth: 0,
      className: classes.join(' '),
      ariaLabel: `Link between ${deviceNameOf(topology, connection.sourceDeviceId)} and ${deviceNameOf(topology, connection.destinationDeviceId)}, ${up ? 'up' : 'down'}`,
    }
  })

  return { nodes, edges }
}

function deviceNameOf(topology: Topology, deviceId: string): string {
  return topology.devices.find((device) => device.id === deviceId)?.name ?? deviceId
}
