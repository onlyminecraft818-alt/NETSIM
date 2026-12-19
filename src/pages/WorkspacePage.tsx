import { useCallback, useEffect, useState } from 'react'
import { ReactFlowProvider, useReactFlow } from '@xyflow/react'
import { useServices } from '../app/ServicesContext'
import { EditorCanvas } from '../components/topology/EditorCanvas'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Card } from '../components/ui/Card'
import { Notice } from '../components/ui/Notice'
import { PageHeader } from '../components/ui/PageHeader'
import { ActivityPanel } from '../components/workspace/ActivityPanel'
import { DeviceInspector } from '../components/workspace/DeviceInspector'
import { DeviceToolbox } from '../components/workspace/DeviceToolbox'
import { WorkspaceToolbar } from '../components/workspace/WorkspaceToolbar'
import { DEMO_NETWORK_NAME, workspaceKind } from '../engine/topology/demoTopology'
import type { DeviceType } from '../engine/types'
import { NODE_SIZE } from '../features/topology/editorFlow'
import { useCanvasOptions } from '../features/topology/useCanvasOptions'
import { useStoreState } from '../lib/useStore'

type Pending = 'clear' | 'demo' | null

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
}

export function WorkspacePage() {
  return (
    <ReactFlowProvider>
      <WorkspaceView />
    </ReactFlowProvider>
  )
}

function WorkspaceView() {
  const { topology: store, logs, storage } = useServices()
  const state = useStoreState(store)
  const logState = useStoreState(logs)
  const canvasOptions = useCanvasOptions()
  const { screenToFlowPosition } = useReactFlow()
  const [pending, setPending] = useState<Pending>(null)
  const [rejection, setRejection] = useState<string | null>(null)
  const kind = workspaceKind(state.topology)

  // Add at the centre of the visible canvas, spread so repeated clicks do not stack devices.
  const addAtCentre = useCallback(
    (type: DeviceType) => {
      const canvas = document.querySelector('.netsim-editor')?.getBoundingClientRect()
      const centre = canvas && canvas.width > 0 ? { x: canvas.left + canvas.width / 2, y: canvas.top + canvas.height / 2 } : { x: 400, y: 300 }
      const point = screenToFlowPosition(centre)
      const offset = (store.topology.devices.length % 6) * 24
      store.addDevice(type, { x: point.x - NODE_SIZE.width / 2 + offset, y: point.y - NODE_SIZE.height / 2 + offset })
    },
    [screenToFlowPosition, store],
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target) || document.querySelector('[role="dialog"]')) return
      const mod = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      if (mod && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) store.redo()
        else store.undo()
      } else if (mod && key === 'y') {
        event.preventDefault()
        store.redo()
      } else if (!mod && (event.key === 'Delete' || event.key === 'Backspace')) {
        if (store.deleteSelection()) event.preventDefault()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [store])

  const requestDemo = () => (state.topology.devices.length === 0 ? store.loadDemo() : setPending('demo'))

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Network Workspace"
        description="Build a network: drag devices onto the canvas and connect them. Connections are virtual links inside the simulator; nothing touches real hardware."
      />

      <WorkspaceToolbar
        kind={kind}
        canUndo={state.past.length > 0}
        canRedo={state.future.length > 0}
        canDelete={state.selectedDeviceId !== null || state.selectedConnectionId !== null}
        hasDevices={state.topology.devices.length > 0}
        savedAt={state.savedAt}
        storageAvailable={storage.isAvailable}
        onUndo={() => store.undo()}
        onRedo={() => store.redo()}
        onDelete={() => store.deleteSelection()}
        onLoadDemo={requestDemo}
        onClear={() => setPending('clear')}
      />

      {rejection && (
        <Notice tone="warning" title="Connection not created">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{rejection}</span>
            <button type="button" className="focus-ring rounded text-xs text-ink-muted underline" onClick={() => setRejection(null)}>Dismiss</button>
          </div>
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[200px_minmax(0,1fr)_340px] xl:grid-cols-[210px_minmax(0,1fr)_360px]">
        <Card title="Devices" className="lg:order-1" bodyClassName="p-0">
          <DeviceToolbox onAdd={addAtCentre} />
        </Card>
        <Card className="min-w-0 lg:order-2" bodyClassName="p-3">
          <EditorCanvas store={store} options={canvasOptions} className="h-[420px] lg:h-[600px]" onConnectionRejected={setRejection} />
        </Card>
        <Card title="Inspector" className="lg:order-3 lg:max-h-[660px] lg:overflow-y-auto" bodyClassName="p-0">
          <DeviceInspector store={store} state={state} />
        </Card>
      </div>

      <Card title="Activity" description="Recent workspace events." bodyClassName="py-1">
        <ActivityPanel entries={logState.entries} />
      </Card>

      <ConfirmDialog
        open={pending === 'clear'}
        title="Clear the workspace?"
        confirmLabel="Clear workspace"
        onCancel={() => setPending(null)}
        onConfirm={() => {
          store.clear()
          setPending(null)
        }}
      >
        All {state.topology.devices.length} devices and {state.topology.connections.length} connections are removed. You can bring them back with Undo.
      </ConfirmDialog>
      <ConfirmDialog
        open={pending === 'demo'}
        title={`Replace the workspace with the ${DEMO_NETWORK_NAME.toLowerCase()}?`}
        confirmLabel="Load demo network"
        tone="default"
        onCancel={() => setPending(null)}
        onConfirm={() => {
          store.loadDemo()
          setPending(null)
        }}
      >
        Your current devices and connections are replaced by the demo network. You can bring them back with Undo.
      </ConfirmDialog>
    </div>
  )
}
