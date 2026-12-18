import type { Edge, Node } from '@xyflow/react'
import type { Device, Point, Topology } from '../../engine/types'

/** React Flow node that renders a NETSIM device. */
export type DeviceFlowNode = Node<{ device: Device }, 'device'>

export interface FlowElements {
  nodes: DeviceFlowNode[]
  edges: Edge[]
}

/** Handle ids of the device node: two incoming and two outgoing anchors. */
export const DEVICE_HANDLES = {
  inLeft: 'in-left',
  outRight: 'out-right',
  inTop: 'in-top',
  outBottom: 'out-bottom',
} as const

function isBefore(a: Point, b: Point): boolean {
  if (a.x !== b.x) return a.x < b.x
  return a.y <= b.y
}

/**
 * Converts a topology into React Flow nodes and edges. Pure function with no
 * React dependency, so it can be unit tested.
 *
 * Each link is drawn from the device that comes first on the canvas (left or
 * top) to the other one, using the handles that face the other device.
 * @param animate Sets the running dash on links that are up.
 */
export function toFlowElements(topology: Topology, animate: boolean): FlowElements {
  const devicesById = new Map(topology.devices.map((device) => [device.id, device]))

  const nodes: DeviceFlowNode[] = topology.devices.map((device) => ({
    id: device.id,
    type: 'device',
    position: { x: device.position.x, y: device.position.y },
    data: { device },
  }))

  const edges: Edge[] = []
  for (const connection of topology.connections) {
    const sourceDevice = devicesById.get(connection.sourceDeviceId)
    const targetDevice = devicesById.get(connection.destinationDeviceId)
    if (!sourceDevice || !targetDevice) continue

    const [from, to] = isBefore(sourceDevice.position, targetDevice.position)
      ? [sourceDevice, targetDevice]
      : [targetDevice, sourceDevice]
    const horizontal = Math.abs(from.position.x - to.position.x) >= Math.abs(from.position.y - to.position.y)

    edges.push({
      id: connection.id,
      source: from.id,
      target: to.id,
      sourceHandle: horizontal ? DEVICE_HANDLES.outRight : DEVICE_HANDLES.outBottom,
      targetHandle: horizontal ? DEVICE_HANDLES.inLeft : DEVICE_HANDLES.inTop,
      type: 'straight',
      animated: animate && connection.status === 'up',
      // No hover or selection target in the read-only preview.
      interactionWidth: 0,
    })
  }

  return { nodes, edges }
}
