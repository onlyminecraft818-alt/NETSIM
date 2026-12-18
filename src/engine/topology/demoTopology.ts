import type { Topology } from '../types'
import { createSampleTopology } from './sampleTopology'

/** Name shown for the demo network in the workspace toolbar and the activity log. */
export const DEMO_NETWORK_NAME = 'Demo network'

/**
 * The demo network of the workspace: the Phase 1 sample (three PCs, one Layer 2
 * switch, one router, one server) with every device tagged `origin: 'demo'`
 * so it can be told apart from devices the user adds.
 */
export function createDemoTopology(): Topology {
  const sample = createSampleTopology()
  return { ...sample, devices: sample.devices.map((device) => ({ ...device, origin: 'demo' as const })) }
}

export type WorkspaceKind = 'empty' | 'demo' | 'mixed' | 'user'

/** Classifies the workspace by where its devices came from. */
export function workspaceKind(topology: Topology): WorkspaceKind {
  if (topology.devices.length === 0) return 'empty'
  const demo = topology.devices.filter((device) => device.origin === 'demo').length
  if (demo === topology.devices.length) return 'demo'
  return demo === 0 ? 'user' : 'mixed'
}

export const WORKSPACE_KIND_LABELS: Record<WorkspaceKind, string> = {
  empty: 'Empty workspace',
  demo: 'Demo network',
  mixed: 'Demo + your devices',
  user: 'Your network',
}
