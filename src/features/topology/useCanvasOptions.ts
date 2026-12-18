import { useMemo } from 'react'
import { useServices } from '../../app/ServicesContext'
import { useStoreState } from '../../lib/useStore'
import type { CanvasOptions } from '../../components/topology/TopologyCanvas'

/** Canvas options derived from the settings. Connection animation is off while reduced motion is enabled. */
export function useCanvasOptions(): CanvasOptions {
  const { settings } = useServices()
  const state = useStoreState(settings)
  const { showGrid, showMiniMap, animateConnections, reduceMotion } = state

  return useMemo(
    () => ({ showGrid, showMiniMap, animate: animateConnections && !reduceMotion }),
    [showGrid, showMiniMap, animateConnections, reduceMotion],
  )
}
