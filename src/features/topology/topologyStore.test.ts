import { describe, expect, it } from 'vitest'
import { validateTopology } from '../../engine/topology/validateTopology'
import { createMemoryStorage, createSafeStorage } from '../../lib/storage'
import { STORAGE_KEYS } from '../../lib/storageKeys'
import { LogStore } from '../logs/logStore'
import { HISTORY_LIMIT, TopologyStore } from './topologyStore'

function makeStore() {
  const backing = createMemoryStorage()
  const storage = createSafeStorage(() => backing)
  const logs = new LogStore(storage, 'netsim.test.logs', 500)
  return { backing, storage, logs, store: new TopologyStore(storage, logs) }
}

const at = (x: number, y = 0) => ({ x, y })

describe('TopologyStore: devices and selection', () => {
  it('starts empty with nothing to undo or redo', () => {
    const { store } = makeStore()
    expect(store.topology.devices).toEqual([])
    expect(store.canUndo).toBe(false)
    expect(store.canRedo).toBe(false)
    expect(store.getState().loadStatus).toBe('empty')
  })

  it('adds devices, selects the new one and logs the action', () => {
    const { store, logs } = makeStore()
    const pc = store.addDevice('pc', at(10, 20))
    expect(store.topology.devices.map((d) => d.name)).toEqual(['PC-1'])
    expect(store.getState().selectedDeviceId).toBe(pc.id)
    expect(logs.getState().entries.some((e) => e.message === 'Added PC-1.')).toBe(true)
  })

  it('deletes a device with its connections and clears its selection', () => {
    const { store } = makeStore()
    const pc = store.addDevice('pc', at(0))
    const sw = store.addDevice('switch-l2', at(200))
    expect(store.connect(pc.id, sw.id).ok).toBe(true)
    expect(store.deleteDevice(pc.id)).toBe(true)
    expect(store.topology.devices.map((d) => d.id)).toEqual([sw.id])
    expect(store.topology.connections).toEqual([])
    expect(store.getState().selectedDeviceId).toBeNull()
    expect(validateTopology(store.topology)).toEqual([])
  })

  it('returns false when deleting or disconnecting something that does not exist', () => {
    const { store } = makeStore()
    expect(store.deleteDevice('missing')).toBe(false)
    expect(store.disconnect('missing')).toBe(false)
    expect(store.deleteSelection()).toBe(false)
  })

  it('deletes the selected device or connection through deleteSelection', () => {
    const { store } = makeStore()
    const pc = store.addDevice('pc', at(0))
    const sw = store.addDevice('switch-l2', at(200))
    const link = store.connect(pc.id, sw.id)
    expect(store.getState().selectedConnectionId).toBe(link.connection?.id)
    expect(store.deleteSelection()).toBe(true)
    expect(store.topology.connections).toEqual([])
    store.selectDevice(pc.id)
    expect(store.deleteSelection()).toBe(true)
    expect(store.topology.devices.map((d) => d.id)).toEqual([sw.id])
  })

  it('ignores a selection of an unknown id', () => {
    const { store } = makeStore()
    store.addDevice('pc', at(0))
    store.selectDevice('missing')
    expect(store.getState().selectedDeviceId).toBeNull()
    store.selectConnection('missing')
    expect(store.getState().selectedConnectionId).toBeNull()
  })

  it('renames, rejects a duplicate name and sets the status', () => {
    const { store } = makeStore()
    const a = store.addDevice('pc', at(0))
    const b = store.addDevice('pc', at(100))
    expect(store.renameDevice(a.id, 'Alice')).toEqual({ ok: true })
    expect(store.renameDevice(b.id, 'alice').ok).toBe(false)
    expect(store.renameDevice(b.id, '   ').ok).toBe(false)
    store.setDeviceStatus(a.id, 'offline')
    expect(store.topology.devices.find((d) => d.id === a.id)?.status).toBe('offline')
  })
})

describe('TopologyStore: connections', () => {
  it('connects two devices and selects the connection', () => {
    const { store } = makeStore()
    const pc = store.addDevice('pc', at(0))
    const sw = store.addDevice('switch-l2', at(200))
    const result = store.connect(pc.id, sw.id)
    expect(result.ok).toBe(true)
    expect(store.topology.connections).toHaveLength(1)
    expect(store.getState().selectedConnectionId).toBe(result.connection?.id)
    expect(validateTopology(store.topology)).toEqual([])
  })

  it('rejects invalid connections without changing the workspace or the history', () => {
    const { store, logs } = makeStore()
    const a = store.addDevice('pc', at(0))
    const b = store.addDevice('pc', at(100))
    const before = store.topology
    const undoDepth = store.getState().past.length

    const self = store.connect(a.id, a.id)
    const endToEnd = store.connect(a.id, b.id)
    const unknown = store.connect(a.id, 'missing')
    for (const result of [self, endToEnd, unknown]) expect(result.ok).toBe(false)

    expect(store.topology).toBe(before)
    expect(store.getState().past).toHaveLength(undoDepth)
    expect(logs.getState().entries.filter((e) => e.message === 'Connection rejected.')).toHaveLength(3)
  })

  it('rejects a duplicate connection in either direction', () => {
    const { store } = makeStore()
    const pc = store.addDevice('pc', at(0))
    const sw = store.addDevice('switch-l2', at(200))
    expect(store.connect(pc.id, sw.id).ok).toBe(true)
    expect(store.connect(pc.id, sw.id).ok).toBe(false)
    expect(store.connect(sw.id, pc.id).ok).toBe(false)
    expect(store.topology.connections).toHaveLength(1)
  })
})

describe('TopologyStore: undo and redo', () => {
  it('undoes and redoes an added device', () => {
    const { store } = makeStore()
    store.addDevice('pc', at(0))
    expect(store.canUndo).toBe(true)
    expect(store.undo()).toBe(true)
    expect(store.topology.devices).toEqual([])
    expect(store.canRedo).toBe(true)
    expect(store.redo()).toBe(true)
    expect(store.topology.devices.map((d) => d.name)).toEqual(['PC-1'])
    expect(store.canRedo).toBe(false)
  })

  it('returns false when there is nothing to undo or redo', () => {
    const { store } = makeStore()
    expect(store.undo()).toBe(false)
    expect(store.redo()).toBe(false)
  })

  it('undoes a connection and a deletion in order', () => {
    const { store } = makeStore()
    const pc = store.addDevice('pc', at(0))
    const sw = store.addDevice('switch-l2', at(200))
    store.connect(pc.id, sw.id)
    store.deleteDevice(pc.id)
    expect(store.undo()).toBe(true)
    expect(store.topology.devices).toHaveLength(2)
    expect(store.topology.connections).toHaveLength(1)
    expect(store.undo()).toBe(true)
    expect(store.topology.connections).toEqual([])
    expect(validateTopology(store.topology)).toEqual([])
  })

  it('drops the redo stack after a new edit', () => {
    const { store } = makeStore()
    store.addDevice('pc', at(0))
    store.undo()
    expect(store.canRedo).toBe(true)
    store.addDevice('server', at(0))
    expect(store.canRedo).toBe(false)
  })

  it('clears the selection of a device that an undo removed', () => {
    const { store } = makeStore()
    const pc = store.addDevice('pc', at(0))
    expect(store.getState().selectedDeviceId).toBe(pc.id)
    store.undo()
    expect(store.getState().selectedDeviceId).toBeNull()
  })

  it('keeps at most HISTORY_LIMIT undo steps', () => {
    const { store } = makeStore()
    for (let i = 0; i < HISTORY_LIMIT + 5; i += 1) store.addDevice('pc', at(i))
    expect(store.getState().past).toHaveLength(HISTORY_LIMIT)
  })

  it('records a whole drag as one undo step and saves only when it ends', () => {
    const { store, backing } = makeStore()
    const pc = store.addDevice('pc', at(0))
    const depth = store.getState().past.length
    const savedBefore = backing.getItem(STORAGE_KEYS.workspace)

    store.previewMove({ [pc.id]: at(50, 50) })
    store.previewMove({ [pc.id]: at(120, 80) })
    expect(store.getState().past).toHaveLength(depth)
    expect(backing.getItem(STORAGE_KEYS.workspace)).toBe(savedBefore)

    store.endDrag()
    expect(store.getState().past).toHaveLength(depth + 1)
    expect(store.topology.devices[0]?.position).toEqual(at(120, 80))
    expect(backing.getItem(STORAGE_KEYS.workspace)).not.toBe(savedBefore)

    store.undo()
    expect(store.topology.devices[0]?.position).toEqual(at(0))
  })
})

describe('TopologyStore: demo workspace and clearing', () => {
  it('loads the demo network and undoes it', () => {
    const { store } = makeStore()
    store.loadDemo()
    expect(store.topology.devices).toHaveLength(6)
    expect(validateTopology(store.topology)).toEqual([])
    store.undo()
    expect(store.topology.devices).toEqual([])
  })

  it('clears the workspace as an undoable step and ignores clearing an empty one', () => {
    const { store } = makeStore()
    store.clear()
    expect(store.canUndo).toBe(false)
    store.loadDemo()
    store.clear()
    expect(store.topology.devices).toEqual([])
    store.undo()
    expect(store.topology.devices).toHaveLength(6)
  })
})

describe('TopologyStore: persistence', () => {
  it('saves every edit and restores it in a new store on the same storage', () => {
    const first = makeStore()
    const pc = first.store.addDevice('pc', at(10, 20))
    const sw = first.store.addDevice('switch-l2', at(300, 20))
    first.store.connect(pc.id, sw.id)
    expect(first.store.getState().savedAt).not.toBeNull()

    const second = new TopologyStore(first.storage, first.logs)
    expect(second.getState().loadStatus).toBe('restored')
    expect(second.topology).toEqual(first.store.topology)
    expect(second.canUndo).toBe(false)
  })

  it('restores the demo workspace after a reload', () => {
    const first = makeStore()
    first.store.loadDemo()
    const second = new TopologyStore(first.storage)
    expect(second.topology.devices).toHaveLength(6)
    expect(second.topology.connections).toHaveLength(first.store.topology.connections.length)
  })

  it('starts empty and reports corrupt data instead of throwing', () => {
    const { backing, storage, logs } = makeStore()
    backing.setItem(STORAGE_KEYS.workspace, '{not json')
    const store = new TopologyStore(storage, logs)
    expect(store.getState().loadStatus).toBe('corrupt')
    expect(store.topology.devices).toEqual([])
    expect(logs.getState().entries.some((e) => e.level === 'warning')).toBe(true)
  })

  it('persists undo and redo results', () => {
    const first = makeStore()
    first.store.addDevice('pc', at(0))
    first.store.undo()
    expect(new TopologyStore(first.storage).topology.devices).toEqual([])
    first.store.redo()
    expect(new TopologyStore(first.storage).topology.devices).toHaveLength(1)
  })
})

describe('TopologyStore: Phase 3 configuration', () => {
  it('supports undo, redo, and persistence for interface and management configuration', () => {
    const first = makeStore()
    const pc = first.store.addDevice('pc', at(0))
    const sw = first.store.addDevice('switch-l2', at(200))
    first.store.connect(pc.id, sw.id)

    const ipResult = first.store.updateInterfaceConfig(pc.id, 'eth0', {
      ipv4Address: '192.168.1.10',
      subnetMask: '255.255.255.0',
      defaultGateway: '192.168.1.1',
      description: 'Primary NIC',
    })
    expect(ipResult.ok).toBe(true)

    const mgmtResult = first.store.updateManagementConfig(sw.id, {
      ipv4Address: '192.168.1.2',
      subnetMask: '255.255.255.0',
    })
    expect(mgmtResult.ok).toBe(true)

    // Persists across store reload
    const reloaded = new TopologyStore(first.storage)
    expect(reloaded.topology.devices.find((d) => d.id === pc.id)?.config.interfaces.eth0).toEqual({
      ipv4Address: '192.168.1.10',
      subnetMask: '255.255.255.0',
      defaultGateway: '192.168.1.1',
      description: 'Primary NIC',
    })
    expect(reloaded.topology.devices.find((d) => d.id === sw.id)?.config.management).toEqual({
      ipv4Address: '192.168.1.2',
      subnetMask: '255.255.255.0',
    })

    // Undo/redo management config
    first.store.undo()
    expect(first.store.topology.devices.find((d) => d.id === sw.id)?.config.management).toBeUndefined()
    first.store.redo()
    expect(first.store.topology.devices.find((d) => d.id === sw.id)?.config.management?.ipv4Address).toBe('192.168.1.2')

    // Interface disable/enable is undoable and updates link state
    first.store.setInterfaceEnabled(pc.id, 'eth0', false)
    expect(first.store.topology.connections[0]?.status).toBe('down')
    first.store.undo()
    expect(first.store.topology.connections[0]?.status).toBe('up')
    first.store.redo()
    expect(first.store.topology.connections[0]?.status).toBe('down')
  })

  it('rejects duplicate IP configuration without modifying history', () => {
    const { store } = makeStore()
    const pc1 = store.addDevice('pc', at(0))
    const pc2 = store.addDevice('pc', at(200))
    expect(
      store.updateInterfaceConfig(pc1.id, 'eth0', {
        ipv4Address: '10.0.0.10',
        subnetMask: '255.255.255.0',
      }).ok,
    ).toBe(true)
    const pastBefore = store.getState().past.length
    const rejected = store.updateInterfaceConfig(pc2.id, 'eth0', {
      ipv4Address: '10.0.0.10',
      subnetMask: '255.255.255.0',
    })
    expect(rejected.ok).toBe(false)
    expect(store.getState().past.length).toBe(pastBefore)
  })
})

describe('TopologyStore: firewall rules (Phase 5)', () => {
  it('saves a valid rule list as one undoable step and logs it', () => {
    const { store, logs } = makeStore()
    const fw = store.addDevice('firewall', at(0))
    const config: import('../../engine/types').FirewallConfig = {
      rules: [{ id: 'fw-1', action: 'block', protocol: 'tcp', sourceNetwork: '10.0.0.0/8', destinationNetwork: 'any', enabled: true, description: 'no tcp' }],
      defaultAction: 'allow',
    }
    expect(store.updateFirewallConfig(fw.id, config)).toEqual({ ok: true })
    expect(store.topology.devices[0]?.config.firewall?.rules).toHaveLength(1)
    expect(store.canUndo).toBe(true)
    expect(logs.getState().entries.at(-1)).toMatchObject({ level: 'success', source: 'topology', message: 'Saved firewall rules for Firewall-1.' })
    store.undo()
    expect(store.topology.devices[0]?.config.firewall).toBeUndefined()
  })

  it('rejects invalid networks and non-firewall devices', () => {
    const { store } = makeStore()
    const pc = store.addDevice('pc', at(0))
    const fw = store.addDevice('firewall', at(200))
    expect(store.updateFirewallConfig(pc.id, { rules: [], defaultAction: 'allow' }).ok).toBe(false)
    const result = store.updateFirewallConfig(fw.id, {
      rules: [{ id: 'fw-1', action: 'block', protocol: 'any', sourceNetwork: '192.168.1.300', destinationNetwork: 'any', enabled: true }],
      defaultAction: 'allow',
    })
    expect(result.ok).toBe(false)
    expect(store.topology.devices[1]?.config.firewall).toBeUndefined()
  })

  it('loads the firewall demo scenario with a configured firewall', () => {
    const { store } = makeStore()
    store.loadFirewallScenario()
    const firewall = store.topology.devices.find((device) => device.id === 'firewall-1')
    expect(firewall?.config.firewall?.rules).toHaveLength(2)
    expect(firewall?.config.firewall?.defaultAction).toBe('allow')
    expect(store.topology.connections).toHaveLength(5)
    expect(validateTopology(store.topology)).toEqual([])
  })
})
