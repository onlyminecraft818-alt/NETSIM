import { describe, expect, it } from 'vitest'
import type { Topology } from '../../engine/types'
import { toPacketFlowElements, type PacketMarker } from './packetFlow'
import type { SimulatorState } from './simulationStore'
import type { Packet, SimulationTables } from './packetTypes'
import { createPacketScenario } from './scenarioTopology'

const topology: Topology = createPacketScenario()

const packet: Packet = {
  id: 'pkt-1',
  sourceDeviceId: 'pc-1',
  destinationDeviceId: 'server-1',
  sourceIp: '192.168.1.10',
  destinationIp: '192.168.2.10',
  protocol: 'icmp',
  ttl: 63,
  initialTtl: 64,
  hopCount: 1,
  currentDeviceId: 'switch-1',
  currentInterfaceId: 'fa0/1',
  status: 'in-transit',
  frame: { sourceMac: '02:00:00:00:01:00', destinationMac: '02:00:00:00:02:00' },
  createdAt: 0,
}

const EMPTY_TABLES: SimulationTables = { arp: {}, mac: {} }

function stateWith(patch: Partial<SimulatorState>): SimulatorState {
  return {
    status: 'running',
    packet,
    request: { sourceDeviceId: 'pc-1', destinationDeviceId: 'server-1', protocol: 'icmp' },
    events: [],
    selectedEventId: null,
    visitedDeviceIds: ['pc-1', 'switch-1'],
    traversedConnectionIds: ['con-pc-1-eth0-switch-1-fa0-1'],
    activeConnectionId: 'con-pc-1-eth0-switch-1-fa0-1',
    failedConnectionId: null,
    tables: EMPTY_TABLES,
    speed: 'normal',
    outcome: null,
    ...patch,
  }
}

function markerOf(elements: ReturnType<typeof toPacketFlowElements>, deviceId: string): PacketMarker | null {
  return elements.nodes.find((node) => node.id === deviceId)?.data.marker ?? null
}

describe('toPacketFlowElements', () => {
  it('draws plain devices without markers before a packet exists', () => {
    const elements = toPacketFlowElements(topology, null, false)
    expect(elements.nodes.every((node) => node.data.marker === null)).toBe(true)
    expect(elements.nodes).toHaveLength(6)
  })

  it('marks the source and the destination of a generated packet', () => {
    // A ready packet still sits on its source, so the source shows the current marker.
    const ready = stateWith({ visitedDeviceIds: [], packet: { ...packet, currentDeviceId: 'pc-1' } })
    const elements = toPacketFlowElements(topology, ready, false)
    expect(markerOf(elements, 'pc-1')).toBe('current')
    expect(markerOf(elements, 'server-1')).toBe('destination')
    expect(markerOf(elements, 'switch-1')).toBeNull()
  })

  it('marks the device the packet currently sits on', () => {
    const elements = toPacketFlowElements(topology, stateWith({}), false)
    expect(markerOf(elements, 'switch-1')).toBe('current')
    expect(markerOf(elements, 'pc-1')).toBe('source')
    expect(markerOf(elements, 'router-1')).toBeNull()
  })

  it('marks where a packet was dropped', () => {
    const dropped = stateWith({
      status: 'finished',
      outcome: { kind: 'dropped', reason: 'no-route', message: 'no route' },
      packet: { ...packet, status: 'dropped', currentDeviceId: 'router-1' },
    })
    const elements = toPacketFlowElements(topology, dropped, false)
    expect(markerOf(elements, 'router-1')).toBe('dropped')
    expect(markerOf(elements, 'switch-1')).toBe('visited')
  })

  it('styles the active, traversed and down links', () => {
    const elements = toPacketFlowElements(topology, stateWith({}), false)
    const active = elements.edges.find((edge) => edge.id === 'con-pc-1-eth0-switch-1-fa0-1')
    expect(active?.className).toContain('netsim-edge-active')
    expect(active?.className).toContain('netsim-edge-up')

    const untouched = elements.edges.find((edge) => edge.id === 'con-router-1-gi0-1-server-1-eth0')
    expect(untouched?.className).toContain('netsim-edge-up')
    expect(untouched?.className).not.toContain('netsim-edge-active')
  })

  it('marks a failed link when the engine recorded one', () => {
    const elements = toPacketFlowElements(
      topology,
      stateWith({ status: 'finished', failedConnectionId: 'con-pc-1-eth0-switch-1-fa0-1', activeConnectionId: null }),
      false,
    )
    const failed = elements.edges.find((edge) => edge.id === 'con-pc-1-eth0-switch-1-fa0-1')
    expect(failed?.className).toContain('netsim-edge-failed')
  })

  it('animates only the active link', () => {
    const elements = toPacketFlowElements(topology, stateWith({}), true)
    const active = elements.edges.find((edge) => edge.id === 'con-pc-1-eth0-switch-1-fa0-1')
    const other = elements.edges.find((edge) => edge.id === 'con-router-1-gi0-1-server-1-eth0')
    expect(active?.animated).toBe(true)
    expect(other?.animated).toBe(false)
  })
})
