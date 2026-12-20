import { describe, expect, it } from 'vitest'
import { addConnection, addDevice, emptyTopology, recomputeLinkState, setDeviceStatus, updateInterfaceConfig, updateManagementConfig, type PortChoice } from '../../engine/topology/operations'
import type { InterfaceConfig, Topology } from '../../engine/types'
import type { PacketRequest, SimulationEvent } from './packetTypes'
import { createPacket, PacketSimulation } from './packetEngine'
import { createFirewallScenario, createPacketScenario } from './scenarioTopology'

/** Connects two devices, failing the test when the Phase 2 rules reject the link. */
function connect(topology: Topology, sourceId: string, destinationId: string, choice: PortChoice = {}): Topology {
  const result = addConnection(topology, sourceId, destinationId, choice)
  if (!result.ok) throw new Error(result.message)
  return result.topology
}

/** Saves an interface configuration, failing the test when the Phase 3 validator rejects it. */
function configure(topology: Topology, deviceId: string, interfaceId: string, config: InterfaceConfig): Topology {
  const result = updateInterfaceConfig(topology, deviceId, interfaceId, config)
  if (!result.ok) throw new Error(result.message)
  return result.topology
}

function configureManagement(topology: Topology, deviceId: string, config: InterfaceConfig): Topology {
  const result = updateManagementConfig(topology, deviceId, { ipv4Address: config.ipv4Address, subnetMask: config.subnetMask })
  if (!result.ok) throw new Error(result.message)
  return result.topology
}

/** PC — router — server with two directly connected subnets, no switch in the path. */
function twoSubnetLab() {
  let topology = emptyTopology()
  const pc = addDevice(topology, 'pc', { x: 0, y: 0 })
  topology = pc.topology
  const router = addDevice(topology, 'router', { x: 200, y: 0 })
  topology = router.topology
  const server = addDevice(topology, 'server', { x: 400, y: 0 })
  topology = server.topology
  topology = connect(topology, pc.device.id, router.device.id, { destinationInterfaceId: 'gi0/0' })
  topology = connect(topology, router.device.id, server.device.id, { sourceInterfaceId: 'gi0/1' })
  topology = configure(topology, pc.device.id, 'eth0', { ipv4Address: '192.168.1.10', subnetMask: '255.255.255.0', defaultGateway: '192.168.1.1' })
  topology = configure(topology, router.device.id, 'gi0/0', { ipv4Address: '192.168.1.1', subnetMask: '255.255.255.0' })
  topology = configure(topology, router.device.id, 'gi0/1', { ipv4Address: '192.168.2.1', subnetMask: '255.255.255.0' })
  topology = configure(topology, server.device.id, 'eth0', { ipv4Address: '192.168.2.10', subnetMask: '255.255.255.0', defaultGateway: '192.168.2.1' })
  return { topology, pc: pc.device, router: router.device, server: server.device }
}

/** PC — switch — PC with one flat subnet, for switching and ARP tests. */
function switchedLan() {
  let topology = emptyTopology()
  const pc1 = addDevice(topology, 'pc', { x: 0, y: 0 })
  topology = pc1.topology
  const sw = addDevice(topology, 'switch-l2', { x: 200, y: 0 })
  topology = sw.topology
  const pc2 = addDevice(topology, 'pc', { x: 400, y: 0 })
  topology = pc2.topology
  topology = connect(topology, pc1.device.id, sw.device.id)
  topology = connect(topology, pc2.device.id, sw.device.id)
  topology = configure(topology, pc1.device.id, 'eth0', { ipv4Address: '10.0.0.1', subnetMask: '255.255.255.0' })
  topology = configure(topology, pc2.device.id, 'eth0', { ipv4Address: '10.0.0.2', subnetMask: '255.255.255.0' })
  return { topology, pc1: pc1.device, pc2: pc2.device, sw: sw.device }
}

function requestOf(source: string, destination: string): PacketRequest {
  return { sourceDeviceId: source, destinationDeviceId: destination, protocol: 'icmp' }
}

/** Steps the simulation until it finishes (bounded by a generous guard). */
function runAll(simulation: PacketSimulation, max = 120): SimulationEvent[] {
  const events: SimulationEvent[] = []
  for (let index = 0; index < max; index += 1) {
    const event = simulation.step()
    if (!event) break
    events.push(event)
  }
  return events
}

function macOf(topology: Topology, deviceId: string, interfaceId = 'eth0'): string {
  const device = topology.devices.find((candidate) => candidate.id === deviceId)
  return device?.interfaces.find((candidate) => candidate.id === interfaceId)?.macAddress ?? ''
}

describe('createPacket', () => {
  it('builds a packet for local delivery with the destination as ARP target', () => {
    const { topology, pc1, pc2 } = switchedLan()
    const result = createPacket(topology, requestOf(pc1.id, pc2.id))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.plan.localDelivery).toBe(true)
    expect(result.plan.arpTargetIp).toBe('10.0.0.2')
    expect(result.packet.sourceIp).toBe('10.0.0.1')
    expect(result.packet.destinationIp).toBe('10.0.0.2')
    expect(result.packet.ttl).toBe(64)
    expect(result.packet.status).toBe('created')
    expect(result.packet.frame?.destinationMac).toBeNull()
  })

  it('builds a cross-subnet packet via the default gateway', () => {
    const { topology, pc, server } = twoSubnetLab()
    const result = createPacket(topology, requestOf(pc.id, server.id))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.plan.localDelivery).toBe(false)
    expect(result.plan.gatewayIp).toBe('192.168.1.1')
    expect(result.plan.arpTargetIp).toBe('192.168.1.1')
    expect(result.packet.destinationIp).toBe('192.168.2.10')
  })

  it('rejects a source without any usable address', () => {
    const lan = switchedLan()
    const bare = addDevice(lan.topology, 'pc', { x: 600, y: 0 })
    expect(createPacket(bare.topology, requestOf(bare.device.id, lan.pc2.id))).toMatchObject({ ok: false, reason: 'no-source-address' })
  })

  it('rejects a cross-subnet destination when no gateway is configured', () => {
    let topology = emptyTopology()
    const pc = addDevice(topology, 'pc', { x: 0, y: 0 })
    topology = pc.topology
    const router = addDevice(topology, 'router', { x: 200, y: 0 })
    topology = router.topology
    const server = addDevice(topology, 'server', { x: 400, y: 0 })
    topology = server.topology
    topology = connect(topology, pc.device.id, router.device.id, { destinationInterfaceId: 'gi0/0' })
    topology = connect(topology, router.device.id, server.device.id, { sourceInterfaceId: 'gi0/1' })
    topology = configure(topology, pc.device.id, 'eth0', { ipv4Address: '192.168.1.10', subnetMask: '255.255.255.0' })
    topology = configure(topology, router.device.id, 'gi0/0', { ipv4Address: '192.168.1.1', subnetMask: '255.255.255.0' })
    topology = configure(topology, router.device.id, 'gi0/1', { ipv4Address: '192.168.2.1', subnetMask: '255.255.255.0' })
    topology = configure(topology, server.device.id, 'eth0', { ipv4Address: '192.168.2.10', subnetMask: '255.255.255.0' })
    expect(createPacket(topology, requestOf(pc.device.id, server.device.id))).toMatchObject({ ok: false, reason: 'no-gateway' })
  })

  it('rejects a destination without an address, the same device, unknown and offline devices, and a bad TTL', () => {
    const { topology, pc1, pc2 } = switchedLan()
    expect(createPacket(topology, requestOf('missing', pc2.id))).toMatchObject({ ok: false, reason: 'unknown-device' })
    expect(createPacket(topology, requestOf(pc1.id, pc1.id))).toMatchObject({ ok: false, reason: 'same-device' })
    expect(createPacket(topology, requestOf(pc1.id, pc2.id), { ttl: 0 })).toMatchObject({ ok: false, reason: 'invalid-ttl' })

    const asleep = setDeviceStatus(topology, pc2.id, 'offline')
    expect(createPacket(asleep, requestOf(pc1.id, pc2.id))).toMatchObject({ ok: false, reason: 'device-offline' })

    const withLone = addDevice(topology, 'pc', { x: 600, y: 0 })
    expect(createPacket(withLone.topology, requestOf(pc1.id, withLone.device.id))).toMatchObject({ ok: false, reason: 'no-destination-address' })
  })
})

describe('ARP resolution', () => {
  it('uses a warm cache without any ARP traffic', () => {
    const { topology, pc1, pc2 } = switchedLan()
    const created = createPacket(topology, requestOf(pc1.id, pc2.id))
    if (!created.ok) throw new Error(created.message)
    const simulation = new PacketSimulation(topology, created.packet, created.plan, {
      prewarmArp: { [pc1.id]: [{ ip: '10.0.0.2', mac: macOf(topology, pc2.id) }] },
    })
    const events = runAll(simulation)
    expect(simulation.outcome).toMatchObject({ kind: 'delivered' })
    expect(events.map((event) => event.kind)).not.toContain('arp-request')
    expect(events.map((event) => event.kind)).toContain('arp-cache-hit')
  })

  it('broadcasts a request, learns on both sides and resolves before sending', () => {
    const { topology, pc1, pc2, sw } = switchedLan()
    const created = createPacket(topology, requestOf(pc1.id, pc2.id))
    if (!created.ok) throw new Error(created.message)
    const simulation = new PacketSimulation(topology, created.packet, created.plan)
    const events = runAll(simulation)
    const kinds = events.map((event) => event.kind)
    expect(kinds).toContain('arp-cache-miss')
    expect(kinds).toContain('arp-request')
    expect(kinds).toContain('arp-reply')
    expect(kinds).toContain('arp-resolved')
    expect(simulation.outcome).toMatchObject({ kind: 'delivered' })

    const tables = simulation.tables
    expect(tables.arp[pc1.id]).toContainEqual({ ip: '10.0.0.2', mac: macOf(topology, pc2.id), learnedVia: 'arp-reply' })
    expect(tables.arp[pc2.id]).toContainEqual({ ip: '10.0.0.1', mac: macOf(topology, pc1.id), learnedVia: 'arp-request' })
    // The switch learned both ports during the exchange.
    expect(tables.mac[sw.id]).toContainEqual({ mac: macOf(topology, pc1.id), interfaceId: 'fa0/1' })
    expect(tables.mac[sw.id]).toContainEqual({ mac: macOf(topology, pc2.id), interfaceId: 'fa0/2' })
  })

  it('fails the packet when nobody owns the requested address', () => {
    const { topology, pc1, pc2 } = switchedLan()
    // The destination address exists, but its link was removed, so its port is down: nobody answers.
    const disconnected = recomputeLinkState({ ...topology, connections: topology.connections.slice(0, 1) })
    const created = createPacket(disconnected, requestOf(pc1.id, pc2.id))
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const simulation = new PacketSimulation(disconnected, created.packet, created.plan)
    const events = runAll(simulation)
    expect(simulation.outcome).toMatchObject({ kind: 'dropped', reason: 'arp-failed' })
    expect(events[events.length - 1]?.kind).toBe('packet-dropped')
  })
})

describe('Layer 2 switching', () => {
  it('floods unknown unicast when the switch has no table entry', () => {
    const { topology, pc1, pc2 } = switchedLan()
    const created = createPacket(topology, requestOf(pc1.id, pc2.id))
    if (!created.ok) throw new Error(created.message)
    // The host knows the destination (warm ARP cache), but the switch has seen no frame at all.
    const simulation = new PacketSimulation(topology, created.packet, created.plan, {
      prewarmArp: { [pc1.id]: [{ ip: '10.0.0.2', mac: macOf(topology, pc2.id) }] },
    })
    const events = runAll(simulation)
    const kinds = events.map((event) => event.kind)
    expect(kinds).toContain('mac-table-miss')
    expect(kinds).toContain('frame-flooded')
    expect(simulation.outcome).toMatchObject({ kind: 'delivered' })
  })

  it('forwards known unicast through exactly one port after learning', () => {
    const { topology, pc1, pc2 } = switchedLan()
    const created = createPacket(topology, requestOf(pc1.id, pc2.id))
    if (!created.ok) throw new Error(created.message)
    const simulation = new PacketSimulation(topology, created.packet, created.plan)
    const events = runAll(simulation)
    const known = events.find((event) => event.kind === 'frame-forwarded' && event.description.startsWith('Known unicast'))
    expect(known).toBeDefined()
    // The data frame leaves the switch on the port learned during the ARP exchange.
    expect(known?.details).toContainEqual({ label: 'Forwarding', value: 'known unicast — one port only' })
    expect(simulation.outcome).toMatchObject({ kind: 'delivered' })
  })

  it('delivers a packet to the management address of a switch in the same subnet', () => {
    let topology = switchedLan().topology
    const devices = topology.devices
    const pc1 = devices.find((device) => device.config.interfaces.eth0?.ipv4Address === '10.0.0.1')
    const sw = devices.find((device) => device.type === 'switch-l2')
    if (!pc1 || !sw) throw new Error('fixture broken')
    topology = configureManagement(topology, sw.id, { ipv4Address: '10.0.0.250', subnetMask: '255.255.255.0' })
    const created = createPacket(topology, requestOf(pc1.id, sw.id))
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(created.plan.destinationScope).toBe('management')
    const simulation = new PacketSimulation(topology, created.packet, created.plan)
    runAll(simulation)
    expect(simulation.outcome).toMatchObject({ kind: 'delivered' })
  })
})

describe('Layer 3 routing', () => {
  it('routes across subnets: longest-prefix match, TTL decrement, delivery', () => {
    const { topology, pc, server } = twoSubnetLab()
    const created = createPacket(topology, requestOf(pc.id, server.id))
    if (!created.ok) throw new Error(created.message)
    const simulation = new PacketSimulation(topology, created.packet, created.plan)
    const events = runAll(simulation)
    const kinds = events.map((event) => event.kind)
    expect(kinds).toContain('gateway-selected')
    expect(kinds).toContain('route-lookup')
    expect(kinds).toContain('route-matched')
    expect(kinds).toContain('ttl-decremented')
    expect(kinds).toContain('packet-delivered')
    const matched = events.find((event) => event.kind === 'route-matched')
    expect(matched?.details).toContainEqual({ label: 'Network', value: '192.168.2.0/24' })
    expect(simulation.packet.ttl).toBe(63)
    expect(simulation.outcome).toMatchObject({ kind: 'delivered', hops: 2 })
  })

  it('drops with a clear reason when the router has no route', () => {
    const { topology, pc, router, server } = twoSubnetLab()
    // Remove the router-server link: the 192.168.2.0/24 route disappears (the interface goes down).
    const oneLink = recomputeLinkState({ ...topology, connections: topology.connections.slice(0, 1) })
    const created = createPacket(oneLink, requestOf(pc.id, server.id))
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const simulation = new PacketSimulation(oneLink, created.packet, created.plan)
    const events = runAll(simulation)
    expect(simulation.outcome).toMatchObject({ kind: 'dropped', reason: 'no-route' })
    expect(events.map((event) => event.kind)).toContain('route-missing')
    void router
  })

  it('expires the packet at the first router when TTL is too low', () => {
    const { topology, pc, server } = twoSubnetLab()
    const created = createPacket(topology, requestOf(pc.id, server.id), { ttl: 1 })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const simulation = new PacketSimulation(topology, created.packet, created.plan)
    const events = runAll(simulation)
    expect(simulation.outcome).toMatchObject({ kind: 'dropped', reason: 'ttl-expired' })
    expect(events.map((event) => event.kind)).not.toContain('ttl-decremented')
    expect(events.map((event) => event.kind)).not.toContain('packet-delivered')
  })
})

describe('determinism', () => {
  it('replays the same journey for the same start state', () => {
    const { topology, pc, server } = twoSubnetLab()
    const first = createPacket(topology, requestOf(pc.id, server.id))
    const second = createPacket(topology, requestOf(pc.id, server.id))
    if (!first.ok || !second.ok) throw new Error('fixture rejected')
    const runA = runAll(new PacketSimulation(topology, first.packet, first.plan))
    const runB = runAll(new PacketSimulation(topology, second.packet, second.plan))
    expect(runA.map((event) => [event.kind, event.deviceId])).toEqual(runB.map((event) => [event.kind, event.deviceId]))
    expect(runA.map((event) => event.seq)).toEqual(runB.map((event) => event.seq))
  })
})

describe('demo scenario', () => {
  it('delivers PC-1 → Server-1 through the switch and the router', () => {
    const topology = createPacketScenario()
    const created = createPacket(topology, requestOf('pc-1', 'server-1'))
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const simulation = new PacketSimulation(topology, created.packet, created.plan)
    const events = runAll(simulation)
    expect(simulation.outcome).toMatchObject({ kind: 'delivered', hops: 2 })
    const kinds = events.map((event) => event.kind)
    expect(kinds).toContain('gateway-selected')
    expect(kinds).toContain('route-matched')
    expect(kinds).toContain('packet-delivered')
  })

  it('delivers PC-1 → PC-2 on the local subnet through the switch only', () => {
    const topology = createPacketScenario()
    const created = createPacket(topology, requestOf('pc-1', 'pc-2'))
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(created.plan.localDelivery).toBe(true)
    const simulation = new PacketSimulation(topology, created.packet, created.plan)
    runAll(simulation)
    expect(simulation.outcome).toMatchObject({ kind: 'delivered', hops: 1 })
    expect(simulation.packet.ttl).toBe(64)
  })
})

describe('firewall (Phase 5)', () => {
  it('allows permitted pings through the firewall and delivers them', () => {
    const topology = createFirewallScenario()
    const created = createPacket(topology, requestOf('pc-1', 'server-1'))
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const simulation = new PacketSimulation(topology, created.packet, created.plan)
    const events = runAll(simulation)
    const kinds = events.map((event) => event.kind)
    // hopCount counts sends by hosts and routers; the switch forwards transparently.
    expect(simulation.outcome).toMatchObject({ kind: 'delivered', hops: 2 })
    expect(kinds).toContain('firewall-check')
    expect(kinds).toContain('firewall-allowed')
    expect(kinds).not.toContain('firewall-blocked')
    expect(kinds).toContain('route-lookup')
    const allowed = events.find((event) => event.kind === 'firewall-allowed')
    expect(allowed?.details).toContainEqual({ label: 'Decided by', value: expect.stringContaining('Permit pings between the zones') })
    expect(simulation.packet.ttl).toBe(63)
  })

  it('blocks TCP into the server zone and names the deciding rule', () => {
    const topology = createFirewallScenario()
    const created = createPacket(topology, { ...requestOf('pc-1', 'server-1'), protocol: 'tcp' })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const simulation = new PacketSimulation(topology, created.packet, created.plan)
    const events = runAll(simulation)
    const kinds = events.map((event) => event.kind)
    expect(simulation.outcome).toMatchObject({ kind: 'dropped', reason: 'firewall-blocked' })
    expect(kinds).toContain('firewall-check')
    expect(kinds).toContain('firewall-blocked')
    expect(kinds).not.toContain('route-lookup')
    expect(events[events.length - 1]?.kind).toBe('packet-dropped')
    const blocked = events.find((event) => event.kind === 'firewall-blocked')
    expect(blocked?.details).toContainEqual({ label: 'Decided by', value: expect.stringContaining('Block TCP into the server zone') })
    expect(simulation.packet.currentDeviceId).toBe('firewall-1')
  })

  it('enforces the default policy when no rule matches', () => {
    const topology = createFirewallScenario()
    const hardened: Topology = {
      ...topology,
      devices: topology.devices.map((device) =>
        device.id === 'firewall-1' ? { ...device, config: { ...device.config, firewall: { rules: [], defaultAction: 'block' } } } : device,
      ),
    }
    const created = createPacket(hardened, requestOf('pc-1', 'server-1'))
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const simulation = new PacketSimulation(hardened, created.packet, created.plan)
    const events = runAll(simulation)
    expect(simulation.outcome).toMatchObject({ kind: 'dropped', reason: 'firewall-blocked' })
    const blocked = events.find((event) => event.kind === 'firewall-blocked')
    expect(blocked?.description).toContain('No rules are configured; the default policy (block) applied.')
  })

  it('skips disabled rules and falls through to later ones', () => {
    const topology = createFirewallScenario()
    const disabled: Topology = {
      ...topology,
      devices: topology.devices.map((device) => {
        if (device.id !== 'firewall-1') return device
        const rules = (device.config.firewall?.rules ?? []).map((entry) =>
          entry.description === 'Block TCP into the server zone' ? { ...entry, enabled: false } : entry,
        )
        return { ...device, config: { ...device.config, firewall: { rules, defaultAction: 'allow' } } }
      }),
    }
    const created = createPacket(disabled, { ...requestOf('pc-1', 'server-1'), protocol: 'tcp' })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const simulation = new PacketSimulation(disabled, created.packet, created.plan)
    runAll(simulation)
    expect(simulation.outcome).toMatchObject({ kind: 'delivered' })
  })
})
