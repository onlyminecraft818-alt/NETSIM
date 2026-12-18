import { describe, expect, it } from 'vitest'
import { createDemoTopology, workspaceKind } from './demoTopology'
import {
  addConnection,
  addDevice,
  emptyTopology,
  moveDevices,
  nextDeviceName,
  planConnection,
  removeConnection,
  removeDevice,
  renameDevice,
  setDeviceStatus,
} from './operations'
import { validateTopology } from './validateTopology'
import type { DeviceType, Topology } from '../types'

function build(...types: DeviceType[]): { topology: Topology; ids: string[] } {
  let topology = emptyTopology()
  const ids: string[] = []
  types.forEach((type, index) => {
    const result = addDevice(topology, type, { x: index * 250, y: 0 })
    topology = result.topology
    ids.push(result.device.id)
  })
  return { topology, ids }
}

describe('device creation', () => {
  it('creates devices with id, unique name, type, position, status, interfaces and config', () => {
    const { topology, ids } = build('pc', 'pc', 'router')
    expect(topology.devices.map((d) => d.name)).toEqual(['PC-1', 'PC-2', 'Router-1'])
    expect(new Set(ids).size).toBe(3)
    const router = topology.devices[2]!
    expect(router).toMatchObject({ type: 'router', status: 'online', origin: 'user', position: { x: 500, y: 0 } })
    expect(router.interfaces.map((i) => i.id)).toEqual(['gi0/0', 'gi0/1'])
    expect(router.interfaces.every((i) => i.status === 'down')).toBe(true)
    expect(router.config).toEqual({ interfaces: {} })
    expect(validateTopology(topology)).toEqual([])
  })

  it.each(['pc', 'laptop', 'server', 'printer', 'router', 'switch-l2', 'switch-l3', 'firewall', 'access-point'] as const)(
    'creates a valid %s',
    (type) => {
      const { topology } = build(type)
      expect(topology.devices).toHaveLength(1)
      expect(validateTopology(topology)).toEqual([])
    },
  )

  it('reuses the lowest free name number after a deletion', () => {
    const { topology, ids } = build('pc', 'pc', 'pc')
    expect(nextDeviceName(removeDevice(topology, ids[1]!), 'pc')).toBe('PC-2')
  })

  it('replaces a non-finite position with the origin', () => {
    const { device } = addDevice(emptyTopology(), 'pc', { x: Number.NaN, y: 5 })
    expect(device.position).toEqual({ x: 0, y: 0 })
  })
})

describe('renaming and moving', () => {
  it('renames with trimming and rejects empty, long and duplicate names', () => {
    const { topology, ids } = build('pc', 'pc')
    const ok = renameDevice(topology, ids[0]!, '  Reception  ')
    expect(ok.ok && ok.topology.devices[0]!.name).toBe('Reception')
    expect(renameDevice(topology, ids[0]!, '   ')).toMatchObject({ ok: false })
    expect(renameDevice(topology, ids[0]!, 'x'.repeat(33))).toMatchObject({ ok: false })
    expect(renameDevice(topology, ids[0]!, 'pc-2')).toMatchObject({ ok: false })
    expect(renameDevice(topology, ids[0]!, 'PC-1')).toMatchObject({ ok: true })
  })

  it('moves devices without touching others and returns the same object when nothing changes', () => {
    const { topology, ids } = build('pc', 'pc')
    const moved = moveDevices(topology, { [ids[0]!]: { x: 10, y: 20 } })
    expect(moved.devices[0]!.position).toEqual({ x: 10, y: 20 })
    expect(moved.devices[1]).toBe(topology.devices[1])
    expect(moveDevices(moved, { [ids[0]!]: { x: 10, y: 20 } })).toBe(moved)
  })
})

describe('connection creation', () => {
  it('connects a PC to a switch on the first free ports and brings both ports up', () => {
    const { topology, ids } = build('pc', 'switch-l2')
    const result = addConnection(topology, ids[0]!, ids[1]!)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.connection).toMatchObject({
      sourceDeviceId: ids[0],
      destinationDeviceId: ids[1],
      sourceInterfaceId: 'eth0',
      destinationInterfaceId: 'fa0/1',
      type: 'copper-straight',
      status: 'up',
    })
    expect(result.connection.id).toMatch(/^con-/)
    expect(result.topology.devices[0]!.interfaces[0]!.status).toBe('up')
    expect(result.topology.devices[1]!.interfaces[0]!.status).toBe('up')
    expect(result.topology.devices[1]!.interfaces[1]!.status).toBe('down')
    expect(validateTopology(result.topology)).toEqual([])
  })

  it('uses a crossover cable between like devices', () => {
    const { topology, ids } = build('switch-l2', 'switch-l2')
    const result = addConnection(topology, ids[0]!, ids[1]!)
    expect(result.ok && result.connection.type).toBe('copper-cross')
  })

  it('creates a wireless link between a laptop and an access point', () => {
    const { topology, ids } = build('laptop', 'access-point')
    const result = addConnection(topology, ids[0]!, ids[1]!)
    expect(result.ok && result.connection).toMatchObject({ type: 'wireless', sourceInterfaceId: 'wlan0', destinationInterfaceId: 'wlan0' })
  })

  it('moves to the next free port for a second connection', () => {
    const { topology, ids } = build('pc', 'pc', 'switch-l2')
    const first = addConnection(topology, ids[0]!, ids[2]!)
    if (!first.ok) throw new Error('first connection failed')
    const second = addConnection(first.topology, ids[1]!, ids[2]!)
    expect(second.ok && second.connection.destinationInterfaceId).toBe('fa0/2')
  })
})

describe('invalid connections', () => {
  it('rejects a self-connection', () => {
    const { topology, ids } = build('switch-l2')
    expect(addConnection(topology, ids[0]!, ids[0]!)).toMatchObject({ ok: false, code: 'self-connection' })
  })

  it('rejects an unknown device', () => {
    const { topology, ids } = build('pc')
    expect(addConnection(topology, ids[0]!, 'dev-missing')).toMatchObject({ ok: false, code: 'unknown-device' })
  })

  it('rejects two end devices, an end device on an access point uplink and laptop to laptop', () => {
    const wired = build('pc', 'server')
    expect(addConnection(wired.topology, wired.ids[0]!, wired.ids[1]!)).toMatchObject({ ok: false, code: 'invalid-pair' })
    const ap = build('pc', 'access-point')
    expect(addConnection(ap.topology, ap.ids[0]!, ap.ids[1]!)).toMatchObject({ ok: false, code: 'invalid-pair' })
    const laptops = build('laptop', 'laptop')
    expect(addConnection(laptops.topology, laptops.ids[0]!, laptops.ids[1]!)).toMatchObject({ ok: false, code: 'invalid-pair' })
  })

  it('rejects wired and wireless ports on one link when ports are chosen explicitly', () => {
    const { topology, ids } = build('laptop', 'access-point')
    expect(planConnection(topology, ids[0]!, ids[1]!, { sourceInterfaceId: 'eth0', destinationInterfaceId: 'wlan0' })).toMatchObject({
      ok: false,
      code: 'incompatible-interface',
    })
    expect(planConnection(topology, ids[0]!, ids[1]!, { sourceInterfaceId: 'nope', destinationInterfaceId: 'wlan0' })).toMatchObject({
      ok: false,
      code: 'unknown-interface',
    })
  })

  it('rejects a port that is already in use', () => {
    const { topology, ids } = build('pc', 'pc', 'switch-l2')
    const first = addConnection(topology, ids[0]!, ids[2]!, { destinationInterfaceId: 'fa0/1' })
    if (!first.ok) throw new Error('first connection failed')
    expect(addConnection(first.topology, ids[1]!, ids[2]!, { sourceInterfaceId: 'eth0', destinationInterfaceId: 'fa0/1' })).toMatchObject({
      ok: false,
      code: 'interface-in-use',
    })
  })

  it('rejects when a device has no free Ethernet port left', () => {
    let { topology, ids } = build('router', 'pc', 'pc', 'pc')
    const server = addDevice(topology, 'server', { x: 0, y: 0 })
    topology = server.topology
    ids = [...ids, server.device.id]
    // A router has two ports: fill them with two PCs, the third PC finds none left.
    for (const pc of [ids[1]!, ids[2]!]) {
      const result = addConnection(topology, pc, ids[0]!)
      if (!result.ok) throw new Error(result.message)
      topology = result.topology
    }
    expect(addConnection(topology, ids[3]!, ids[0]!)).toMatchObject({ ok: false, code: 'no-free-interface' })
  })
})

describe('duplicate connections', () => {
  it('rejects a second link between the same two devices in either direction', () => {
    const { topology, ids } = build('pc', 'switch-l2')
    const first = addConnection(topology, ids[0]!, ids[1]!)
    if (!first.ok) throw new Error('first connection failed')
    expect(addConnection(first.topology, ids[0]!, ids[1]!)).toMatchObject({ ok: false, code: 'duplicate-connection' })
    expect(addConnection(first.topology, ids[1]!, ids[0]!)).toMatchObject({ ok: false, code: 'duplicate-connection' })
    expect(first.topology.connections).toHaveLength(1)
  })
})

describe('deletion and cleanup', () => {
  it('removes a device together with its connections and brings the peers\' ports down', () => {
    const { topology: demo } = { topology: createDemoTopology() }
    const next = removeDevice(demo, 'switch-1')
    expect(next.devices.map((d) => d.id)).not.toContain('switch-1')
    expect(next.connections.map((c) => c.id).every((id) => !id.includes('switch-1'))).toBe(true)
    expect(next.connections).toHaveLength(1)
    expect(next.devices.find((d) => d.id === 'pc-1')!.interfaces[0]!.status).toBe('down')
    expect(next.devices.find((d) => d.id === 'router-1')!.interfaces.find((i) => i.id === 'gi0/0')!.status).toBe('down')
    expect(next.devices.find((d) => d.id === 'router-1')!.interfaces.find((i) => i.id === 'gi0/1')!.status).toBe('up')
    expect(validateTopology(next)).toEqual([])
  })

  it('leaves no dangling connection after any device is deleted', () => {
    const demo = createDemoTopology()
    for (const device of demo.devices) {
      const next = removeDevice(demo, device.id)
      expect(next.connections.every((c) => c.sourceDeviceId !== device.id && c.destinationDeviceId !== device.id)).toBe(true)
      expect(validateTopology(next)).toEqual([])
    }
  })

  it('removes one connection and frees both ports', () => {
    const { topology, ids } = build('pc', 'switch-l2')
    const created = addConnection(topology, ids[0]!, ids[1]!)
    if (!created.ok) throw new Error('failed')
    const next = removeConnection(created.topology, created.connection.id)
    expect(next.connections).toEqual([])
    expect(next.devices.flatMap((d) => d.interfaces).every((i) => i.status === 'down')).toBe(true)
    expect(removeConnection(next, 'missing')).toBe(next)
  })
})

describe('device status', () => {
  it('brings links down when a device goes offline and up again when it returns', () => {
    const { topology, ids } = build('pc', 'switch-l2')
    const created = addConnection(topology, ids[0]!, ids[1]!)
    if (!created.ok) throw new Error('failed')
    const off = setDeviceStatus(created.topology, ids[0]!, 'offline')
    expect(off.connections[0]!.status).toBe('down')
    expect(off.devices[1]!.interfaces[0]!.status).toBe('down')
    const on = setDeviceStatus(off, ids[0]!, 'online')
    expect(on.connections[0]!.status).toBe('up')
    expect(on.devices[1]!.interfaces[0]!.status).toBe('up')
  })
})

describe('demo topology', () => {
  it('has three PCs, one switch, one router and one server, all tagged as demo data', () => {
    const demo = createDemoTopology()
    const count = (type: DeviceType) => demo.devices.filter((d) => d.type === type).length
    expect([count('pc'), count('switch-l2'), count('router'), count('server')]).toEqual([3, 1, 1, 1])
    expect(demo.devices.every((d) => d.origin === 'demo')).toBe(true)
    expect(validateTopology(demo)).toEqual([])
    expect(workspaceKind(demo)).toBe('demo')
    expect(workspaceKind(emptyTopology())).toBe('empty')
    const mixed = addDevice(demo, 'pc', { x: 0, y: 0 }).topology
    expect(workspaceKind(mixed)).toBe('mixed')
    expect(workspaceKind(build('pc').topology)).toBe('user')
  })
})
