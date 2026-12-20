import { createDeviceInterfaces } from '../../engine/catalog/deviceCatalog'
import type { Connection, Device, FirewallConfig, InterfaceConfig, ManagementConfig, Point, Topology } from '../../engine/types'
import { createSampleTopology } from '../../engine/topology/sampleTopology'

/**
 * The packet simulator's ready-to-run scenario: the demo network (three PCs,
 * one switch, one router, one server) with a complete Phase 3 IPv4 plan.
 *
 * The workspace demo network is unconfigured on purpose — Phase 3 lets
 * students do the addressing themselves. The simulator needs a working
 * baseline, so this scenario adds one: subnet 192.168.1.0/24 on the left of
 * Router-1 and 192.168.2.0/24 on the right, each host pointing at its router
 * interface as default gateway. Loading it writes the same topology the
 * workspace stores, so the two sections always show one network.
 */

/** Human name of the scenario, shown in buttons and log entries. */
export const SCENARIO_NAME = 'Configured demo network'

/** Per-device IPv4 plan of the scenario, keyed by the sample device ids. */
export const SCENARIO_CONFIG: Record<string, { interfaces?: Record<string, InterfaceConfig>; management?: ManagementConfig }> = {
  'pc-1': { interfaces: { eth0: { ipv4Address: '192.168.1.10', subnetMask: '255.255.255.0', defaultGateway: '192.168.1.1' } } },
  'pc-2': { interfaces: { eth0: { ipv4Address: '192.168.1.11', subnetMask: '255.255.255.0', defaultGateway: '192.168.1.1' } } },
  'pc-3': { interfaces: { eth0: { ipv4Address: '192.168.1.12', subnetMask: '255.255.255.0', defaultGateway: '192.168.1.1' } } },
  'switch-1': { management: { ipv4Address: '192.168.1.2', subnetMask: '255.255.255.0', defaultGateway: '192.168.1.1' } },
  'router-1': { interfaces: { 'gi0/0': { ipv4Address: '192.168.1.1', subnetMask: '255.255.255.0' }, 'gi0/1': { ipv4Address: '192.168.2.1', subnetMask: '255.255.255.0' } } },
  'server-1': { interfaces: { eth0: { ipv4Address: '192.168.2.10', subnetMask: '255.255.255.0', defaultGateway: '192.168.2.1' } } },
}

/** Builds a fresh copy of the configured demo scenario. Deterministic ids. */
export function createPacketScenario(): Topology {
  const topology = createSampleTopology()
  return {
    ...topology,
    devices: topology.devices.map((device) => {
      const plan = SCENARIO_CONFIG[device.id]
      if (!plan) return device
      return { ...device, config: { interfaces: { ...plan.interfaces }, ...(plan.management ? { management: plan.management } : {}) } }
    }),
  }
}

/** Human name of the firewall scenario, shown in buttons and log entries. */
export const FIREWALL_SCENARIO_NAME = 'Firewall demo scenario'

interface FirewallScenarioRule {
  action: 'allow' | 'block'
  protocol: 'any' | 'icmp' | 'tcp' | 'udp'
  sourceNetwork: string
  destinationNetwork: string
  description: string
}

/**
 * The ordered rule list of the firewall scenario: pings between the zones are
 * permitted, TCP into the server zone is blocked, everything else falls
 * through to the default policy (allow).
 */
export const FIREWALL_SCENARIO_RULES: readonly FirewallScenarioRule[] = [
  { action: 'allow', protocol: 'icmp', sourceNetwork: 'any', destinationNetwork: 'any', description: 'Permit pings between the zones' },
  { action: 'block', protocol: 'tcp', sourceNetwork: '192.168.10.0/24', destinationNetwork: '192.168.20.10/32', description: 'Block TCP into the server zone' },
]

/** Per-device IPv4 plan of the firewall scenario, keyed by device id. */
export const FIREWALL_SCENARIO_CONFIG: Record<string, { interfaces?: Record<string, InterfaceConfig>; management?: ManagementConfig; firewall?: FirewallConfig }> = {
  'pc-1': { interfaces: { eth0: { ipv4Address: '192.168.10.10', subnetMask: '255.255.255.0', defaultGateway: '192.168.10.1' } } },
  'pc-2': { interfaces: { eth0: { ipv4Address: '192.168.10.11', subnetMask: '255.255.255.0', defaultGateway: '192.168.10.1' } } },
  'pc-3': { interfaces: { eth0: { ipv4Address: '192.168.10.12', subnetMask: '255.255.255.0', defaultGateway: '192.168.10.1' } } },
  'switch-1': { management: { ipv4Address: '192.168.10.2', subnetMask: '255.255.255.0', defaultGateway: '192.168.10.1' } },
  'firewall-1': {
    interfaces: {
      'gi0/0': { ipv4Address: '192.168.10.1', subnetMask: '255.255.255.0', description: 'Inside interface — office zone' },
      'gi0/1': { ipv4Address: '192.168.20.1', subnetMask: '255.255.255.0', description: 'Outside interface — server zone' },
    },
    firewall: {
      rules: FIREWALL_SCENARIO_RULES.map((rule, index) => ({
        id: `fw-scenario-${index + 1}`,
        action: rule.action,
        protocol: rule.protocol,
        sourceNetwork: rule.sourceNetwork,
        destinationNetwork: rule.destinationNetwork,
        enabled: true,
        description: rule.description,
      })),
      defaultAction: 'allow' as const,
    },
  },
  'server-1': { interfaces: { eth0: { ipv4Address: '192.168.20.10', subnetMask: '255.255.255.0', defaultGateway: '192.168.20.1' } } },
}

/** Devices of the firewall scenario: three PCs, one switch, one firewall, one server. */
const FIREWALL_SCENARIO_DEVICES: readonly { id: string; name: string; type: Device['type']; position: Point; ordinal: number }[] = [
  { id: 'pc-1', name: 'PC-1', type: 'pc', position: { x: 0, y: 0 }, ordinal: 1 },
  { id: 'pc-2', name: 'PC-2', type: 'pc', position: { x: 0, y: 150 }, ordinal: 2 },
  { id: 'pc-3', name: 'PC-3', type: 'pc', position: { x: 0, y: 300 }, ordinal: 3 },
  { id: 'switch-1', name: 'Switch-1', type: 'switch-l2', position: { x: 260, y: 150 }, ordinal: 4 },
  { id: 'firewall-1', name: 'Firewall-1', type: 'firewall', position: { x: 520, y: 0 }, ordinal: 5 },
  { id: 'server-1', name: 'Server-1', type: 'server', position: { x: 520, y: 300 }, ordinal: 6 },
]

/** Links of the firewall scenario: the firewall sits between the two zones. */
const FIREWALL_SCENARIO_LINKS: readonly (readonly [string, string, string, string])[] = [
  ['pc-1', 'eth0', 'switch-1', 'fa0/1'],
  ['pc-2', 'eth0', 'switch-1', 'fa0/2'],
  ['pc-3', 'eth0', 'switch-1', 'fa0/3'],
  ['switch-1', 'gi0/1', 'firewall-1', 'gi0/0'],
  ['firewall-1', 'gi0/1', 'server-1', 'eth0'],
]

function bringInterfaceUp(devices: Device[], deviceId: string, interfaceId: string): void {
  const device = devices.find((candidate) => candidate.id === deviceId)
  const networkInterface = device?.interfaces.find((candidate) => candidate.id === interfaceId)
  if (device && networkInterface) networkInterface.status = 'up'
}

/**
 * Builds a fresh copy of the firewall scenario: two zones separated by
 * Firewall-1 with a working rule list, so allowed (ICMP) and blocked (TCP)
 * journeys are both demonstrable from one click.
 */
export function createFirewallScenario(): Topology {
  const devices: Device[] = FIREWALL_SCENARIO_DEVICES.map((spec) => ({
    id: spec.id,
    name: spec.name,
    type: spec.type,
    position: { ...spec.position },
    status: 'online',
    interfaces: createDeviceInterfaces(spec.type, spec.ordinal),
    config: {
      interfaces: { ...(FIREWALL_SCENARIO_CONFIG[spec.id]?.interfaces ?? {}) },
      ...(FIREWALL_SCENARIO_CONFIG[spec.id]?.management ? { management: FIREWALL_SCENARIO_CONFIG[spec.id]?.management } : {}),
      ...(FIREWALL_SCENARIO_CONFIG[spec.id]?.firewall ? { firewall: FIREWALL_SCENARIO_CONFIG[spec.id]?.firewall } : {}),
    },
  }))
  const connections: Connection[] = FIREWALL_SCENARIO_LINKS.map((link) => {
    const [sourceId, sourcePort, destinationId, destinationPort] = link
    bringInterfaceUp(devices, sourceId, sourcePort)
    bringInterfaceUp(devices, destinationId, destinationPort)
    return {
      id: `con-${link.map((part) => part.replace('/', '-')).join('-')}`,
      sourceDeviceId: sourceId,
      sourceInterfaceId: sourcePort,
      destinationDeviceId: destinationId,
      destinationInterfaceId: destinationPort,
      type: 'copper-straight',
      status: 'up',
    }
  })
  return { devices, connections }
}
