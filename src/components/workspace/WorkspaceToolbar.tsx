import { Maximize2, Redo2, Trash2, Undo2, ZoomIn, ZoomOut, Eraser, Network } from 'lucide-react'
import { useReactFlow } from '@xyflow/react'
import { WORKSPACE_KIND_LABELS, type WorkspaceKind } from '../../engine/topology/demoTopology'
import { formatTime } from '../../lib/format'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'

export interface WorkspaceToolbarProps {
  kind: WorkspaceKind
  canUndo: boolean
  canRedo: boolean
  canDelete: boolean
  hasDevices: boolean
  savedAt: number | null
  storageAvailable: boolean
  onUndo: () => void
  onRedo: () => void
  onDelete: () => void
  onLoadDemo: () => void
  onClear: () => void
}

/** Top toolbar. Zoom and fit act on the canvas through React Flow, so it must sit inside the provider. */
export function WorkspaceToolbar(props: WorkspaceToolbarProps) {
  const { zoomIn, zoomOut, fitView } = useReactFlow()
  return (
    <div role="toolbar" aria-label="Workspace toolbar" className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 shadow-card">
      <Button size="sm" onClick={props.onUndo} disabled={!props.canUndo}><Undo2 className="h-4 w-4" aria-hidden /> Undo</Button>
      <Button size="sm" onClick={props.onRedo} disabled={!props.canRedo}><Redo2 className="h-4 w-4" aria-hidden /> Redo</Button>
      <span className="mx-1 h-5 w-px bg-line" aria-hidden />
      <Button size="sm" onClick={() => void zoomIn({ duration: 150 })}><ZoomIn className="h-4 w-4" aria-hidden /> Zoom in</Button>
      <Button size="sm" onClick={() => void zoomOut({ duration: 150 })}><ZoomOut className="h-4 w-4" aria-hidden /> Zoom out</Button>
      <Button size="sm" onClick={() => void fitView({ padding: 0.2, duration: 200 })} disabled={!props.hasDevices}><Maximize2 className="h-4 w-4" aria-hidden /> Fit to screen</Button>
      <span className="mx-1 h-5 w-px bg-line" aria-hidden />
      <Button size="sm" variant="danger" onClick={props.onDelete} disabled={!props.canDelete}><Trash2 className="h-4 w-4" aria-hidden /> Delete selected</Button>
      <Button size="sm" onClick={props.onLoadDemo}><Network className="h-4 w-4" aria-hidden /> Load demo network</Button>
      <Button size="sm" variant="danger" onClick={props.onClear} disabled={!props.hasDevices}><Eraser className="h-4 w-4" aria-hidden /> Clear workspace</Button>
      <div className="ml-auto flex items-center gap-2">
        <Badge tone={props.kind === 'demo' || props.kind === 'mixed' ? 'accent' : 'neutral'}>{WORKSPACE_KIND_LABELS[props.kind]}</Badge>
        <span className="text-xs text-ink-subtle" role="status">
          {!props.storageAvailable ? 'Not saved: storage unavailable' : props.savedAt ? `Saved ${formatTime(props.savedAt)}` : 'Autosave on'}
        </span>
      </div>
    </div>
  )
}
