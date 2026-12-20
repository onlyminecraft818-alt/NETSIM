import { Table2 } from 'lucide-react'
import type { Device } from '../../engine/types'
import type { SimulationTables } from '../../features/packets/packetTypes'
import { EmptyState } from '../ui/EmptyState'

export interface SimulationTablesProps {
  tables: SimulationTables
  devices: Map<string, Device>
}

/**
 * The simulated ARP caches and MAC address tables, exactly as the engine holds
 * them. Both start empty and only fill through the operations the packet made.
 */
export function SimulationTables({ tables, devices }: SimulationTablesProps) {
  const arpRows = Object.entries(tables.arp).flatMap(([deviceId, entries]) =>
    entries.map((entry) => ({ deviceId, device: devices.get(deviceId)?.name ?? deviceId, ...entry })),
  )
  const macRows = Object.entries(tables.mac).flatMap(([deviceId, entries]) =>
    entries.map((entry) => ({ deviceId, device: devices.get(deviceId)?.name ?? deviceId, ...entry })),
  )

  if (arpRows.length === 0 && macRows.length === 0) {
    return (
      <EmptyState
        icon={Table2}
        title="The simulated tables are empty"
        description="ARP caches and MAC address tables fill in as the packet is resolved and forwarded. Restart the simulation to empty them again."
      />
    )
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <section aria-label="ARP caches">
        <h3 className="text-[13px] leading-5 font-semibold text-ink">ARP caches</h3>
        {arpRows.length === 0 ? (
          <p className="mt-1 text-[13px] leading-5 text-ink-muted">No device has resolved an address yet.</p>
        ) : (
          <table className="mt-2 w-full border-collapse text-left text-xs leading-5">
            <thead>
              <tr className="border-b border-line text-ink-subtle">
                <th scope="col" className="py-1.5 pr-3 font-medium">Device</th>
                <th scope="col" className="py-1.5 pr-3 font-medium">IP address</th>
                <th scope="col" className="py-1.5 pr-3 font-medium">MAC address</th>
                <th scope="col" className="py-1.5 font-medium">Learned via</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {arpRows.map((row) => (
                <tr key={`${row.deviceId}-${row.ip}`}>
                  <td className="py-1.5 pr-3 font-medium text-ink">{row.device}</td>
                  <td className="py-1.5 pr-3 font-mono text-ink">{row.ip}</td>
                  <td className="py-1.5 pr-3 font-mono text-ink">{row.mac}</td>
                  <td className="py-1.5 text-ink-muted">{row.learnedVia === 'arp-reply' ? 'ARP reply' : 'ARP request'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-label="MAC address tables">
        <h3 className="text-[13px] leading-5 font-semibold text-ink">MAC address tables</h3>
        {macRows.length === 0 ? (
          <p className="mt-1 text-[13px] leading-5 text-ink-muted">No bridge has learned an address yet.</p>
        ) : (
          <table className="mt-2 w-full border-collapse text-left text-xs leading-5">
            <thead>
              <tr className="border-b border-line text-ink-subtle">
                <th scope="col" className="py-1.5 pr-3 font-medium">Bridge</th>
                <th scope="col" className="py-1.5 pr-3 font-medium">MAC address</th>
                <th scope="col" className="py-1.5 font-medium">Port</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {macRows.map((row) => (
                <tr key={`${row.deviceId}-${row.mac}`}>
                  <td className="py-1.5 pr-3 font-medium text-ink">{row.device}</td>
                  <td className="py-1.5 pr-3 font-mono text-ink">{row.mac}</td>
                  <td className="py-1.5 text-ink-muted">{portLabel(devices, row.deviceId, row.interfaceId)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}

function portLabel(devices: Map<string, Device>, deviceId: string, interfaceId: string): string {
  return devices.get(deviceId)?.interfaces.find((candidate) => candidate.id === interfaceId)?.name ?? interfaceId
}
