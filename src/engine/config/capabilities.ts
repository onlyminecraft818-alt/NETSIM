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
}

const CAPABILITIES: Record<DeviceType, DeviceConfigCapabilities> = {
  pc: {
    interfaceIpv4: true,
    defaultGateway: true,
    management: false,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  laptop: {
    interfaceIpv4: true,
    defaultGateway: true,
    management: false,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  server: {
    interfaceIpv4: true,
    defaultGateway: true,
    management: false,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  printer: {
    interfaceIpv4: true,
    defaultGateway: true,
    management: false,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  router: {
    interfaceIpv4: true,
    defaultGateway: false,
    management: false,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  'switch-l2': {
    interfaceIpv4: false,
    defaultGateway: false,
    management: true,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  'switch-l3': {
    interfaceIpv4: true,
    defaultGateway: false,
    management: true,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  firewall: {
    interfaceIpv4: true,
    defaultGateway: false,
    management: true,
    interfaceDescription: true,
    interfaceToggle: true,
  },
  'access-point': {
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
