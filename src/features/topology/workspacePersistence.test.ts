import { describe, expect, it } from 'vitest'
import { createDemoTopology } from '../../engine/topology/demoTopology'
import { createFirewallScenario } from '../packets/scenarioTopology'
import { emptyTopology } from '../../engine/topology/operations'
import { validateTopology } from '../../engine/topology/validateTopology'
import { createMemoryStorage, createSafeStorage } from '../../lib/storage'
import { STORAGE_KEYS } from '../../lib/storageKeys'
import { clearSavedWorkspace, decodeTopology, loadWorkspace, saveWorkspace, WORKSPACE_VERSION } from './workspacePersistence'

const fresh = () => {
  const backing = createMemoryStorage()
  return { backing, storage: createSafeStorage(() => backing) }
}

describe('workspace persistence', () => {
  it('reports an empty workspace when nothing is saved', () => {
    const { storage } = fresh()
    expect(loadWorkspace(storage, emptyTopology)).toEqual({ topology: emptyTopology(), status: 'empty', dropped: 0 })
  })

  it('round-trips the demo topology unchanged', () => {
    const { storage } = fresh()
    const demo = createDemoTopology()
    expect(saveWorkspace(storage, demo, 1234)).toBe(true)
    const loaded = loadWorkspace(storage, emptyTopology)
    expect(loaded.status).toBe('restored')
    expect(loaded.topology).toEqual(demo)
    expect(validateTopology(loaded.topology)).toEqual([])
  })

  it('writes a versioned envelope', () => {
    const { storage, backing } = fresh()
    saveWorkspace(storage, emptyTopology(), 99)
    expect(JSON.parse(backing.getItem(STORAGE_KEYS.workspace) ?? '{}')).toMatchObject({ version: WORKSPACE_VERSION, savedAt: 99 })
  })

  it('treats unparsable and structurally wrong data as corrupt', () => {
    for (const bad of ['{nope', '"text"', '{"topology":5}', '{"topology":{"devices":1,"connections":[]}}']) {
      const { storage, backing } = fresh()
      backing.setItem(STORAGE_KEYS.workspace, bad)
      const loaded = loadWorkspace(storage, emptyTopology)
      expect(loaded.status).toBe('corrupt')
      expect(loaded.topology).toEqual(emptyTopology())
    }
  })

  it('keeps valid items and counts the invalid ones it drops', () => {
    const demo = createDemoTopology()
    const raw = JSON.parse(JSON.stringify({ topology: demo })) as { topology: { devices: unknown[]; connections: unknown[] } }
    raw.topology.devices.push({ id: 'broken' }, null)
    raw.topology.connections.push({ id: 'dangling', sourceDeviceId: 'x', sourceInterfaceId: 'y', destinationDeviceId: 'z', destinationInterfaceId: 'w' })
    const decoded = decodeTopology(raw)
    expect(decoded?.dropped).toBe(3)
    expect(decoded?.topology.devices).toHaveLength(demo.devices.length)
    expect(decoded?.topology.connections).toHaveLength(demo.connections.length)
  })

  it('drops duplicate device ids and duplicate names', () => {
    const demo = createDemoTopology()
    const first = demo.devices[0]!
    const raw = { topology: { devices: [...demo.devices, first, { ...first, id: 'other-id' }], connections: demo.connections } }
    expect(decodeTopology(raw)?.dropped).toBe(2)
  })

  it('recovers a partly invalid saved workspace', () => {
    const { storage, backing } = fresh()
    const demo = createDemoTopology()
    backing.setItem(STORAGE_KEYS.workspace, JSON.stringify({ topology: { devices: [...demo.devices, { id: 'bad' }], connections: demo.connections } }))
    const loaded = loadWorkspace(storage, emptyTopology)
    expect(loaded.status).toBe('recovered')
    expect(loaded.dropped).toBe(1)
  })

  it('clears the saved workspace', () => {
    const { storage } = fresh()
    saveWorkspace(storage, createDemoTopology())
    clearSavedWorkspace(storage)
    expect(loadWorkspace(storage, emptyTopology).status).toBe('empty')
  })

  it('loads legacy Phase 1/2 saved topologies missing config, description, or management fields', () => {
    const { storage, backing } = fresh()
    const legacy = {
      version: 1,
      savedAt: 100,
      topology: {
        devices: [
          {
            id: 'legacy-pc',
            name: 'PC-1',
            type: 'pc',
            position: { x: 10, y: 20 },
            status: 'online',
            interfaces: [
              { id: 'eth0', name: 'Ethernet0', kind: 'ethernet', status: 'down', macAddress: '02:00:00:01:01:00' },
            ],
            // intentionally omit `config` to simulate older saved data
          },
          {
            id: 'legacy-sw',
            name: 'Switch-1',
            type: 'switch-l2',
            position: { x: 200, y: 20 },
            status: 'online',
            interfaces: [
              { id: 'fa0/1', name: 'FastEthernet0/1', kind: 'ethernet', status: 'down', macAddress: '02:00:00:02:01:00' },
            ],
            config: { interfaces: {} },
          },
        ],
        connections: [],
      },
    }
    backing.setItem(STORAGE_KEYS.workspace, JSON.stringify(legacy))
    const loaded = loadWorkspace(storage, emptyTopology)
    expect(loaded.status).toBe('restored')
    expect(loaded.topology.devices).toHaveLength(2)
    expect(loaded.topology.devices[0]?.config).toEqual({ interfaces: {} })
    expect(loaded.topology.devices[1]?.config).toEqual({ interfaces: {} })
  })

  it('persists Phase 3 interface descriptions and switch management configuration', () => {
    const { storage } = fresh()
    const demo = createDemoTopology()
    const router = demo.devices.find((d) => d.id === 'router-1')!
    const sw = demo.devices.find((d) => d.id === 'switch-1')!
    router.config.interfaces['gi0/0'] = {
      ipv4Address: '192.168.1.1',
      subnetMask: '255.255.255.0',
      description: 'LAN gateway',
    }
    sw.config.management = {
      ipv4Address: '192.168.1.2',
      subnetMask: '255.255.255.0',
      defaultGateway: '192.168.1.1',
    }
    expect(saveWorkspace(storage, demo, 4321)).toBe(true)
    const loaded = loadWorkspace(storage, emptyTopology)
    expect(loaded.status).toBe('restored')
    expect(loaded.topology.devices.find((d) => d.id === 'router-1')?.config.interfaces['gi0/0']).toEqual({
      ipv4Address: '192.168.1.1',
      subnetMask: '255.255.255.0',
      description: 'LAN gateway',
    })
    expect(loaded.topology.devices.find((d) => d.id === 'switch-1')?.config.management).toEqual({
      ipv4Address: '192.168.1.2',
      subnetMask: '255.255.255.0',
      defaultGateway: '192.168.1.1',
    })
  })
})

describe('workspace persistence: firewall rules (Phase 5)', () => {
  it('round-trips the firewall scenario including its rule list', () => {
    const { storage } = fresh()
    const scenario = createFirewallScenario()
    expect(saveWorkspace(storage, scenario, 5)).toBe(true)
    const loaded = loadWorkspace(storage, emptyTopology)
    expect(loaded.status).toBe('restored')
    const firewall = loaded.topology.devices.find((device) => device.id === 'firewall-1')
    expect(firewall?.config.firewall?.rules).toEqual(scenario.devices.find((device) => device.id === 'firewall-1')?.config.firewall?.rules)
  })

  it('drops malformed firewall rules instead of failing the load', () => {
    const { backing } = fresh()
    const scenario = createFirewallScenario()
    const raw = JSON.parse(JSON.stringify({ topology: scenario })) as { topology: { devices: { id: string; config: Record<string, unknown> }[] } }
    const firewall = raw.topology.devices.find((device) => device.id === 'firewall-1')
    if (!firewall) throw new Error('fixture broken')
    firewall.config.firewall = {
      rules: [{ id: 'keep', action: 'allow', protocol: 'icmp' }, { action: 'explode' }, 42],
      defaultAction: 'allow',
    }
    backing.setItem(STORAGE_KEYS.workspace, JSON.stringify({ version: 1, savedAt: 0, topology: raw.topology }))
    const loaded = loadWorkspace(createSafeStorage(() => backing), emptyTopology)
    expect(loaded.status).toBe('restored')
    expect(loaded.topology.devices.find((device) => device.id === 'firewall-1')?.config.firewall?.rules.map((rule) => rule.id)).toEqual(['keep'])
  })

  it('keeps workspaces without firewall configuration untouched', () => {
    const { storage } = fresh()
    const demo = createDemoTopology()
    saveWorkspace(storage, demo, 7)
    const loaded = loadWorkspace(storage, emptyTopology)
    expect(loaded.topology.devices.every((device) => device.config.firewall === undefined)).toBe(true)
  })
})
