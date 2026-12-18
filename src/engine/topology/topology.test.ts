import { describe, expect, it } from 'vitest'
import type { Connection, Device, Point, Topology } from '../types'
import { createDeviceInterfaces } from '../catalog/deviceCatalog'
import { createSampleTopology, SAMPLE_LINKS } from './sampleTopology'
import { connectionsForDevice, findDevice, findInterface, usesInterface } from './selectors'
import { validateTopology } from './validateTopology'

/** Builds a device with valid, unique defaults that a test can override. */
export function makeDevice(overrides: Partial<Device> & { id: string } = { id: 'pc-a' }): Device {
  return {
    name: overrides.id,
    type: 'pc',
    position: { x: 0, y: 0 },
    status: 'online',
    interfaces: createDeviceInterfaces('pc', 1),
    config: { interfaces: {} },
    ...overrides,
  }
}

/** Builds a connection between the first ports of two devices. */
export function makeConnection(sourceId: string, destinationId: string, overrides: Partial<Connection> = {}): Connection {
  return {
    id: `con-${sourceId}-${destinationId}`,
    sourceDeviceId: sourceId,
    sourceInterfaceId: 'eth0',
    destinationDeviceId: destinationId,
    destinationInterfaceId: 'eth0',
    type: 'copper-straight',
    status: 'up',
    ...overrides,
  }
}

export function makeTopology(devices: Device[], connections: Connection[] = []): Topology {
  return { devices, connections }
}

describe('sample topology', () => {
  it('passes the topology validation without any issue', () => {
    expect(validateTopology(createSampleTopology())).toEqual([])
  })

  it('contains three PCs, a Layer 2 switch, a router and a server', () => {
    const topology = createSampleTopology()
    expect(topology.devices.map((device) => [device.id, device.type])).toEqual([
      ['pc-1', 'pc'],
      ['pc-2', 'pc'],
      ['pc-3', 'pc'],
      ['switch-1', 'switch-l2'],
      ['router-1', 'router'],
      ['server-1', 'server'],
    ])
    expect(topology.connections).toHaveLength(5)
  })

  it('brings up exactly the ports that a link attaches to', () => {
    const topology = createSampleTopology()
    const upPorts = new Set<string>()
    for (const connection of topology.connections) {
      upPorts.add(`${connection.sourceDeviceId}:${connection.sourceInterfaceId}`)
      upPorts.add(`${connection.destinationDeviceId}:${connection.destinationInterfaceId}`)
    }
    for (const device of topology.devices) {
      for (const networkInterface of device.interfaces) {
        const key = `${device.id}:${networkInterface.id}`
        expect(networkInterface.status, key).toBe(upPorts.has(key) ? 'up' : 'down')
      }
    }
    expect(upPorts.size).toBe(10)
  })

  it('connects the PCs to the switch, the switch to the router and the router to the server', () => {
    const topology = createSampleTopology()
    const endpoints = topology.connections
      .map((connection) => [connection.sourceDeviceId, connection.destinationDeviceId] as const)
      .sort((a, b) => a[0].localeCompare(b[0]))
    expect(endpoints).toEqual([
      ['pc-1', 'switch-1'],
      ['pc-2', 'switch-1'],
      ['pc-3', 'switch-1'],
      ['router-1', 'server-1'],
      ['switch-1', 'router-1'],
    ])
    for (const connection of topology.connections) {
      expect(connection.status).toBe('up')
      expect(connection.type).toBe('copper-straight')
    }
  })

  it('has deterministic connection ids derived from the endpoints', () => {
    const topology = createSampleTopology()
    const [firstLink] = SAMPLE_LINKS
    expect(firstLink).toBeDefined()
    expect(topology.connections[0]?.id).toBe('con-pc-1-eth0-switch-1-fa0-1')
    expect(new Set(topology.connections.map((connection) => connection.id)).size).toBe(5)
  })

  it('returns an independent copy on every call', () => {
    const first = createSampleTopology()
    const second = createSampleTopology()
    expect(first).not.toBe(second)
    expect(first.devices[0]).not.toBe(second.devices[0])

    first.devices[0]!.name = 'Renamed'
    first.connections.pop()
    expect(second.devices[0]?.name).toBe('PC-1')
    expect(second.connections).toHaveLength(5)
  })
})

describe('topology selectors', () => {
  const topology = createSampleTopology()

  it('finds devices and interfaces by id', () => {
    const router = findDevice(topology, 'router-1')
    expect(router?.name).toBe('Router-1')
    expect(findInterface(router, 'gi0/1')?.name).toBe('GigabitEthernet0/1')
    expect(findDevice(topology, 'router-2')).toBeUndefined()
    expect(findInterface(router, 'fa0/1')).toBeUndefined()
    expect(findInterface(undefined, 'gi0/0')).toBeUndefined()
  })

  it('lists the connections of a device and the ports they use', () => {
    expect(connectionsForDevice(topology, 'switch-1')).toHaveLength(4)
    expect(connectionsForDevice(topology, 'router-1')).toHaveLength(2)
    expect(connectionsForDevice(topology, 'missing')).toHaveLength(0)

    const uplink = topology.connections.find(
      (connection) => connection.sourceDeviceId === 'switch-1' && connection.destinationDeviceId === 'router-1',
    )
    expect(uplink && usesInterface(uplink, 'switch-1', 'gi0/1')).toBe(true)
    expect(uplink && usesInterface(uplink, 'switch-1', 'gi0/2')).toBe(false)
    expect(uplink && usesInterface(uplink, 'router-1', 'gi0/0')).toBe(true)
  })
})

describe('validateTopology', () => {
  it('accepts a sound topology', () => {
    const devices = [makeDevice({ id: 'pc-a' }), makeDevice({ id: 'pc-b', position: { x: 300, y: 0 } })]
    expect(validateTopology(makeTopology(devices, [makeConnection('pc-a', 'pc-b')]))).toEqual([])
  })

  it('accepts a topology without devices', () => {
    expect(validateTopology(makeTopology([]))).toEqual([])
  })

  it('stops checking a device once its id is known to be a duplicate', () => {
    const topology = makeTopology([
      makeDevice({ id: 'pc-a', name: 'PC-A' }),
      makeDevice({ id: 'pc-a', name: 'PC-A' }),
    ])
    expect(validateTopology(topology)).toEqual([expect.objectContaining({ code: 'duplicate-device-id', subjectId: 'pc-a' })])
  })

  it('reports a duplicate device name for different ids', () => {
    const topology = makeTopology([makeDevice({ id: 'pc-a', name: 'PC-A' }), makeDevice({ id: 'pc-b', name: 'PC-A' })])
    const issues = validateTopology(topology)
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ code: 'duplicate-device-name', subjectId: 'pc-b' })
  })

  it('reports an unknown device type and an invalid position', () => {
    const topology = makeTopology([
      makeDevice({ id: 'pc-a', type: 'hub' as unknown as Device['type'] }),
      makeDevice({ id: 'pc-b', position: { x: Number.NaN, y: 0 } }),
    ])
    const issues = validateTopology(topology)
    expect(issues.map((issue) => [issue.code, issue.subjectId])).toEqual([
      ['unknown-device-type', 'pc-a'],
      ['invalid-position', 'pc-b'],
    ])
  })

  it('reports a port declared twice on one device', () => {
    const device = makeDevice({ id: 'pc-a' })
    device.interfaces.push({ ...device.interfaces[0]! })
    expect(validateTopology(makeTopology([device]))).toEqual([
      expect.objectContaining({ code: 'duplicate-interface-id', subjectId: 'pc-a' }),
    ])
  })

  it('reports a connection that joins a port to itself', () => {
    const topology = makeTopology([makeDevice({ id: 'pc-a' })], [
      makeConnection('pc-a', 'pc-a', { id: 'con-self' }),
    ])
    expect(validateTopology(topology)).toEqual([expect.objectContaining({ code: 'self-connection', subjectId: 'con-self' })])
  })

  it('reports unknown devices and unknown ports at either end', () => {
    const topology = makeTopology(
      [makeDevice({ id: 'pc-a' }), makeDevice({ id: 'pc-b' })],
      [
        makeConnection('pc-a', 'pc-b', { id: 'con-1', destinationInterfaceId: 'eth9' }),
        makeConnection('pc-a', 'pc-z', { id: 'con-2' }),
      ],
    )
    expect(validateTopology(topology).map((issue) => [issue.code, issue.subjectId])).toEqual([
      ['unknown-endpoint-interface', 'con-1'],
      ['unknown-endpoint-device', 'con-2'],
    ])
  })

  it('reports a port that a second connection already uses', () => {
    const devices = [
      makeDevice({ id: 'pc-a' }),
      makeDevice({ id: 'pc-b', position: { x: 200, y: 0 } as Point }),
      makeDevice({ id: 'pc-c', position: { x: 400, y: 0 } as Point }),
    ]
    const topology = makeTopology(devices, [makeConnection('pc-a', 'pc-b'), makeConnection('pc-a', 'pc-c')])
    expect(validateTopology(topology)).toEqual([
      expect.objectContaining({ code: 'interface-in-use', subjectId: 'con-pc-a-pc-c' }),
    ])
  })

  it('reports a duplicate connection, also when its direction is reversed', () => {
    const devices = [makeDevice({ id: 'pc-a' }), makeDevice({ id: 'pc-b' })]
    const topology = makeTopology(devices, [
      makeConnection('pc-a', 'pc-b'),
      makeConnection('pc-b', 'pc-a', { id: 'con-reversed' }),
    ])
    expect(validateTopology(topology)).toEqual([
      expect.objectContaining({ code: 'duplicate-connection', subjectId: 'con-reversed' }),
    ])
  })

  it('reports a duplicate connection id', () => {
    const devices = [
      makeDevice({ id: 'pc-a' }),
      makeDevice({ id: 'pc-b' }),
      makeDevice({ id: 'pc-c' }),
      makeDevice({ id: 'pc-d' }),
    ]
    const topology = makeTopology(devices, [makeConnection('pc-a', 'pc-b', { id: 'con-same' }), makeConnection('pc-c', 'pc-d', { id: 'con-same' })])
    expect(validateTopology(topology)).toEqual([expect.objectContaining({ code: 'duplicate-connection-id', subjectId: 'con-same' })])
  })
})
