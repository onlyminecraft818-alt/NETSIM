import { describe, expect, it } from 'vitest'
import { createSampleTopology } from '../../engine/topology/sampleTopology'
import { DEVICE_HANDLES, toFlowElements } from './flowAdapter'

describe('toFlowElements', () => {
  const topology = createSampleTopology()

  it('creates one node per device, placed at the device position', () => {
    const { nodes } = toFlowElements(topology, false)
    expect(nodes).toHaveLength(6)
    expect(nodes.map((node) => [node.id, node.type, node.position, node.data.device.name])).toEqual([
      ['pc-1', 'device', { x: 0, y: 0 }, 'PC-1'],
      ['pc-2', 'device', { x: 0, y: 150 }, 'PC-2'],
      ['pc-3', 'device', { x: 0, y: 300 }, 'PC-3'],
      ['switch-1', 'device', { x: 260, y: 150 }, 'Switch-1'],
      ['router-1', 'device', { x: 520, y: 0 }, 'Router-1'],
      ['server-1', 'device', { x: 520, y: 300 }, 'Server-1'],
    ])
  })

  it('creates one straight edge per connection, anchored on the sides that face the other device', () => {
    const { edges } = toFlowElements(topology, false)
    expect(edges).toHaveLength(5)
    for (const edge of edges) {
      expect(edge.type).toBe('straight')
      expect(edge.animated).toBe(false)
      expect(edge.interactionWidth).toBe(0)
    }
    // Links inside a row or a column of the canvas leave on the right and
    // arrive on the left. The link to the server is vertical, because the
    // server sits below the router.
    expect(edges.map((edge) => [edge.source, edge.target, edge.sourceHandle, edge.targetHandle])).toEqual([
      ['pc-1', 'switch-1', DEVICE_HANDLES.outRight, DEVICE_HANDLES.inLeft],
      ['pc-2', 'switch-1', DEVICE_HANDLES.outRight, DEVICE_HANDLES.inLeft],
      ['pc-3', 'switch-1', DEVICE_HANDLES.outRight, DEVICE_HANDLES.inLeft],
      ['switch-1', 'router-1', DEVICE_HANDLES.outRight, DEVICE_HANDLES.inLeft],
      ['router-1', 'server-1', DEVICE_HANDLES.outBottom, DEVICE_HANDLES.inTop],
    ])
    const uplink = edges.find((edge) => edge.id === 'con-switch-1-gi0-1-router-1-gi0-0')
    expect(uplink).toMatchObject({ source: 'switch-1', target: 'router-1' })
  })

  it('draws an edge from the device that comes first on the canvas', () => {
    const { edges } = toFlowElements(topology, false)
    // The sample lists the link as PC-1 → Switch-1 and Switch-1 → Router-1.
    expect(edges.map((edge) => [edge.source, edge.target])).toContainEqual(['pc-2', 'switch-1'])
    expect(edges.map((edge) => [edge.source, edge.target])).toContainEqual(['router-1', 'server-1'])
  })

  it('animates only links that are up, and only when animation is enabled', () => {
    const offline = createSampleTopology()
    offline.connections[0]!.status = 'down'

    const animated = toFlowElements(offline, true).edges
    expect(animated.filter((edge) => edge.animated)).toHaveLength(4)
    expect(animated.find((edge) => edge.id === offline.connections[0]!.id)?.animated).toBe(false)

    expect(toFlowElements(offline, false).edges.some((edge) => edge.animated)).toBe(false)
  })

  it('uses the top and bottom handles for a link that is mainly vertical', () => {
    const vertical = {
      devices: [
        topology.devices[0]!,
        { ...topology.devices[3]!, position: { x: 50, y: 600 } },
      ],
      connections: [topology.connections[0]!],
    }
    const [edge] = toFlowElements(vertical, false).edges
    expect(edge).toMatchObject({
      source: 'pc-1',
      sourceHandle: DEVICE_HANDLES.outBottom,
      targetHandle: DEVICE_HANDLES.inTop,
    })
  })

  it('skips a connection whose device is missing', () => {
    // PC-1 and Switch-1 exist; the uplink to Router-1 cannot be drawn.
    const broken = {
      devices: [topology.devices[0]!, topology.devices[3]!],
      connections: [topology.connections[0]!, topology.connections[3]!],
    }
    const { nodes, edges } = toFlowElements(broken, false)
    expect(nodes).toHaveLength(2)
    expect(edges.map((edge) => edge.id)).toEqual(['con-pc-1-eth0-switch-1-fa0-1'])
  })
})
