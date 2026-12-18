import type { LogLevel } from '../../engine/types'

/**
 * Illustrative entries that show what the activity feed will report once the
 * simulation engine (Phase 4) runs packets. Every entry is labelled "Sample"
 * in the interface. The events describe traffic in the sample network and are
 * written to be accurate for that topology.
 */
export interface SampleEvent {
  level: LogLevel
  title: string
  detail: string
}

export const SAMPLE_EVENTS: readonly SampleEvent[] = [
  {
    level: 'info',
    title: 'PC-1 sends an ARP request',
    detail: 'Who has 192.168.10.1? The request leaves Ethernet0 as a broadcast frame.',
  },
  {
    level: 'success',
    title: 'Switch-1 learns a MAC address',
    detail: 'MAC address table: 02:00:00:01:01:00 is reachable through FastEthernet0/1.',
  },
  {
    level: 'info',
    title: 'Switch-1 floods the broadcast',
    detail: 'A broadcast frame is forwarded out of every port except the port it arrived on.',
  },
  {
    level: 'success',
    title: 'Router-1 answers the ARP request',
    detail: 'ARP reply: 192.168.10.1 uses the MAC address of GigabitEthernet0/0.',
  },
  {
    level: 'info',
    title: 'PC-1 sends a packet to Server-1',
    detail: 'The destination 192.168.20.10 is on another subnet, so the frame goes to the default gateway.',
  },
  {
    level: 'success',
    title: 'Router-1 forwards the packet',
    detail: 'Routing table: 192.168.20.0/24 is directly connected through GigabitEthernet0/1.',
  },
  {
    level: 'success',
    title: 'Server-1 receives the packet',
    detail: 'The request is delivered and the reply follows the reverse path.',
  },
  {
    level: 'warning',
    title: 'PC-3 sends to 10.0.0.5',
    detail: 'No route to 10.0.0.5. The packet is dropped and PC-3 is told the destination is unreachable.',
  },
]
