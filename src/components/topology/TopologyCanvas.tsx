import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  type Edge,
} from '@xyflow/react'
import type { Topology } from '../../engine/types'
import { canvasFitViewOptions, isMiniMapShown, MIN_ZOOM, needsFit, type CanvasFit } from '../../features/topology/canvasLayout'
import { toFlowElements } from '../../features/topology/flowAdapter'
import { cx } from '../../lib/cx'
import { useElementSize, type ElementSize } from '../../lib/useElementSize'
import { DeviceNode } from './DeviceNode'

export interface CanvasOptions {
  showGrid: boolean
  showMiniMap: boolean
  animate: boolean
}

export interface TopologyCanvasProps {
  topology: Topology
  options: CanvasOptions
  /** Accessible name of the canvas region. */
  label: string
  /**
   * Height of the canvas, for example `h-[360px]`, or a flex rule such as
   * `min-h-[320px] flex-1` when the canvas should fill a flex column. The
   * canvas must always receive its height from a class.
   */
  className?: string
  /** Content shown in the top-right corner, for example counts. */
  header?: ReactNode
}

/** Defined once: React Flow warns when it receives a new `nodeTypes` object on every render. */
const NODE_TYPES = { device: DeviceNode }

interface FlowCanvasProps {
  nodes: ReturnType<typeof toFlowElements>['nodes']
  edges: Edge[]
  options: CanvasOptions
  label: string
  header?: ReactNode
  miniMapShown: boolean
  size: ElementSize
}

/**
 * Read-only rendering of a topology with React Flow: pan, zoom, fit to view
 * and a mini-map work, but devices cannot be moved or connected. Editing
 * arrives in Phase 2.
 *
 * The devices are fitted with a margin that holds the canvas controls, so the
 * legend, the zoom controls and the mini-map never cover a device. The
 * mini-map is only drawn on canvases large enough for it.
 */
export function TopologyCanvas({ topology, options, label, className, header }: TopologyCanvasProps) {
  const { nodes, edges } = useMemo(() => toFlowElements(topology, options.animate), [topology, options.animate])
  const { ref, size } = useElementSize<HTMLDivElement>()
  const miniMapShown = isMiniMapShown(options.showMiniMap, size)
  const measured = size.width > 0 && size.height > 0

  // React Flow fits the devices once, as soon as they are measured, and that
  // first fit is the one that stays on screen. The canvas is therefore
  // measured before React Flow mounts, so the fit already reserves the space
  // of the mini-map when the canvas is large enough for one.
  return (
    <ReactFlowProvider>
      <div ref={ref} className={cx('netsim-flow overflow-hidden rounded-lg border border-line', className)}>
        {measured && (
          <FlowCanvas
            nodes={nodes}
            edges={edges}
            options={options}
            label={label}
            header={header}
            miniMapShown={miniMapShown}
            size={size}
          />
        )}
      </div>
    </ReactFlowProvider>
  )
}

function FlowCanvas({ nodes, edges, options, label, header, miniMapShown, size }: FlowCanvasProps) {
  const { fitView } = useReactFlow()
  const nodesReady = useNodesInitialized()
  const fitViewOptions = useMemo(() => canvasFitViewOptions(miniMapShown), [miniMapShown])
  // The canvas size and the reserved space of the fit that is already on screen.
  const fitted = useRef<CanvasFit>({ options: fitViewOptions, width: size.width, height: size.height })

  // React Flow fits the devices once, as soon as they are measured. Afterwards
  // they are fitted again whenever the canvas changes size or the mini-map
  // appears or disappears, so the diagram stays centred and clear of the
  // controls.
  useEffect(() => {
    const next: CanvasFit = { options: fitViewOptions, width: size.width, height: size.height }
    if (!nodesReady || !needsFit(fitted.current, next)) return
    fitted.current = next
    fitView(fitViewOptions)
  }, [nodesReady, fitViewOptions, size.width, size.height, fitView])

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={NODE_TYPES}
      fitView
      fitViewOptions={fitViewOptions}
      minZoom={MIN_ZOOM}
      maxZoom={2.5}
      nodesDraggable={false}
      nodesConnectable={false}
      nodesFocusable={false}
      elementsSelectable={false}
      edgesFocusable={false}
      edgesReconnectable={false}
      deleteKeyCode={null}
      zoomOnDoubleClick={false}
      preventScrolling
      aria-label={label}
    >
      {options.showGrid && <Background variant={BackgroundVariant.Lines} gap={24} lineWidth={1} />}
      <Panel position="top-left">
        <CanvasLegend />
      </Panel>
      {header && <Panel position="top-right">{header}</Panel>}
      {miniMapShown && <MiniMap ariaLabel={`${label} mini-map`} />}
      <Controls showInteractive={false} fitViewOptions={fitViewOptions} />
    </ReactFlow>
  )
}

function LegendItem({ swatch, children }: { swatch: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className={cx('h-2.5 w-2.5 rounded-sm', swatch)} aria-hidden />
      {children}
    </li>
  )
}

function CanvasLegend() {
  return (
    <ul
      aria-label="Legend"
      className="flex max-w-[calc(100%-12px)] flex-wrap gap-x-4 gap-y-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs leading-5 text-ink-muted shadow-card"
    >
      <LegendItem swatch="bg-accent-strong/50">End device</LegendItem>
      <LegendItem swatch="bg-accent/60">Network device</LegendItem>
      <LegendItem swatch="h-0.5 w-4 rounded-none bg-(--ns-flow-edge)">Link</LegendItem>
    </ul>
  )
}
