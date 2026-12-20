import { describe, expect, it } from 'vitest'
import { createMemoryStorage, createSafeStorage } from '../../lib/storage'
import { LogStore } from '../logs/logStore'
import { createPacketScenario } from './scenarioTopology'
import { PacketSimulatorStore } from './simulationStore'

function makeStore() {
  const storage = createSafeStorage(createMemoryStorage)
  const logs = new LogStore(storage, 'netsim.test.logs', 500)
  return { logs, store: new PacketSimulatorStore(logs) }
}

const topology = createPacketScenario()
const REQUEST = { sourceDeviceId: 'pc-1', destinationDeviceId: 'server-1', protocol: 'icmp' } as const

/** Steps the running simulation until it finishes (bounded by a generous guard). */
function runToFinish(store: PacketSimulatorStore): void {
  for (let index = 0; index < 120; index += 1) {
    if (store.getState().status === 'finished') return
    store.stepForward(topology)
  }
}

describe('PacketSimulatorStore: generate', () => {
  it('builds a packet and waits in the ready state', () => {
    const { store } = makeStore()
    expect(store.generate(topology, REQUEST)).toEqual({ ok: true })
    const state = store.getState()
    expect(state.status).toBe('ready')
    expect(state.packet).toMatchObject({ sourceIp: '192.168.1.10', destinationIp: '192.168.2.10', ttl: 64, status: 'created' })
    expect(state.events).toEqual([])
    expect(state.request).toEqual(REQUEST)
  })

  it('rejects an impossible packet with the engine reason and stays idle', () => {
    const { store } = makeStore()
    const result = store.generate(topology, { sourceDeviceId: 'pc-1', destinationDeviceId: 'pc-1', protocol: 'icmp' })
    expect(result.ok).toBe(false)
    expect(store.getState().status).toBe('idle')
    expect(result).toMatchObject({ reason: 'same-device' })
  })

  it('records the preparation in the activity log', () => {
    const { store, logs } = makeStore()
    store.generate(topology, REQUEST)
    expect(logs.getState().entries.at(-1)).toMatchObject({ channel: 'activity', source: 'simulator', message: 'Prepared a ICMP packet from PC-1 to Server-1.' })
  })
})

describe('PacketSimulatorStore: playback', () => {
  it('runs start, pause, resume and finish', () => {
    const { store } = makeStore()
    store.generate(topology, REQUEST)
    expect(store.start(topology)).toBe(true)
    expect(store.getState().status).toBe('running')

    expect(store.pause()).toBe(true)
    expect(store.getState().status).toBe('paused')
    expect(store.resume()).toBe(true)
    expect(store.getState().status).toBe('running')

    runToFinish(store)
    const state = store.getState()
    expect(state.status).toBe('finished')
    expect(state.outcome).toMatchObject({ kind: 'delivered', hops: 2 })
    expect(state.packet?.status).toBe('delivered')
    expect(state.events.length).toBeGreaterThan(10)
    expect(state.visitedDeviceIds).toEqual(['pc-1', 'switch-1', 'router-1', 'server-1'])
  })

  it('refuses invalid transitions', () => {
    const { store } = makeStore()
    expect(store.start(topology)).toBe(false)
    expect(store.pause()).toBe(false)
    expect(store.resume()).toBe(false)
    expect(store.restart(topology)).toBe(false)
    store.generate(topology, REQUEST)
    expect(store.pause()).toBe(false)
    expect(store.resume()).toBe(false)
  })

  it('starts paused with exactly one event when Step is pressed on a fresh packet', () => {
    const { store } = makeStore()
    store.generate(topology, REQUEST)
    expect(store.stepForward(topology)).toBe(true)
    const state = store.getState()
    expect(state.status).toBe('paused')
    expect(state.events).toHaveLength(1)
    expect(state.events[0]?.kind).toBe('packet-created')
  })

  it('replays from scratch on restart', () => {
    const { store } = makeStore()
    store.generate(topology, REQUEST)
    runToFinish(store)
    const firstRunEvents = store.getState().events.length
    expect(store.restart(topology)).toBe(true)
    expect(store.getState().status).toBe('running')
    store.stepForward(topology)
    const state = store.getState()
    expect(state.events).toHaveLength(1)
    expect(state.events[0]?.kind).toBe('packet-created')
    expect(firstRunEvents).toBeGreaterThan(1)
    // A restart logs itself, so the activity feed tells the story.
    expect(store.getState().packet?.hopCount).toBe(0)
  })

  it('clears back to the idle state', () => {
    const { store } = makeStore()
    store.generate(topology, REQUEST)
    store.start(topology)
    store.clear()
    const state = store.getState()
    expect(state.status).toBe('idle')
    expect(state.packet).toBeNull()
    expect(state.events).toEqual([])
    expect(state.tables).toEqual({ arp: {}, mac: {} })
  })

  it('changes the speed and reports the tick interval', () => {
    const { store } = makeStore()
    expect(store.intervalMs).toBe(700)
    store.setSpeed('fast')
    expect(store.getState().speed).toBe('fast')
    expect(store.intervalMs).toBe(260)
  })
})

describe('PacketSimulatorStore: timeline selection', () => {
  it('follows the newest event until the user picks one', () => {
    const { store } = makeStore()
    store.generate(topology, REQUEST)
    store.stepForward(topology)
    const firstEvent = store.getState().events[0]
    store.stepForward(topology)
    expect(store.getState().selectedEventId).toBe(store.getState().events.at(-1)?.id)

    if (!firstEvent) throw new Error('missing first event')
    store.selectEvent(firstEvent.id)
    store.stepForward(topology)
    expect(store.getState().selectedEventId).toBe(firstEvent.id)

    store.selectEvent(null)
    store.stepForward(topology)
    expect(store.getState().selectedEventId).toBe(store.getState().events.at(-1)?.id)
  })

  it('logs the outcome of the run', () => {
    const { store, logs } = makeStore()
    store.generate(topology, REQUEST)
    store.start(topology)
    runToFinish(store)
    const messages = logs.getState().entries.map((entry) => entry.message)
    expect(messages).toContain('Started packet simulation 192.168.1.10 → 192.168.2.10.')
    expect(messages).toContain('Packet delivered to Server-1.')
  })
})
