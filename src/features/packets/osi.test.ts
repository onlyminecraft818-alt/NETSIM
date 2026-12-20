import { describe, expect, it } from 'vitest'
import type { Packet, SimulationEvent } from './packetTypes'
import { eventLayerExplanation, osiLayers } from './osi'

const packet: Packet = {
  id: 'pkt-1',
  sourceDeviceId: 'pc-1',
  destinationDeviceId: 'server-1',
  sourceIp: '192.168.1.10',
  destinationIp: '192.168.2.10',
  protocol: 'icmp',
  ttl: 63,
  initialTtl: 64,
  hopCount: 2,
  currentDeviceId: 'router-1',
  currentInterfaceId: 'gi0/0',
  status: 'in-transit',
  frame: { sourceMac: '02:00:00:04:01:00', destinationMac: '02:00:00:05:01:00' },
  createdAt: 0,
}

function event(layer: 1 | 2 | 3, kind: SimulationEvent['kind'], title: string): SimulationEvent {
  return { id: 'evt-1', seq: 1, kind, layer, deviceId: 'router-1', title, description: 'x', details: [] }
}

describe('osiLayers', () => {
  it('describes all seven layers in order', () => {
    const layers = osiLayers(packet, null)
    expect(layers.map((info) => info.layer)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(layers.map((info) => info.name)).toEqual(['Physical', 'Data Link', 'Network', 'Transport', 'Session', 'Presentation', 'Application'])
  })

  it('shows the real packet fields at layers 2 and 3', () => {
    const [, dataLink, network] = osiLayers(packet, null)
    expect(dataLink?.fields).toContainEqual({ label: 'Source MAC', value: '02:00:00:04:01:00' })
    expect(network?.fields).toContainEqual({ label: 'TTL', value: '63 of 64' })
    expect(network?.fields).toContainEqual({ label: 'Protocol number', value: '1' })
  })

  it('explains honestly that ICMP has no ports and that upper layers are not simulated', () => {
    const [, , , transport, session, presentation, application] = osiLayers(packet, null)
    expect(transport?.involved).toBe(false)
    expect(transport?.fields.some((field) => field.value.includes('no ports'))).toBe(true)
    expect(session?.involved).toBe(false)
    expect(presentation?.involved).toBe(false)
    expect(application?.involved).toBe(false)
  })

  it('marks transport as involved for TCP and UDP while stating that ports are not simulated', () => {
    for (const protocol of ['tcp', 'udp'] as const) {
      const [, , , transport] = osiLayers({ ...packet, protocol }, null)
      expect(transport?.involved).toBe(true)
      expect(transport?.fields.some((field) => field.value.includes('not simulated'))).toBe(true)
    }
  })

  it('surfaces the current Layer 2 decision of the selected event', () => {
    const [, dataLink] = osiLayers(packet, event(2, 'frame-forwarded', 'Frame forwarded'))
    expect(dataLink?.fields).toContainEqual({ label: 'Current decision', value: 'Frame forwarded' })
    const [, , network] = osiLayers(packet, event(2, 'frame-forwarded', 'Frame forwarded'))
    expect(network?.fields.some((field) => field.label === 'Current decision')).toBe(false)
  })
})

describe('eventLayerExplanation', () => {
  it('explains what a layer number means for the event at hand', () => {
    expect(eventLayerExplanation(event(1, 'link-down', 'x'))).toContain('Layer 1')
    expect(eventLayerExplanation(event(2, 'mac-learned', 'x'))).toContain('Layer 2')
    expect(eventLayerExplanation(event(3, 'route-matched', 'x'))).toContain('Layer 3')
  })
})
