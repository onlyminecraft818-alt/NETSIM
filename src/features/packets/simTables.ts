import type { ArpEntry, MacTableEntry, SimulationTables } from './packetTypes'

/**
 * Simulated ARP caches, one per device, and simulated MAC address tables, one
 * per bridge. Both live only inside a simulation run: restarting clears them,
 * exactly like a lab where you power-cycle the equipment.
 */
export class SimTables {
  private readonly arp = new Map<string, Map<string, ArpEntry>>()
  private readonly mac = new Map<string, Map<string, MacTableEntry>>()

  /** Looks up the MAC a device has cached for `ip`, or `null` on a cache miss. */
  arpLookup(deviceId: string, ip: string): ArpEntry | null {
    return this.arp.get(deviceId)?.get(ip) ?? null
  }

  /** Stores or refreshes an ARP entry of one device. */
  arpLearn(deviceId: string, entry: ArpEntry): void {
    let cache = this.arp.get(deviceId)
    if (!cache) {
      cache = new Map()
      this.arp.set(deviceId, cache)
    }
    cache.set(entry.ip, entry)
  }

  /** Looks up the port a bridge reaches `mac` through, or `null` on a table miss. */
  macLookup(deviceId: string, mac: string): MacTableEntry | null {
    return this.mac.get(deviceId)?.get(mac.toLowerCase()) ?? null
  }

  /** Stores or refreshes a MAC address table entry of one bridge. */
  macLearn(deviceId: string, entry: MacTableEntry): void {
    let table = this.mac.get(deviceId)
    if (!table) {
      table = new Map()
      this.mac.set(deviceId, table)
    }
    table.set(entry.mac.toLowerCase(), entry)
  }

  /** Read-only snapshot for the UI and for tests. */
  snapshot(): SimulationTables {
    const record = <T>(maps: Map<string, Map<string, T>>): Record<string, T[]> => {
      const result: Record<string, T[]> = {}
      for (const [key, values] of maps) {
        result[key] = Array.from(values.values())
      }
      return result
    }
    return { arp: record(this.arp), mac: record(this.mac) }
  }
}
