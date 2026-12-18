/**
 * Illustrative traffic counters shown on the dashboard until the simulation
 * engine (Phase 4) produces real ones. They are always labelled "Sample" in
 * the interface and never mixed with values computed from the workspace.
 *
 * Invariant: every transmitted packet is either received or dropped.
 */
export interface SampleTraffic {
  transmitted: number
  received: number
  dropped: number
}

export const SAMPLE_TRAFFIC: SampleTraffic = Object.freeze({
  transmitted: 1284,
  received: 1267,
  dropped: 17,
})

/** Share of transmitted packets that was dropped, as a fraction between 0 and 1. */
export function dropRate(traffic: SampleTraffic): number {
  if (traffic.transmitted <= 0) return 0
  return traffic.dropped / traffic.transmitted
}
