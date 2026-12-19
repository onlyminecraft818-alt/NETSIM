import { describe, expect, it } from 'vitest'
import { createUniqueDeviceInterfaces, isDeviceType, macAddressFor } from '../catalog/deviceCatalog'
import { createDemoTopology } from '../topology/demoTopology'
import {
  addConnection,
  addDevice,
  clearInterfaceConfig,
  clearManagementConfig,
  emptyTopology,
  removeDevice,
  setDeviceStatus,
  setInterfaceEnabled,
  updateInterfaceConfig,
  updateManagementConfig,
} from '../topology/operations'
import {
  findDuplicateIps,
  getBroadcastAddress,
  getNetworkAddress,
  isSameSubnet,
  isValidIpv4,
  isValidMacAddress,
  isValidSubnetMask,
  subnetMaskToPrefix,
  validateDeviceConfig,
  validateGateway,
  validateIpv4Address,
  validateMacAddress,
  validateSubnetMask,
} from './validation'

describe('IPv4 validation', () => {
  it('accepts valid IPv4 addresses', () => {
    for (const ip of ['0.0.0.0', '10.0.0.1', '172.16.254.1', '192.168.1.10', '255.255.255.255']) {
      expect(isValidIpv4(ip)).toBe(true)
      expect(validateIpv4Address(ip, { required: true })).toBeNull()
    }
  })

  it('rejects malformed addresses, out-of-range octets, and leading zeros', () => {
    for (const bad of [
      '',
      '192.168.1',
      '192.168.1.1.1',
      '192.168.1.256',
      '999.0.0.1',
      '192.168.-1.1',
      '192.168.01.1',
      '192.168.1.a',
      '192.168. 1.1',
      'not-an-ip',
    ]) {
      expect(isValidIpv4(bad)).toBe(false)
      expect(validateIpv4Address(bad, { required: true })).not.toBeNull()
    }
  })
})

describe('subnet mask validation', () => {
  it('accepts valid contiguous subnet masks and computes prefix lengths', () => {
    expect(subnetMaskToPrefix('255.0.0.0')).toBe(8)
    expect(subnetMaskToPrefix('255.255.0.0')).toBe(16)
    expect(subnetMaskToPrefix('255.255.255.0')).toBe(24)
    expect(subnetMaskToPrefix('255.255.255.128')).toBe(25)
    expect(subnetMaskToPrefix('255.255.255.252')).toBe(30)
    expect(isValidSubnetMask('255.255.255.0')).toBe(true)
    expect(validateSubnetMask('255.255.255.0', { required: true })).toBeNull()
  })

  it('rejects non-contiguous, malformed, and unusable interface masks', () => {
    for (const bad of ['255.0.255.0', '255.255.254.1', '256.255.255.0', '255.255.255', 'abc']) {
      expect(isValidSubnetMask(bad)).toBe(false)
      expect(validateSubnetMask(bad, { required: true })).not.toBeNull()
    }
    expect(validateSubnetMask('0.0.0.0', { required: true })).not.toBeNull()
    expect(validateSubnetMask('255.255.255.254', { required: true })).not.toBeNull()
    expect(validateSubnetMask('255.255.255.255', { required: true })).not.toBeNull()
  })

  it('computes network, broadcast, and subnet membership accurately', () => {
    expect(getNetworkAddress('192.168.10.42', '255.255.255.0')).toBe('192.168.10.0')
    expect(getBroadcastAddress('192.168.10.42', '255.255.255.0')).toBe('192.168.10.255')
    expect(isSameSubnet('192.168.10.42', '192.168.10.1', '255.255.255.0')).toBe(true)
    expect(isSameSubnet('192.168.10.42', '192.168.11.1', '255.255.255.0')).toBe(false)
  })
})

describe('gateway validation', () => {
  it('accepts empty or valid in-subnet gateway addresses', () => {
    expect(validateGateway('', '192.168.1.10', '255.255.255.0')).toBeNull()
    expect(validateGateway('192.168.1.1', '192.168.1.10', '255.255.255.0')).toBeNull()
  })

  it('rejects malformed, self, out-of-subnet, network, and broadcast gateways', () => {
    expect(validateGateway('192.168.1.999', '192.168.1.10', '255.255.255.0')).not.toBeNull()
    expect(validateGateway('192.168.1.10', '192.168.1.10', '255.255.255.0')).not.toBeNull()
    expect(validateGateway('192.168.2.1', '192.168.1.10', '255.255.255.0')).not.toBeNull()
    expect(validateGateway('192.168.1.0', '192.168.1.10', '255.255.255.0')).not.toBeNull()
    expect(validateGateway('192.168.1.255', '192.168.1.10', '255.255.255.0')).not.toBeNull()
  })
})

describe('MAC address generation and uniqueness', () => {
  it('validates MAC address format', () => {
    expect(isValidMacAddress('02:00:00:01:01:00')).toBe(true)
    expect(validateMacAddress('AA:BB:CC:DD:EE:FF')).toBeNull()
    expect(isValidMacAddress('02:00:00:01:01')).toBe(false)
    expect(isValidMacAddress('02-00-00-01-01-00')).toBe(false)
    expect(isValidMacAddress('zz:00:00:01:01:00')).toBe(false)
  })

  it('preserves stable demo MAC addresses', () => {
    const demo = createDemoTopology()
    const pc1 = demo.devices.find((d) => d.id === 'pc-1')!
    expect(pc1.interfaces[0]!.macAddress).toBe(macAddressFor(1, 1))
    expect(isDeviceType(pc1.type)).toBe(true)
  })

  it('generates unique MAC addresses even after deleting earlier devices', () => {
    let topology = emptyTopology()
    const first = addDevice(topology, 'pc', { x: 0, y: 0 })
    topology = first.topology
    const second = addDevice(topology, 'pc', { x: 100, y: 0 })
    topology = second.topology
    // Delete the first device so devices.length shrinks before adding a third.
    topology = removeDevice(topology, first.device.id)
    const third = addDevice(topology, 'pc', { x: 200, y: 0 })
    topology = third.topology

    const macs = topology.devices.flatMap((d) => d.interfaces.map((i) => i.macAddress))
    expect(new Set(macs).size).toBe(macs.length)
    expect(macs.every(isValidMacAddress)).toBe(true)
  })

  it('avoids collisions in createUniqueDeviceInterfaces even when ordinals are taken', () => {
    const existing = new Set([macAddressFor(1, 1), macAddressFor(2, 1)])
    const interfaces = createUniqueDeviceInterfaces('router', existing, 1)
    for (const iface of interfaces) {
      expect(existing.has(iface.macAddress)).toBe(false)
      expect(isValidMacAddress(iface.macAddress)).toBe(true)
    }
    expect(new Set(interfaces.map((i) => i.macAddress)).size).toBe(interfaces.length)
  })
})

describe('configuration operations and duplicate IP detection', () => {
  it('saves valid interface config and rejects invalid or duplicate IPs', () => {
    let topology = emptyTopology()
    const pc1 = addDevice(topology, 'pc', { x: 0, y: 0 })
    topology = pc1.topology
    const pc2 = addDevice(topology, 'pc', { x: 200, y: 0 })
    topology = pc2.topology

    const ok = updateInterfaceConfig(topology, pc1.device.id, 'eth0', {
      ipv4Address: '192.168.1.10',
      subnetMask: '255.255.255.0',
      defaultGateway: '192.168.1.1',
      description: 'Lab workstation',
    })
    expect(ok.ok).toBe(true)
    if (!ok.ok) return
    topology = ok.topology

    // Duplicate IP on another device must be rejected.
    const dup = updateInterfaceConfig(topology, pc2.device.id, 'eth0', {
      ipv4Address: '192.168.1.10',
      subnetMask: '255.255.255.0',
    })
    expect(dup.ok).toBe(false)
    if (!dup.ok) {
      expect(dup.errors.ipv4Address).toMatch(/Duplicate IP/)
    }

    // Network and broadcast addresses must be rejected.
    const netAddr = updateInterfaceConfig(topology, pc2.device.id, 'eth0', {
      ipv4Address: '192.168.1.0',
      subnetMask: '255.255.255.0',
    })
    expect(netAddr.ok).toBe(false)
    const bcastAddr = updateInterfaceConfig(topology, pc2.device.id, 'eth0', {
      ipv4Address: '192.168.1.255',
      subnetMask: '255.255.255.0',
    })
    expect(bcastAddr.ok).toBe(false)

    // Clearing removes the configuration cleanly.
    const cleared = clearInterfaceConfig(topology, pc1.device.id, 'eth0')
    expect(cleared.devices[0]!.config.interfaces.eth0).toBeUndefined()
  })

  it('detects duplicate IPs across manually constructed topologies including management IPs', () => {
    const demo = createDemoTopology()
    const pc1 = demo.devices.find((d) => d.id === 'pc-1')!
    const sw1 = demo.devices.find((d) => d.id === 'switch-1')!
    pc1.config.interfaces.eth0 = { ipv4Address: '10.0.0.5', subnetMask: '255.255.255.0' }
    sw1.config.management = { ipv4Address: '10.0.0.5', subnetMask: '255.255.255.0' }

    const duplicates = findDuplicateIps(demo)
    expect(duplicates.get('10.0.0.5')).toHaveLength(2)
    const summary = validateDeviceConfig(demo, pc1)
    expect(summary.valid).toBe(false)
    expect(summary.duplicateCount).toBe(1)
  })

  it('supports management IPv4 configuration on switches and clears it', () => {
    let topology = emptyTopology()
    const sw = addDevice(topology, 'switch-l2', { x: 0, y: 0 })
    topology = sw.topology

    const saved = updateManagementConfig(topology, sw.device.id, {
      ipv4Address: '192.168.10.2',
      subnetMask: '255.255.255.0',
      defaultGateway: '192.168.10.1',
    })
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.topology.devices[0]!.config.management).toEqual({
      ipv4Address: '192.168.10.2',
      subnetMask: '255.255.255.0',
      defaultGateway: '192.168.10.1',
    })

    const cleared = clearManagementConfig(saved.topology, sw.device.id)
    expect(cleared.devices[0]!.config.management).toBeUndefined()
  })

  it('disables an interface and brings its attached link and peer port down', () => {
    let topology = emptyTopology()
    const pc = addDevice(topology, 'pc', { x: 0, y: 0 })
    topology = pc.topology
    const sw = addDevice(topology, 'switch-l2', { x: 200, y: 0 })
    topology = sw.topology
    const conn = addConnection(topology, pc.device.id, sw.device.id)
    if (!conn.ok) throw new Error(conn.message)
    topology = conn.topology

    expect(topology.connections[0]!.status).toBe('up')
    const disabled = setInterfaceEnabled(topology, pc.device.id, 'eth0', false)
    expect(disabled.devices[0]!.interfaces[0]!.status).toBe('disabled')
    expect(disabled.connections[0]!.status).toBe('down')
    expect(disabled.devices[1]!.interfaces[0]!.status).toBe('down')

    // Device online/offline toggles must not bring up a disabled interface's link.
    const toggled = setDeviceStatus(setDeviceStatus(disabled, pc.device.id, 'offline'), pc.device.id, 'online')
    expect(toggled.devices[0]!.interfaces[0]!.status).toBe('disabled')
    expect(toggled.connections[0]!.status).toBe('down')

    // Re-enabling brings both ends and the connection back up.
    const enabled = setInterfaceEnabled(toggled, pc.device.id, 'eth0', true)
    expect(enabled.devices[0]!.interfaces[0]!.status).toBe('up')
    expect(enabled.devices[1]!.interfaces[0]!.status).toBe('up')
    expect(enabled.connections[0]!.status).toBe('up')
  })

  it('removes associated configuration data when a device is deleted', () => {
    let topology = emptyTopology()
    const pc = addDevice(topology, 'pc', { x: 0, y: 0 })
    topology = pc.topology
    const configured = updateInterfaceConfig(topology, pc.device.id, 'eth0', {
      ipv4Address: '192.168.1.50',
      subnetMask: '255.255.255.0',
    })
    if (!configured.ok) throw new Error(configured.message)
    const afterDelete = removeDevice(configured.topology, pc.device.id)
    expect(afterDelete.devices).toHaveLength(0)

    // The IP address can now be reused by a new device without conflict.
    const pcNew = addDevice(afterDelete, 'pc', { x: 0, y: 0 })
    const reused = updateInterfaceConfig(pcNew.topology, pcNew.device.id, 'eth0', {
      ipv4Address: '192.168.1.50',
      subnetMask: '255.255.255.0',
    })
    expect(reused.ok).toBe(true)
  })
})
