import { ShieldCheck } from 'lucide-react'
import { PlannedFeaturePage } from '../components/pages/PlannedFeaturePage'

export function FirewallPage() {
  return (
    <PlannedFeaturePage
      title="Firewall"
      phase={5}
      icon={ShieldCheck}
      summary="Write allow and block rules and watch how a firewall decides, packet by packet, whether traffic may pass."
      features={[
        'Create allow rules and block rules.',
        'Filter traffic by source IP address, destination IP address, protocol and port.',
        'Order rules by priority and enable or disable individual rules.',
        'Evaluate the rules whenever a simulated packet reaches a firewall; the first matching rule decides the outcome.',
        'Record every decision and update the status of the packet.',
        'Review security logs with the traffic that was allowed or blocked, the rule responsible, source and destination, protocol and timestamp.',
      ]}
      relatedLinks={[
        { routeId: 'monitoring', label: 'Network Monitoring', description: 'The log viewer that will list firewall decisions.' },
        { routeId: 'workspace', label: 'Network Workspace', description: 'Preview of the sample network topology.' },
        { routeId: 'devices', label: 'Device Catalog', description: 'Includes the firewall device and its ports.' },
      ]}
    />
  )
}
