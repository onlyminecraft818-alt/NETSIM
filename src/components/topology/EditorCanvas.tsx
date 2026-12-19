

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  MiniMap,
  Panel,
  ReactFlow,
  useNodesInitialized,
  useReactFlow,
  type Connection as FlowConnection,
  type OnNodesChange,
} from '@xyflow/react'
import { isDeviceType } from '../../engine/catalog/deviceCatalog'
import { canvasFitViewOptions, isMiniMapShown, MIN_ZOOM } from '../../features/topology/canvasLayout'
import { mergeNodes, NODE_SIZE, toEditorElements, type EditorFlowNode } from '../../features/topology/editorFlow'
import type { TopologyStore } from '../../features/topology/topologyStore'
import { useStoreState } from '../../lib/useStore'
import { useElementSize } from '../../lib/useElementSize'
import { cx } from '../../lib/cx'
import { Button } from '../ui/Button'
import { EditableDeviceNode } from './EditableDeviceNode'
import type { CanvasOptions } from './TopologyCanvas'

export const DEVICE_DRAG_TYPE = 'application/netsim-device'

const NODE_TYPES = { device: EditableDeviceNode }

export interface EditorCanvasProps {
  store: TopologyStore
  options: CanvasOptions
  className?: string
  /** Called with a plain-language reason when the user draws a connection that is not allowed. */
  onConnectionRejected: (message: string) => void
}

/**
 * Editable React Flow canvas. It renders from the topology store and reports
 * gestures back to it: drops add devices, drags move them, drawn lines call
 * `connect`. It must be rendered inside a `ReactFlowProvider`.
 */
export function EditorCanvas({ store, options, className, onConnectionRejected }: EditorCanvasProps) {
  const { ref, size } = useElementSize<HTMLDivElement>()
  const measured = size.width > 0 && size.height > 0

  return (
    <div ref={ref} className={cx('netsim-flow netsim-editor overflow-hidden rounded-lg border border-line', className)}>
      {measured && (
        <Flow
          store={store}
          options={options}
          miniMapShown={isMiniMapShown(options.showMiniMap, size)}
          onConnectionRejected={onConnectionRejected}
        />
      )}
    </div>
  )
}

interface FlowProps {
  store: TopologyStore
  options: CanvasOptions
  miniMapShown: boolean
  onConnectionRejected: (message: string) => void
}

function Flow({ store, options, miniMapShown, onConnectionRejected }: FlowProps) {
  const state = useStoreState(store)
  const { screenToFlowPosition, fitView } = useReactFlow()
  const nodesReady = useNodesInitialized()
  const fitViewOptions = useMemo(() => canvasFitViewOptions(miniMapShown), [miniMapShown])

  const desired = useMemo(
    () =>
      toEditorElements(
        state.topology,
        { deviceId: state.selectedDeviceId, connectionId: state.selectedConnectionId },
        options.animate,
      ),
    [state.topology, state.selectedDeviceId, state.selectedConnectionId, options.animate],
  )

  const [nodes, setNodes] = useState<EditorFlowNode[]>(desired.nodes)

  useEffect(() => {
    setNodes((previous) => mergeNodes(previous, desired.nodes))
  }, [desired.nodes])

  // Fit the view when a workspace goes from empty to filled (demo load, undo of a clear).
  const deviceCount = state.topology.devices.length
  const previousCount = useRef(deviceCount)

  useEffect(() => {
    const wasEmpty = previousCount.current === 0
    previousCount.current = deviceCount
    if (wasEmpty && deviceCount > 1 && nodesReady) void fitView(fitViewOptions)
  }, [deviceCount, nodesReady, fitView, fitViewOptions])

  const onNodesChange = useCallback<OnNodesChange<EditorFlowNode>>(
    (changes) => {
      // Selection and removal are decided by the store, not by React Flow.
      for (const change of changes.toArray()) {
        if (change.type === 'select' || change.type === 'remove') changes.remove(change)
      }

      const moves: Record<string, { x: number; y: number }> = {}

      for (const change of changes.getByType('position')) {
        if (change.position) moves[change.id] = change.position
      }

      setNodes((previous) => changes.applyTo(previous))

      if (Object.keys(moves).length > 0) store.previewMove(moves)
    },
    [store],
  )

  const onConnect = useCallback(
    (connection: FlowConnection) => {
      const result = store.connect(connection.source, connection.target)
      if (!result.ok) onConnectionRejected(result.message)
    },
    [store, onConnectionRejected],
  )

  const onDragOver = useCallback((event: DragEvent) => {
    if (!event.dataTransfer.types.includes(DEVICE_DRAG_TYPE)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }, [])

  const onDrop = useCallback(
    (event: DragEvent) => {
      const type = event.dataTransfer.getData(DEVICE_DRAG_TYPE)
      if (!isDeviceType(type)) return

      event.preventDefault()

      const point = screenToFlowPosition({ x: event.clientX, y: event.clientY })

      store.addDevice(type, {
        x: point.x - NODE_SIZE.width / 2,
        y: point.y - NODE_SIZE.height / 2,
      })
    },
    [screenToFlowPosition, store],
  )

  return (
    <ReactFlow
      nodes={nodes}
      edges={desired.edges}
      nodeTypes={NODE_TYPES}
      onNodesChange={onNodesChange}
      onConnect={onConnect}
      onNodeClick={(_, node) => store.selectDevice(node.id)}
      onEdgeClick={(_, edge) => store.selectConnection(edge.id)}
      onPaneClick={() => store.clearSelection()}
      onNodeDragStop={() => store.endDrag()}
      onDragOver={onDragOver}
      onDrop={onDrop}
      connectionMode={ConnectionMode.Loose}
      fitView
      fitViewOptions={fitViewOptions}
      minZoom={MIN_ZOOM}
      maxZoom={2.5}
      snapToGrid
      snapGrid={[12, 12]}
      deleteKeyCode={null}
      selectionKeyCode={null}
      zoomOnDoubleClick={false}
      nodesConnectable
      nodesDraggable
      elementsSelectable
      preventScrolling
      role="application"
      aria-label="Network topology editor"
    >
      {options.showGrid && (
        <Background
          variant={BackgroundVariant.Lines}
          gap={24}
          lineWidth={1}
        />
      )}

      {deviceCount === 0 && (
        <Panel position="top-center" className="mt-24">
          <div className="max-w-xs rounded-lg border border-line bg-surface px-4 py-3 text-center shadow-card">
            <p className="text-sm font-medium text-ink">The workspace is empty</p>
            <p className="mt-1 text-xs leading-5 text-ink-muted">
              Drag a device from the toolbox onto the canvas, or start from the demo network.
            </p>
            <Button
              size="sm"
              variant="primary"
              className="mt-3"
              onClick={() => store.loadDemo()}
            >
              Load demo network
            </Button>
          </div>
        </Panel>
      )}

      {miniMapShown && (
        <MiniMap
          ariaLabel="Network topology mini-map"
          pannable
          zoomable
        />
      )}
    </ReactFlow>
  )
}


