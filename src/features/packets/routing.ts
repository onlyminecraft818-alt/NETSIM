import { getNetworkAddress, parseIpv4, subnetMaskToPrefix } from '../../engine/config/validation'
import { findDevice } from '../../engine/topology/selectors'
import type { DeviceType, Topology } from '../../engine/types'
import { isRoutingDevice } from './networkGraph'

/**
 * Routing decisions of the packet engine.
 *
 * The Phase 3 data model stores IPv4 addresses per interface but has no place
 * for routing entries yet (they arrive with Phase 6), so the routing table of
 * a device is built from what really exists: its directly connected subnets.
 * The lookup itself is a real longest-prefix match, so static routes can be
 * added to the same table later without changing the engine.
 */

/** One directly connected route of a routing device. */
export interface ConnectedRoute {
  deviceId: string
  interfaceId: string
  /** Network address in dotted decimal, e.g. `192.168.2.0`. */
  network: string
  /** Prefix length of the interface mask, 1–30. */
  prefixLength: number
  /** The interface's own IPv4 address (the next hop's own gateway address). */
  interfaceIp: string
}

/** Device types that hold a routing table. */
export const ROUTING_TABLE_TYPES: readonly DeviceType[] = ['router', 'switch-l3', 'firewall']

/**
 * Builds the routing table of a device from its configuration: one route per
 * up interface that has a valid IPv4 address and a valid subnet mask.
 */
export function connectedRoutes(topology: Topology, deviceId: string): ConnectedRoute[] {
  const device = findDevice(topology, deviceId)
  if (!device || !isRoutingDevice(device.type)) return []
  const routes: ConnectedRoute[] = []
  for (const networkInterface of device.interfaces) {
    if (networkInterface.status !== 'up') continue
    const config = device.config.interfaces[networkInterface.id]
    const ip = config?.ipv4Address?.trim() ?? ''
    const mask = config?.subnetMask?.trim() ?? ''
    const ipValue = parseIpv4(ip)
    const prefixLength = subnetMaskToPrefix(mask)
    if (ipValue === null || prefixLength === null) continue
    const network = getNetworkAddress(ip, mask)
    if (!network) continue
    routes.push({ deviceId, interfaceId: networkInterface.id, network, prefixLength, interfaceIp: ip })
  }
  return routes
}

/**
 * Longest-prefix match: returns the route whose subnet contains `ipValue` with
 * the highest prefix length. Ties keep the first route, so the result is
 * deterministic. Returns `null` when no route matches — the router has no path
 * to the destination and must drop the packet.
 */
export function longestPrefixMatch(routes: readonly ConnectedRoute[], ipValue: string): ConnectedRoute | null {
  const target = parseIpv4(ipValue)
  if (target === null) return null
  let best: ConnectedRoute | null = null
  let bestPrefix = -1
  for (const route of routes) {
    const network = parseIpv4(route.network)
    const maskValue = (0xffffffff << (32 - route.prefixLength)) >>> 0
    if (network === null) continue
    if (((network & maskValue) >>> 0) !== ((target & maskValue) >>> 0)) continue
    if (route.prefixLength > bestPrefix) {
      best = route
      bestPrefix = route.prefixLength
    }
  }
  return best
}
