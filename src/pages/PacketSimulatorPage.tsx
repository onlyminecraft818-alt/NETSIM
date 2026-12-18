import { Send } from 'lucide-react'
import { PlannedFeaturePage } from '../components/pages/PlannedFeaturePage'

export function PacketSimulatorPage() {
  return (
    <PlannedFeaturePage
      title="Packet Simulator"
      phase={4}
      icon={Send}
      summary="Start simulated traffic between two devices and follow the packet hop by hop through the network, with every address and decision explained."
      features={[
        'Start a packet between any two devices, for example from a PC to a server or from one subnet to another.',
        'Inspect the packet: source and destination IP address, source and destination MAC address, protocol, status and current position.',
        'Start, pause, resume, stop and reset a simulation, or step through the packet journey one hop at a time.',
        'Watch the packet move across the topology from device to device.',
        'Walk through the seven OSI layers and see how a packet is encapsulated and decapsulated at each stage.',
        'Simulate local network communication, ARP resolution, Ethernet frame forwarding, switching, default gateway use and routing decisions.',
        'Report unreachable destinations honestly: a packet fails when the configuration does not support it.',
      ]}
      relatedLinks={[
        { routeId: 'workspace', label: 'Network Workspace', description: 'Preview of the sample network topology.' },
        { routeId: 'monitoring', label: 'Network Monitoring', description: 'The activity feed that will list packet events.' },
        { routeId: 'devices', label: 'Device Catalog', description: 'The devices that send and receive packets.' },
      ]}
    />
  )
}
