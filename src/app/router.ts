import type { LucideIcon } from 'lucide-react'
import { Activity, FlaskConical, LayoutDashboard, MonitorSmartphone, Send, Settings, Shield, Workflow } from 'lucide-react'

/**
 * `available`: the section is complete for the current phase.
 * `partial`: part of the section works now, the rest arrives in `phase`.
 * `planned`: the section only describes what arrives in `phase`.
 */
export type RouteStatus = 'available' | 'partial' | 'planned'

export interface RouteDefinition {
  id: string
  /** Hash path without the leading `#`, e.g. `/workspace`. */
  path: string
  /** Label in the sidebar. */
  label: string
  /** Page heading. */
  title: string
  /** One line shown in the top bar. */
  description: string
  icon: LucideIcon
  /** Roadmap phase that completes the section. */
  phase: number
  status: RouteStatus
}

export const ROUTES = [
  {
    id: 'dashboard',
    path: '/dashboard',
    label: 'Dashboard',
    title: 'Dashboard',
    description: 'Overview of the sample workspace and recent activity',
    icon: LayoutDashboard,
    phase: 1,
    status: 'available',
  },
  {
    id: 'workspace',
    path: '/workspace',
    label: 'Network Workspace',
    title: 'Network Workspace',
    description: 'Read-only preview of the sample network',
    icon: Workflow,
    phase: 2,
    status: 'partial',
  },
  {
    id: 'devices',
    path: '/devices',
    label: 'Devices',
    title: 'Device Catalog',
    description: 'The devices NETSIM can place on a topology',
    icon: MonitorSmartphone,
    phase: 2,
    status: 'partial',
  },
  {
    id: 'simulator',
    path: '/simulator',
    label: 'Packet Simulator',
    title: 'Packet Simulator',
    description: 'Send packets between devices and follow every hop and decision',
    icon: Send,
    phase: 4,
    status: 'available',
  },
  {
    id: 'firewall',
    path: '/firewall',
    label: 'Firewall',
    title: 'Firewall',
    description: 'Write allow and block rules and watch how firewalls decide',
    icon: Shield,
    phase: 5,
    status: 'available',
  },
  {
    id: 'monitoring',
    path: '/monitoring',
    label: 'Network Monitoring',
    title: 'Network Monitoring',
    description: 'Application logs; packet monitoring arrives in Phase 7',
    icon: Activity,
    phase: 7,
    status: 'partial',
  },
  {
    id: 'labs',
    path: '/labs',
    label: 'CCNA Labs',
    title: 'CCNA Labs',
    description: 'Planned for Phase 8',
    icon: FlaskConical,
    phase: 8,
    status: 'planned',
  },
  {
    id: 'settings',
    path: '/settings',
    label: 'Settings',
    title: 'Settings',
    description: 'Appearance, workspace preview and logs',
    icon: Settings,
    phase: 1,
    status: 'available',
  },
] as const satisfies readonly RouteDefinition[]

export type RouteId = (typeof ROUTES)[number]['id']

/** One entry of {@link ROUTES}, with its literal `id`. */
export type RouteEntry = (typeof ROUTES)[number]

export const DEFAULT_ROUTE_ID: RouteId = 'dashboard'

export function getRoute(id: RouteId): RouteEntry {
  return ROUTES.find((route) => route.id === id) ?? ROUTES[0]
}

/** Hash path of a route, e.g. `/workspace`. */
export function routePath(id: RouteId): string {
  return getRoute(id).path
}

/** Full hash for a route, e.g. `#/workspace`. */
export function buildHash(id: RouteId): string {
  return `#${routePath(id)}`
}

/** Normalises a hash such as `#/workspace/` to a path such as `/workspace`. */
function normalizeHash(hash: string): string {
  const withoutHash = hash.replace(/^#/, '').trim().toLowerCase()
  const withSlash = withoutHash.startsWith('/') ? withoutHash : `/${withoutHash}`
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') : withSlash
}

/** Maps a location hash to a route. Unknown or empty hashes resolve to the default route. */
export function parseRoute(hash: string): RouteId {
  const path = normalizeHash(hash)
  return ROUTES.find((route) => route.path === path)?.id ?? DEFAULT_ROUTE_ID
}

/** `true` when the hash is exactly the canonical form of a route, e.g. `#/workspace`. */
export function isCanonicalHash(hash: string): boolean {
  return hash === buildHash(parseRoute(hash))
}
