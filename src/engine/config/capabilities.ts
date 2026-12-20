import type { DeviceType } from '../types/device'

/** Describes which Phase 3 configuration controls apply to a device type. */
export interface DeviceConfigCapabilities {
  /** Whether individual interfaces accept IPv4 address and subnet mask settings. */
  interfaceIpv4: boolean
  /** Whether individual interfaces accept a default gateway (end hosts). */
  defaultGateway: boolean
  /** Whether the device exposes a management IPv4 configuration block. */
  management: boolean
  /** Whether interfaces accept a descriptive label. */
  interfaceDescription: boolean
  /** Whether interfaces can be administratively enabled or disabled. */
  interfaceToggle: boolean
  /** Whether the device holds an ordered firewall rule list (Phase 5). */
  firewallRules: boolean
}

const CAPABILITIES: Record<DeviceType, DeviceConfigCapabilities> = {
  pc: {
    firewallRules: false,
    interfaceIpv4: true,
    defaultGateway: true,
    management: false,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  laptop: {
    firewallRules: false,
    interfaceIpv4: true,
    defaultGateway: true,
    management: false,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  server: {
    firewallRules: false,
    interfaceIpv4: true,
    defaultGateway: true,
    management: false,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  printer: {
    firewallRules: false,
    interfaceIpv4: true,
    defaultGateway: true,
    management: false,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  router: {
    firewallRules: false,
    interfaceIpv4: true,
    defaultGateway: false,
    management: false,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  'switch-l2': {
    firewallRules: false,
    interfaceIpv4: false,
    defaultGateway: false,
    management: true,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  'switch-l3': {
    firewallRules: false,
    interfaceIpv4: true,
    defaultGateway: false,
    management: true,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  firewall: {
    firewallRules: true,
    interfaceIpv4: true,
    defaultGateway: false,
    management: true,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  'access-point': {
    firewallRules: false,
    interfaceIpv4: false,
    defaultGateway: false,
    management: true,
    interfaceDescription: true,
    interfaceToggle: true,
  },
}

/** Returns the Phase 3 configuration capabilities for a device type. */
export function getDeviceConfigCapabilities(type: DeviceType): DeviceConfigCapabilities {
  return CAPABILITIES[type]
}
