/** Broad grouping used by the device toolbox: hosts and services, or infrastructure. */
export type DeviceCategory = 'end' | 'network'

/** Every device type NETSIM can place on the canvas. */
export type DeviceType =
  | 'pc'
  | 'laptop'
  | 'server'
  | 'printer'
  | 'router'
  | 'switch-l2'
  | 'switch-l3'
  | 'firewall'
  | 'access-point'

export type DeviceStatus = 'online' | 'offline'

export type InterfaceKind = 'ethernet' | 'wireless'

/** Administrative and link state of a device interface. */
export type InterfaceStatus = 'up' | 'down' | 'disabled'

export interface Point {
  x: number
  y: number
}

/** A network interface (port) of a device. */
export interface DeviceInterface {
  /** Stable identifier inside the device, e.g. `eth0`, `fa0/1`, `gi0/0`, `wlan0`. */
  id: string
  /** Display name, e.g. `FastEthernet0/1`. */
  name: string
  kind: InterfaceKind
  status: InterfaceStatus
  /** Simulated burned-in address in the locally administered range, e.g. `02:00:00:04:01:00`. */
  macAddress: string
}

/** Interface settings configured in Phase 3. All fields are optional until configured. */
export interface InterfaceConfig {
  /** IPv4 address in dotted-decimal notation. */
  ipv4Address?: string
  /** Dotted-decimal subnet mask, e.g. `255.255.255.0`. */
  subnetMask?: string
  /** IPv4 address of the default gateway (end devices only). */
  defaultGateway?: string
  /** Optional operator label describing the interface or what it connects to. */
  description?: string
}

/** Device-level management IPv4 configuration (switches, firewalls, access points). */
export interface ManagementConfig {
  /** IPv4 management address in dotted-decimal notation. */
  ipv4Address?: string
  /** Dotted-decimal subnet mask, e.g. `255.255.255.0`. */
  subnetMask?: string
  /** IPv4 address of the default gateway for management traffic. */
  defaultGateway?: string
}

/**
 * Type-specific device settings stored inside topology state so undo/redo and
 * localStorage persistence cover all device configuration.
 */
export interface DeviceConfig {
  /** Settings keyed by interface id. */
  interfaces: Record<string, InterfaceConfig>
  /** Optional management IPv4 settings for infrastructure devices. */
  management?: ManagementConfig
}

/** A device placed on the workspace canvas. */
export interface Device {
  /** Unique id, e.g. `dev-3f9k2q7001`. */
  id: string
  /** User-facing name, e.g. `PC-1`. */
  name: string
  type: DeviceType
  /** Canvas position in React Flow coordinates. */
  position: Point
  status: DeviceStatus
  interfaces: DeviceInterface[]
  config: DeviceConfig
  /** `demo` for devices that came from the built-in demo network; absent or `user` otherwise. */
  origin?: 'demo' | 'user'
}
