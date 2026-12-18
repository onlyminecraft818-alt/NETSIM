import { describe, expect, it } from 'vitest'
import { createDemoTopology } from '../../engine/topology/demoTopology'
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
})
