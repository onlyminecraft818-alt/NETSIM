import type {
  DeviceCategory,
  DeviceInterface,
  DeviceType,
  InterfaceKind,
} from '../types/device'

export interface InterfaceTemplate {
  /** Stable identifier inside the device, e.g. `fa0/1`. */
  id: string
  /** Display name, e.g. `FastEthernet0/1`. */
  name: string
  kind: InterfaceKind
  /** Human-readable line speed shown in the device catalog. */
  speedLabel: string
  /** Port family used to group ports in summaries, e.g. `FastEthernet`. */
  family: string
}

export interface DeviceCatalogEntry {
  type: DeviceType
  /** Display name such as `Layer 2 Switch`. */
  name: string
  category: DeviceCategory
  /** One sentence describing the device. */
  summary: string
  /** What the device does in a network, written for students. */
  role: string
  /** Configuration features later phases add for this device, each tagged with its phase. */
  capabilities: string[]
  /** Ports a new device of this type starts with. */
  interfaces: InterfaceTemplate[]
}

/** Groups the ports of a device type by family and speed for compact display. */
export interface InterfaceGroup {
  family: string
  speedLabel: string
  count: number
  /** First and last port name when the group has more than one port, e.g. `FastEthernet0/1–0/8`. */
  range: string
  kind: InterfaceKind
}

function ethernet(index: number, speedLabel = '100 Mb/s'): InterfaceTemplate {
  return { id: `eth${index}`, name: `Ethernet${index}`, kind: 'ethernet', speedLabel, family: 'Ethernet' }
}

function gigabitEthernet(slot: number, port: number): InterfaceTemplate {
  return {
    id: `gi${slot}/${port}`,
    name: `GigabitEthernet${slot}/${port}`,
    kind: 'ethernet',
    speedLabel: '1 Gb/s',
    family: 'GigabitEthernet',
  }
}

function fastEthernet(port: number): InterfaceTemplate {
  return {
    id: `fa0/${port}`,
    name: `FastEthernet0/${port}`,
    kind: 'ethernet',
    speedLabel: '100 Mb/s',
    family: 'FastEthernet',
  }
}

function wireless(index: number): InterfaceTemplate {
  return { id: `wlan${index}`, name: `Wireless${index}`, kind: 'wireless', speedLabel: 'Radio', family: 'Wireless' }
}

const SWITCH_PORTS: InterfaceTemplate[] = [
  ...Array.from({ length: 8 }, (_, index) => fastEthernet(index + 1)),
  gigabitEthernet(0, 1),
  gigabitEthernet(0, 2),
]

const PC_CAPABILITIES = ['IPv4 address, subnet mask and default gateway (Phase 3)', 'Sending test traffic (Phase 4)']

/** The complete device catalog, keyed by device type. */
export const DEVICE_CATALOG: Record<DeviceType, DeviceCatalogEntry> = {
  pc: {
    type: 'pc',
    name: 'PC',
    category: 'end',
    summary: 'Desktop computer with one Ethernet port. Most labs use PCs as the source or destination of traffic.',
    role: 'An end host: it sends and receives packets and needs an IPv4 address, a subnet mask and a default gateway to reach other networks.',
    capabilities: PC_CAPABILITIES,
    interfaces: [ethernet(0)],
  },
  laptop: {
    type: 'laptop',
    name: 'Laptop',
    category: 'end',
    summary: 'Portable computer with an Ethernet port and a wireless adapter, so it can join wired or wireless networks.',
    role: 'An end host that can connect through a cable or through a wireless access point.',
    capabilities: PC_CAPABILITIES,
    interfaces: [ethernet(0), wireless(0)],
  },
  server: {
    type: 'server',
    name: 'Server',
    category: 'end',
    summary: 'Always-on host with a Gigabit Ethernet port that provides simulated services such as HTTP or DNS.',
    role: 'An end host that answers requests from other devices, usually from a different subnet.',
    capabilities: ['IPv4 address, subnet mask and default gateway (Phase 3)', 'Simulated services (Phase 3)', 'Answering test traffic (Phase 4)'],
    interfaces: [ethernet(0, '1 Gb/s')],
  },
  printer: {
    type: 'printer',
    name: 'Printer',
    category: 'end',
    summary: 'Shared network printer that receives print jobs over the network.',
    role: 'An end host on the LAN; a useful second destination when practising IP addressing.',
    capabilities: PC_CAPABILITIES,
    interfaces: [ethernet(0)],
  },
  router: {
    type: 'router',
    name: 'Router',
    category: 'network',
    summary: 'Forwards packets between IP networks. Connects different subnets and acts as the default gateway.',
    role: 'A Layer 3 device: it reads the destination IP address, looks up its routing table and forwards the packet to the next hop.',
    capabilities: ['Interface IPv4 addresses and status (Phase 3)', 'Routing table and static routes (Phase 3, Phase 6)', 'Inter-VLAN routing (Phase 6)'],
    interfaces: [gigabitEthernet(0, 0), gigabitEthernet(0, 1)],
  },
  'switch-l2': {
    type: 'switch-l2',
    name: 'Layer 2 Switch',
    category: 'network',
    summary: 'Forwards Ethernet frames between devices on the same LAN and learns which MAC address is reachable through which port.',
    role: 'A Layer 2 device: it builds a MAC address table and forwards frames only to the port where the destination lives.',
    capabilities: ['Port status and MAC address table (Phase 3)', 'VLANs, access ports and trunk ports (Phase 6)'],
    interfaces: SWITCH_PORTS,
  },
  'switch-l3': {
    type: 'switch-l3',
    name: 'Layer 3 Switch',
    category: 'network',
    summary: 'A Layer 2 switch that can also route between VLANs, removing the need for a separate router.',
    role: 'Combines Layer 2 switching with Layer 3 routing: VLAN interfaces act as gateways for their subnets.',
    capabilities: ['Everything the Layer 2 switch provides', 'VLAN interfaces and inter-VLAN routing (Phase 6)', 'Static routes (Phase 6)'],
    interfaces: SWITCH_PORTS,
  },
  firewall: {
    type: 'firewall',
    name: 'Firewall',
    category: 'network',
    summary: 'Checks packets against an ordered rule list and decides whether traffic is allowed or blocked before forwarding it.',
    role: 'A security device placed between network zones; the first matching rule decides what happens to a packet.',
    capabilities: ['Interface IPv4 addresses and status (Phase 3)', 'Allow and block rules with priority (Phase 5)', 'Security logs (Phase 5)'],
    interfaces: [gigabitEthernet(0, 0), gigabitEthernet(0, 1), gigabitEthernet(0, 2)],
  },
  'access-point': {
    type: 'access-point',
    name: 'Wireless Access Point',
    category: 'network',
    summary: 'Lets devices with a wireless adapter join the wired network over a simulated radio link.',
    role: 'A Layer 2 bridge between the wireless radio and its wired uplink.',
    capabilities: ['Uplink and radio status (Phase 3)', 'Wireless connections (Phase 2)', 'VLAN assignment (Phase 6)'],
    interfaces: [gigabitEthernet(0, 0), wireless(0)],
  },
}

/** Device types in toolbox order: end devices first, then network devices. */
export const DEVICE_TYPES: readonly DeviceType[] = [
  'pc',
  'laptop',
  'server',
  'printer',
  'router',
  'switch-l2',
  'switch-l3',
  'firewall',
  'access-point',
]

const DEVICE_TYPE_SET: ReadonlySet<string> = new Set(DEVICE_TYPES)

/** Runtime guard for device types read from saved data or URL parameters. */
export function isDeviceType(value: unknown): value is DeviceType {
  return typeof value === 'string' && DEVICE_TYPE_SET.has(value)
}

/** Returns the catalog entry of a device type. */
export function getDeviceCatalogEntry(type: DeviceType): DeviceCatalogEntry {
  return DEVICE_CATALOG[type]
}

/** Groups the ports of a catalog entry by family and speed. */
export function groupInterfaces(interfaces: readonly InterfaceTemplate[]): InterfaceGroup[] {
  const groups: InterfaceGroup[] = []
  for (const template of interfaces) {
    const existing = groups.find((group) => group.family === template.family && group.speedLabel === template.speedLabel)
    if (existing) {
      existing.count += 1
      existing.range = `${existing.range.split('–')[0]}–${template.name.slice(template.family.length)}`
    } else {
      groups.push({
        family: template.family,
        speedLabel: template.speedLabel,
        count: 1,
        range: template.name.slice(template.family.length),
        kind: template.kind,
      })
    }
  }
  return groups.map((group) => ({ ...group, range: `${group.family}${group.range}` }))
}

/** Formats six octets as a colon-separated MAC address. */
export function formatMacAddress(octets: readonly number[]): string {
  return octets.map((octet) => octet.toString(16).padStart(2, '0')).join(':')
}

/** Keeps an ordinal inside the range a single MAC address octet can hold. */
function toOctet(ordinal: number): number {
  if (!Number.isFinite(ordinal)) return 1
  return ((Math.floor(ordinal) - 1) % 255 + 255) % 255 + 1
}

/**
 * Deterministic MAC address for a simulated interface.
 *
 * Addresses start with `02:00:00`, the locally administered range, so they can
 * never collide with a real manufacturer's address. The last three octets
 * encode the device ordinal and the interface ordinal.
 */
export function macAddressFor(deviceOrdinal: number, interfaceOrdinal: number): string {
  return formatMacAddress([0x02, 0, 0, toOctet(deviceOrdinal), toOctet(interfaceOrdinal), 0])
}

/**
 * Creates the ports of a new device. Interfaces start `down`; they come `up`
 * when a connection attaches to them.
 *
 * @param deviceOrdinal Number of the device in the topology, used for MAC addresses.
 */
export function createDeviceInterfaces(type: DeviceType, deviceOrdinal: number): DeviceInterface[] {
  return DEVICE_CATALOG[type].interfaces.map((template, index) => ({
    id: template.id,
    name: template.name,
    kind: template.kind,
    status: 'down',
    macAddress: macAddressFor(deviceOrdinal, index + 1),
  }))
}

/**
 * Creates ports for a newly added device while guaranteeing every MAC address
 * is unique against `existingMacs` (case-insensitive). Uses the locally
 * administered `02:00:00:xx:yy:zz` range.
 */
export function createUniqueDeviceInterfaces(
  type: DeviceType,
  existingMacs: ReadonlySet<string>,
  startOrdinal = 1,
): DeviceInterface[] {
  const taken = new Set(Array.from(existingMacs, (mac) => mac.toLowerCase()))
  let deviceOrdinal = Math.max(1, Math.floor(startOrdinal))

  // Pick a device ordinal whose primary interface slot is free, then verify each port.
  const templates = DEVICE_CATALOG[type].interfaces
  while (deviceOrdinal < 255) {
    const candidate = macAddressFor(deviceOrdinal, 1)
    if (!taken.has(candidate)) break
    deviceOrdinal += 1
  }

  return templates.map((template, index) => {
    let mac = macAddressFor(deviceOrdinal, index + 1)
    if (taken.has(mac)) {
      // Fallback search across the 24-bit locally administered suffix space.
      let suffix = 1
      while (suffix <= 0xffffff) {
        const candidate = formatMacAddress([
          0x02,
          0,
          0,
          (suffix >>> 16) & 0xff,
          (suffix >>> 8) & 0xff,
          suffix & 0xff,
        ])
        if (!taken.has(candidate)) {
          mac = candidate
          break
        }
        suffix += 1
      }
    }
    taken.add(mac)
    return {
      id: template.id,
      name: template.name,
      kind: template.kind,
      status: 'down',
      macAddress: mac,
    }
  })
}
