import { describe, expect, it } from 'vitest'
import { validateTopologyConfig } from '../../engine/config/validation'
import { SCENARIO_CONFIG, createPacketScenario } from './scenarioTopology'

describe('createPacketScenario', () => {
  it('builds the demo network with the sample device ids', () => {
    const topology = createPacketScenario()
    expect(topology.devices.map((device) => device.id)).toEqual(['pc-1', 'pc-2', 'pc-3', 'switch-1', 'router-1', 'server-1'])
    expect(topology.connections).toHaveLength(5)
  })

  it('passes Phase 3 configuration validation without a single error', () => {
    const topology = createPacketScenario()
    const summaries = validateTopologyConfig(topology)
    for (const [deviceId, summary] of summaries) {
      expect(summary.messages, deviceId).toEqual([])
      expect(summary.valid, deviceId).toBe(true)
    }
  })

  it('follows the documented IPv4 plan', () => {
    const topology = createPacketScenario()
    const address = (deviceId: string, scope: string): string | undefined => {
      const device = topology.devices.find((candidate) => candidate.id === deviceId)
      if (scope === 'management') return device?.config.management?.ipv4Address
      return device?.config.interfaces[scope]?.ipv4Address
    }
    expect(address('pc-1', 'eth0')).toBe('192.168.1.10')
    expect(address('pc-2', 'eth0')).toBe('192.168.1.11')
    expect(address('pc-3', 'eth0')).toBe('192.168.1.12')
    expect(address('switch-1', 'management')).toBe('192.168.1.2')
    expect(address('router-1', 'gi0/0')).toBe('192.168.1.1')
    expect(address('router-1', 'gi0/1')).toBe('192.168.2.1')
    expect(address('server-1', 'eth0')).toBe('192.168.2.10')
  })

  it('gives every end device the gateway of its own subnet', () => {
    const topology = createPacketScenario()
    const gateway = (deviceId: string): string | undefined =>
      topology.devices.find((device) => device.id === deviceId)?.config.interfaces.eth0?.defaultGateway
    expect(gateway('pc-1')).toBe('192.168.1.1')
    expect(gateway('pc-2')).toBe('192.168.1.1')
    expect(gateway('pc-3')).toBe('192.168.1.1')
    expect(gateway('server-1')).toBe('192.168.2.1')
    expect(SCENARIO_CONFIG['server-1']?.interfaces?.eth0?.subnetMask).toBe('255.255.255.0')
  })

  it('returns a fresh copy on every call', () => {
    const a = createPacketScenario()
    const b = createPacketScenario()
    expect(a).toEqual(b)
    expect(a.devices[0]).not.toBe(b.devices[0])
  })
})
