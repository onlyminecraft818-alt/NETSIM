import type { Device, InterfaceConfig, ManagementConfig, Topology } from '../types'
import { getDeviceConfigCapabilities } from './capabilities'

export const MAX_INTERFACE_DESCRIPTION_LENGTH = 64

export type ConfigFieldKey = 'ipv4Address' | 'subnetMask' | 'defaultGateway' | 'description'

export type ConfigFieldErrors = Partial<Record<ConfigFieldKey, string>>

export interface IpAssignment {
  ipv4Address: string
  deviceId: string
  deviceName: string
  /** Interface id such as `eth0`, or `'management'` for device-level management IPv4. */
  scope: string
  /** Human-readable scope label such as `Ethernet0` or `Management`. */
  scopeLabel: string
}

export interface DeviceValidationSummary {
  valid: boolean
  /** Map of scope (`eth0`, `management`, etc.) to field-level errors. */
  errorsByScope: Record<string, ConfigFieldErrors>
  /** Flattened list of human-readable error messages. */
  messages: string[]
  /** Number of interfaces (plus management) that have an IPv4 address configured. */
  configuredCount: number
  /** Number of duplicate IP conflicts involving this device. */
  duplicateCount: number
}

const MAC_PATTERN = /^[0-9a-fA-F]{2}(?::[0-9a-fA-F]{2}){5}$/
const OCTET_PATTERN = /^(?:0|[1-9]\d{0,2})$/

/* ---------- IPv4 helpers ---------- */

/**
 * Parses a strict dotted-decimal IPv4 address into an unsigned 32-bit integer.
 * Rejects leading zeros, whitespace, signs, missing/extra octets, and values > 255.
 */
export function parseIpv4(raw: string): number | null {
  if (typeof raw !== 'string' || raw.length === 0) return null
  if (raw !== raw.trim()) return null
  const parts = raw.split('.')
  if (parts.length !== 4) return null
  let value = 0
  for (const part of parts) {
    if (!OCTET_PATTERN.test(part)) return null
    const octet = Number(part)
    if (octet < 0 || octet > 255) return null
    value = ((value << 8) | octet) >>> 0
  }
  return value
}

/** Formats an unsigned 32-bit integer as a dotted-decimal IPv4 address. */
export function formatIpv4(value: number): string {
  const n = value >>> 0
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
}

/** Returns `true` when `address` is a syntactically valid dotted-decimal IPv4 address. */
export function isValidIpv4(address: string): boolean {
  return parseIpv4(address) !== null
}

/** Validates an IPv4 address string and returns an error message or `null`. */
export function validateIpv4Address(
  raw: string | undefined,
  options: { required?: boolean; label?: string } = {},
): string | null {
  const label = options.label ?? 'IPv4 address'
  const value = (raw ?? '').trim()
  if (value.length === 0) {
    return options.required ? `${label} is required.` : null
  }
  const parts = value.split('.')
  if (parts.length !== 4) {
    return `${label} must have four octets separated by dots (e.g. 192.168.1.10).`
  }
  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      return `${label} must contain only numbers and dots (e.g. 192.168.1.10).`
    }
    if (part.length > 1 && part.startsWith('0')) {
      return `${label} octets must not have leading zeros.`
    }
    const octet = Number(part)
    if (octet < 0 || octet > 255) {
      return `${label} octet "${part}" is out of range (must be 0–255).`
    }
  }
  return null
}

/* ---------- Subnet mask helpers ---------- */

/**
 * Returns the CIDR prefix length (0–32) when `mask` is a valid contiguous
 * dotted-decimal IPv4 subnet mask, or `null` otherwise.
 */
export function subnetMaskToPrefix(mask: string): number | null {
  const parsed = parseIpv4(mask)
  if (parsed === null) return null
  if (parsed === 0) return 0
  // Contiguous 1s followed by 0s means inverting the mask produces (2^k - 1).
  const inverted = (~parsed) >>> 0
  if (((inverted + 1) & inverted) !== 0) return null
  let prefix = 0
  let bits = parsed
  while (bits !== 0) {
    prefix += bits & 1
    bits >>>= 1
  }
  return prefix
}

/** Returns `true` when `mask` is a valid contiguous IPv4 subnet mask. */
export function isValidSubnetMask(mask: string): boolean {
  return subnetMaskToPrefix(mask) !== null
}

/** Validates a subnet mask for an interface or management configuration. */
export function validateSubnetMask(
  raw: string | undefined,
  options: { required?: boolean; allowHostOnly?: boolean } = {},
): string | null {
  const value = (raw ?? '').trim()
  if (value.length === 0) {
    return options.required ? 'Subnet mask is required when an IPv4 address is set.' : null
  }
  const formatError = validateIpv4Address(value, { label: 'Subnet mask' })
  if (formatError) return formatError

  const prefix = subnetMaskToPrefix(value)
  if (prefix === null) {
    return 'Subnet mask must be contiguous (e.g. 255.255.255.0 or 255.255.0.0).'
  }
  if (prefix === 0) {
    return 'Subnet mask 0.0.0.0 cannot be assigned to an interface.'
  }
  if (!options.allowHostOnly && prefix >= 31) {
    return `Subnet mask ${value} (/${prefix}) does not provide usable host addresses.`
  }
  return null
}

/** Returns the network address for an IPv4 address and subnet mask, or `null`. */
export function getNetworkAddress(ipv4: string, mask: string): string | null {
  const ip = parseIpv4(ipv4)
  const m = parseIpv4(mask)
  if (ip === null || m === null || subnetMaskToPrefix(mask) === null) return null
  return formatIpv4((ip & m) >>> 0)
}

/** Returns the broadcast address for an IPv4 address and subnet mask, or `null`. */
export function getBroadcastAddress(ipv4: string, mask: string): string | null {
  const ip = parseIpv4(ipv4)
  const m = parseIpv4(mask)
  if (ip === null || m === null || subnetMaskToPrefix(mask) === null) return null
  return formatIpv4((ip | (~m >>> 0)) >>> 0)
}

/** Returns `true` when both IPv4 addresses belong to the same subnet under `mask`. */
export function isSameSubnet(ipA: string, ipB: string, mask: string): boolean {
  const a = parseIpv4(ipA)
  const b = parseIpv4(ipB)
  const m = parseIpv4(mask)
  if (a === null || b === null || m === null || subnetMaskToPrefix(mask) === null) return false
  return ((a & m) >>> 0) === ((b & m) >>> 0)
}

/* ---------- Host / Gateway / MAC validation ---------- */

function validateHostAddressInSubnet(ipv4: string, mask: string, label: string): string | null {
  const prefix = subnetMaskToPrefix(mask)
  if (prefix === null || prefix >= 31) return null
  const network = getNetworkAddress(ipv4, mask)
  const broadcast = getBroadcastAddress(ipv4, mask)
  if (network && ipv4 === network) {
    return `${label} cannot be the network address (${network}).`
  }
  if (broadcast && ipv4 === broadcast) {
    return `${label} cannot be the broadcast address (${broadcast}).`
  }
  return null
}

/** Validates a default gateway against optional interface IPv4 and subnet mask. */
export function validateGateway(
  rawGateway: string | undefined,
  rawIpv4?: string,
  rawMask?: string,
): string | null {
  const gateway = (rawGateway ?? '').trim()
  if (gateway.length === 0) return null

  const formatError = validateIpv4Address(gateway, { label: 'Default gateway' })
  if (formatError) return formatError

  const ipv4 = (rawIpv4 ?? '').trim()
  const mask = (rawMask ?? '').trim()
  if (ipv4.length > 0 && isValidIpv4(ipv4) && gateway === ipv4) {
    return 'Default gateway cannot be the same as this interface\'s IPv4 address.'
  }

  if (ipv4.length > 0 && mask.length > 0 && isValidIpv4(ipv4) && isValidSubnetMask(mask)) {
    const prefix = subnetMaskToPrefix(mask)
    if (prefix !== null && prefix > 0 && prefix < 31) {
      const hostError = validateHostAddressInSubnet(gateway, mask, 'Default gateway')
      if (hostError) return hostError
      if (!isSameSubnet(ipv4, gateway, mask)) {
        const network = getNetworkAddress(ipv4, mask)
        return `Default gateway must be in the same subnet (${network}/${prefix}).`
      }
    }
  }
  return null
}

/** Returns `true` when `mac` is formatted as six colon-separated hex octets. */
export function isValidMacAddress(mac: string): boolean {
  return typeof mac === 'string' && MAC_PATTERN.test(mac)
}

/** Validates a MAC address and returns an error message or `null`. */
export function validateMacAddress(mac: string | undefined): string | null {
  const value = (mac ?? '').trim()
  if (value.length === 0) return 'MAC address is required.'
  if (!MAC_PATTERN.test(value)) {
    return 'MAC address must use the format xx:xx:xx:xx:xx:xx with hexadecimal digits.'
  }
  return null
}

/* ---------- Duplicate IP detection ---------- */

/** Collects every configured IPv4 address (interface and management) in the topology. */
export function collectAssignedIps(topology: Topology): IpAssignment[] {
  const assignments: IpAssignment[] = []
  for (const device of topology.devices) {
    const mgmtIp = device.config.management?.ipv4Address?.trim()
    if (mgmtIp && isValidIpv4(mgmtIp)) {
      assignments.push({
        ipv4Address: mgmtIp,
        deviceId: device.id,
        deviceName: device.name,
        scope: 'management',
        scopeLabel: 'Management',
      })
    }
    for (const networkInterface of device.interfaces) {
      const ip = device.config.interfaces[networkInterface.id]?.ipv4Address?.trim()
      if (ip && isValidIpv4(ip)) {
        assignments.push({
          ipv4Address: ip,
          deviceId: device.id,
          deviceName: device.name,
          scope: networkInterface.id,
          scopeLabel: networkInterface.name,
        })
      }
    }
  }
  return assignments
}

/** Returns a map of IPv4 address -> conflicting assignments for all duplicate IPs. */
export function findDuplicateIps(topology: Topology): Map<string, IpAssignment[]> {
  const grouped = new Map<string, IpAssignment[]>()
  for (const assignment of collectAssignedIps(topology)) {
    const list = grouped.get(assignment.ipv4Address)
    if (list) list.push(assignment)
    else grouped.set(assignment.ipv4Address, [assignment])
  }
  const duplicates = new Map<string, IpAssignment[]>()
  for (const [ip, list] of grouped) {
    if (list.length > 1) duplicates.set(ip, list)
  }
  return duplicates
}

/** Returns another interface/device assignment that already uses `ipv4`, or `null`. */
export function findIpConflict(
  topology: Topology,
  ipv4: string,
  exclude: { deviceId: string; scope: string },
): IpAssignment | null {
  const target = ipv4.trim()
  if (!isValidIpv4(target)) return null
  for (const assignment of collectAssignedIps(topology)) {
    if (assignment.deviceId === exclude.deviceId && assignment.scope === exclude.scope) continue
    if (assignment.ipv4Address === target) return assignment
  }
  return null
}

/* ---------- Config-level validators ---------- */

function validateAddressBlock(
  config: { ipv4Address?: string; subnetMask?: string; defaultGateway?: string },
  options: {
    topology: Topology
    deviceId: string
    scope: string
    supportsGateway: boolean
  },
): ConfigFieldErrors {
  const errors: ConfigFieldErrors = {}
  const ip = (config.ipv4Address ?? '').trim()
  const mask = (config.subnetMask ?? '').trim()
  const gateway = (config.defaultGateway ?? '').trim()

  const ipError = validateIpv4Address(ip)
  if (ipError) {
    errors.ipv4Address = ipError
  } else if (ip.length > 0) {
    const conflict = findIpConflict(options.topology, ip, { deviceId: options.deviceId, scope: options.scope })
    if (conflict) {
      errors.ipv4Address = `Duplicate IP address: already assigned to ${conflict.deviceName} (${conflict.scopeLabel}).`
    }
  }

  const maskError = validateSubnetMask(mask, { required: ip.length > 0 })
  if (maskError) {
    errors.subnetMask = maskError
  }

  if (!errors.ipv4Address && !errors.subnetMask && ip.length > 0 && mask.length > 0) {
    const hostError = validateHostAddressInSubnet(ip, mask, 'IPv4 address')
    if (hostError) errors.ipv4Address = hostError
  }

  if (options.supportsGateway && gateway.length > 0) {
    if (ip.length === 0) {
      errors.defaultGateway = 'Assign an IPv4 address before configuring a default gateway.'
    } else {
      const gatewayError = validateGateway(gateway, ip, mask)
      if (gatewayError) errors.defaultGateway = gatewayError
    }
  }

  return errors
}

/** Validates a single interface configuration against format, subnet, and topology rules. */
export function validateInterfaceConfig(
  config: InterfaceConfig,
  context: { topology: Topology; deviceId: string; interfaceId: string; supportsGateway: boolean },
): ConfigFieldErrors {
  const errors = validateAddressBlock(config, {
    topology: context.topology,
    deviceId: context.deviceId,
    scope: context.interfaceId,
    supportsGateway: context.supportsGateway,
  })
  const description = (config.description ?? '').trim()
  if (description.length > MAX_INTERFACE_DESCRIPTION_LENGTH) {
    errors.description = `Description can have at most ${MAX_INTERFACE_DESCRIPTION_LENGTH} characters.`
  }
  return errors
}

/** Validates device-level management IPv4 configuration. */
export function validateManagementConfig(
  config: ManagementConfig,
  context: { topology: Topology; deviceId: string },
): ConfigFieldErrors {
  return validateAddressBlock(config, {
    topology: context.topology,
    deviceId: context.deviceId,
    scope: 'management',
    supportsGateway: true,
  })
}

/** Summarizes the validation state of all configured blocks on a single device. */
export function validateDeviceConfig(topology: Topology, device: Device): DeviceValidationSummary {
  const capabilities = getDeviceConfigCapabilities(device.type)
  const errorsByScope: Record<string, ConfigFieldErrors> = {}
  const messages: string[] = []
  let configuredCount = 0
  let duplicateCount = 0

  if (capabilities.management && device.config.management) {
    const mgmt = device.config.management
    if (mgmt.ipv4Address?.trim()) configuredCount += 1
    const errors = validateManagementConfig(mgmt, { topology, deviceId: device.id })
    const entries = Object.values(errors).filter(Boolean) as string[]
    if (entries.length > 0) {
      errorsByScope.management = errors
      if (errors.ipv4Address?.startsWith('Duplicate IP')) duplicateCount += 1
      for (const message of entries) messages.push(`Management: ${message}`)
    }
  }

  for (const networkInterface of device.interfaces) {
    const ifaceConfig = device.config.interfaces[networkInterface.id]
    if (!ifaceConfig) continue
    if (ifaceConfig.ipv4Address?.trim()) configuredCount += 1
    const errors = validateInterfaceConfig(ifaceConfig, {
      topology,
      deviceId: device.id,
      interfaceId: networkInterface.id,
      supportsGateway: capabilities.defaultGateway,
    })
    const entries = Object.values(errors).filter(Boolean) as string[]
    if (entries.length > 0) {
      errorsByScope[networkInterface.id] = errors
      if (errors.ipv4Address?.startsWith('Duplicate IP')) duplicateCount += 1
      for (const message of entries) messages.push(`${networkInterface.name}: ${message}`)
    }
  }

  return {
    valid: messages.length === 0,
    errorsByScope,
    messages,
    configuredCount,
    duplicateCount,
  }
}

/** Returns a validation summary for every device in the topology, keyed by device id. */
export function validateTopologyConfig(topology: Topology): Map<string, DeviceValidationSummary> {
  const map = new Map<string, DeviceValidationSummary>()
  for (const device of topology.devices) {
    map.set(device.id, validateDeviceConfig(topology, device))
  }
  return map
}
