import { describe, expect, it } from 'vitest'
import {
  DEVICE_CATALOG,
  DEVICE_TYPES,
  createDeviceInterfaces,
  formatMacAddress,
  getDeviceCatalogEntry,
  groupInterfaces,
  isDeviceType,
  macAddressFor,
} from './deviceCatalog'

describe('device catalog', () => {
  it('lists the nine device types of the roadmap', () => {
    expect(DEVICE_TYPES).toHaveLength(9)
    expect(DEVICE_TYPES).toEqual([
      'pc',
      'laptop',
      'server',
      'printer',
      'router',
      'switch-l2',
      'switch-l3',
      'firewall',
      'access-point',
    ])
  })

  it('has a catalog entry for every device type, and no entry without a type', () => {
    for (const type of DEVICE_TYPES) {
      const entry = getDeviceCatalogEntry(type)
      expect(entry.type).toBe(type)
      expect(entry.name).not.toBe('')
      expect(entry.summary).not.toBe('')
      expect(entry.role).not.toBe('')
      expect(entry.capabilities.length).toBeGreaterThan(0)
      expect(entry.interfaces.length).toBeGreaterThan(0)
    }
    expect(Object.keys(DEVICE_CATALOG)).toHaveLength(DEVICE_TYPES.length)
  })

  it('separates four end devices from five network devices', () => {
    const endDevices = DEVICE_TYPES.filter((type) => DEVICE_CATALOG[type].category === 'end')
    const networkDevices = DEVICE_TYPES.filter((type) => DEVICE_CATALOG[type].category === 'network')
    expect(endDevices).toEqual(['pc', 'laptop', 'server', 'printer'])
    expect(networkDevices).toEqual(['router', 'switch-l2', 'switch-l3', 'firewall', 'access-point'])
  })

  it('gives every device a wired port and unique port ids', () => {
    for (const type of DEVICE_TYPES) {
      const { interfaces } = DEVICE_CATALOG[type]
      expect(interfaces.some((template) => template.kind === 'ethernet')).toBe(true)
      const ids = new Set(interfaces.map((template) => template.id))
      expect(ids.size).toBe(interfaces.length)
    }
  })

  it('matches the port layout of the roadmap device table', () => {
    const portIds = (type: (typeof DEVICE_TYPES)[number]) => DEVICE_CATALOG[type].interfaces.map((t) => t.id)
    expect(portIds('pc')).toEqual(['eth0'])
    expect(portIds('laptop')).toEqual(['eth0', 'wlan0'])
    expect(portIds('server')).toEqual(['eth0'])
    expect(portIds('router')).toEqual(['gi0/0', 'gi0/1'])
    expect(portIds('switch-l2')).toHaveLength(10)
    expect(portIds('switch-l3')).toHaveLength(10)
    expect(portIds('firewall')).toEqual(['gi0/0', 'gi0/1', 'gi0/2'])
    expect(portIds('access-point')).toEqual(['gi0/0', 'wlan0'])
    expect(DEVICE_CATALOG.server.interfaces[0]?.speedLabel).toBe('1 Gb/s')
    expect(DEVICE_CATALOG.pc.interfaces[0]?.speedLabel).toBe('100 Mb/s')
  })

  it('guards device types read from saved data', () => {
    expect(isDeviceType('router')).toBe(true)
    expect(isDeviceType('switch-l2')).toBe(true)
    expect(isDeviceType('hub')).toBe(false)
    expect(isDeviceType(42)).toBe(false)
    expect(isDeviceType(undefined)).toBe(false)
  })

  it('groups the ports of a switch by family and speed', () => {
    const groups = groupInterfaces(DEVICE_CATALOG['switch-l2'].interfaces)
    expect(groups).toEqual([
      { family: 'FastEthernet', speedLabel: '100 Mb/s', count: 8, range: 'FastEthernet0/1–0/8', kind: 'ethernet' },
      { family: 'GigabitEthernet', speedLabel: '1 Gb/s', count: 2, range: 'GigabitEthernet0/1–0/2', kind: 'ethernet' },
    ])
  })

  it('leaves a single port without a range separator', () => {
    expect(groupInterfaces(DEVICE_CATALOG.pc.interfaces)).toEqual([
      { family: 'Ethernet', speedLabel: '100 Mb/s', count: 1, range: 'Ethernet0', kind: 'ethernet' },
    ])
    const accessPoint = groupInterfaces(DEVICE_CATALOG['access-point'].interfaces)
    expect(accessPoint.map((group) => group.range)).toEqual(['GigabitEthernet0/0', 'Wireless0'])
    expect(accessPoint[1]?.kind).toBe('wireless')
  })
})

describe('MAC addresses', () => {
  it('formats octets with leading zeros', () => {
    expect(formatMacAddress([0x02, 0, 0, 1, 10, 255])).toBe('02:00:00:01:0a:ff')
  })

  it('builds locally administered addresses from the device and port ordinals', () => {
    expect(macAddressFor(1, 1)).toBe('02:00:00:01:01:00')
    expect(macAddressFor(4, 2)).toBe('02:00:00:04:02:00')
    expect(macAddressFor(6, 1)).toBe('02:00:00:06:01:00')
  })

  it('keeps every octet inside 0–255', () => {
    for (const ordinal of [0, -3, 255, 256, 300, 1000]) {
      const octets = macAddressFor(ordinal, ordinal).split(':').map((part) => Number.parseInt(part, 16))
      for (const octet of octets) {
        expect(octet).toBeGreaterThanOrEqual(0)
        expect(octet).toBeLessThanOrEqual(255)
      }
    }
  })

  it('is deterministic', () => {
    expect(macAddressFor(3, 2)).toBe(macAddressFor(3, 2))
    expect(macAddressFor(3, 2)).not.toBe(macAddressFor(3, 3))
  })
})

describe('createDeviceInterfaces', () => {
  it('creates ports that start down, with a MAC address each', () => {
    const interfaces = createDeviceInterfaces('router', 5)
    expect(interfaces.map((networkInterface) => networkInterface.id)).toEqual(['gi0/0', 'gi0/1'])
    expect(interfaces.map((networkInterface) => networkInterface.status)).toEqual(['down', 'down'])
    expect(interfaces.map((networkInterface) => networkInterface.macAddress)).toEqual([
      '02:00:00:05:01:00',
      '02:00:00:05:02:00',
    ])
  })

  it('assigns a unique MAC address to every port of a device', () => {
    for (const type of DEVICE_TYPES) {
      const addresses = createDeviceInterfaces(type, 1).map((networkInterface) => networkInterface.macAddress)
      expect(new Set(addresses).size).toBe(addresses.length)
    }
  })
})
