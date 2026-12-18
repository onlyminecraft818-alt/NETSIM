/** A guided exercise of the CCNA labs section, delivered in Phase 8. */
export interface LabDefinition {
  /** Stable identifier, usable for links and progress storage. */
  id: string
  title: string
  /** Networking concepts the lab practices. */
  concepts: readonly string[]
}

/** Every part each lab is built from, in the order they are presented. */
export const LAB_PARTS: readonly string[] = [
  'Objective',
  'Scenario',
  'Instructions',
  'Required topology',
  'Tasks',
  'Validation',
  'Result',
  'Explanation of the concepts involved',
]

/** The guided labs planned for Phase 8. */
export const LABS: readonly LabDefinition[] = [
  { id: 'basic-lan', title: 'Basic LAN setup', concepts: ['Cabling', 'Switching'] },
  { id: 'static-ip', title: 'Static IP configuration', concepts: ['IPv4 addressing', 'Default gateway'] },
  { id: 'subnetting', title: 'Subnetting practice', concepts: ['Subnet masks', 'Address ranges'] },
  { id: 'switch-connections', title: 'Connecting devices through a switch', concepts: ['MAC learning', 'Frame forwarding'] },
  { id: 'router-configuration', title: 'Router configuration', concepts: ['Interfaces', 'Routing table'] },
  { id: 'static-routing', title: 'Static routing', concepts: ['Static routes', 'Next hop'] },
  { id: 'vlan-configuration', title: 'VLAN configuration', concepts: ['VLANs', 'Access ports'] },
  { id: 'trunk-configuration', title: 'Trunk configuration', concepts: ['Trunk ports', 'Tagged frames'] },
  { id: 'inter-vlan-routing', title: 'Inter-VLAN routing', concepts: ['Router on a stick', 'Switch virtual interfaces'] },
  { id: 'firewall-rules', title: 'Firewall access rules', concepts: ['Access rules', 'Rule priority'] },
  {
    id: 'connectivity-troubleshooting',
    title: 'Troubleshooting network connectivity',
    concepts: ['IP configuration', 'ARP', 'Routing'],
  },
]
