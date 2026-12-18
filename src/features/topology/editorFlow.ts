import type { Edge, Node } from '@xyflow/react'
import type { Device, Topology } from '../../engine/types'

/** React Flow node of the editable workspace. */
export type EditorFlowNode = Node<{ device: Device }, 'device'>

/** Four anchors per device; all are `source` handles and the canvas runs in loose connection mode. */
export const EDITOR_HANDLES = { top: 'top', right: 'right', bottom: 'bottom', left: 'left' } as const

/** Size of a device node in px, used to centre a device dropped on the canvas. */
export const NODE_SIZE = { width: 196, height: 62 } as const

export interface EditorElements {
  nodes: EditorFlowNode[]
  edges: Edge[]
}

/** Converts the topology into React Flow elements. Pure; selection comes from the store. */
export function toEditorElements(
  topology: Topology,
  selection: { deviceId: string | null; connectionId: string | null },
  animate: boolean,
): EditorElements {
  const byId = new Map(topology.devices.map((device) => [device.id, device]))
  const nodes: EditorFlowNode[] = topology.devices.map((device) => ({
    id: device.id,
    type: 'device',
    position: { x: device.position.x, y: device.position.y },
    selected: device.id === selection.deviceId,
    data: { device },
  }))

  const edges: Edge[] = []
  for (const connection of topology.connections) {
    const a = byId.get(connection.sourceDeviceId)
    const b = byId.get(connection.destinationDeviceId)
    if (!a || !b) continue
    const dx = b.position.x - a.position.x
    const dy = b.position.y - a.position.y
    const horizontal = Math.abs(dx) >= Math.abs(dy)
    const [sourceHandle, targetHandle] = horizontal
      ? dx >= 0 ? [EDITOR_HANDLES.right, EDITOR_HANDLES.left] : [EDITOR_HANDLES.left, EDITOR_HANDLES.right]
      : dy >= 0 ? [EDITOR_HANDLES.bottom, EDITOR_HANDLES.top] : [EDITOR_HANDLES.top, EDITOR_HANDLES.bottom]
    const up = connection.status === 'up'
    edges.push({
      id: connection.id,
      source: a.id,
      target: b.id,
      sourceHandle,
      targetHandle,
      type: 'straight',
      selected: connection.id === selection.connectionId,
      animated: animate && up,
      interactionWidth: 20,
      className: `netsim-edge netsim-edge-${up ? 'up' : 'down'} netsim-edge-${connection.type}`,
      ariaLabel: `Connection between ${a.name} and ${b.name}, link ${up ? 'up' : 'down'}`,
    })
  }
  return { nodes, edges }
}

/** Keeps the sizes React Flow measured, so nodes are not re-measured (and hidden) after every state change. */
export function mergeNodes(previous: readonly EditorFlowNode[], next: readonly EditorFlowNode[]): EditorFlowNode[] {
  const old = new Map(previous.map((node) => [node.id, node]))
  return next.map((node) => {
    const before = old.get(node.id)
    if (!before) return node
    return { ...node, measured: before.measured, width: before.width, height: before.height }
  })
}
