import { useMemo, useState } from 'react'
import { Pause, Play, RotateCcw, Send, SkipForward, Trash2 } from 'lucide-react'
import type { Topology } from '../../engine/types'
import { addressCandidates, eligibleDestinations, eligibleSources } from '../../features/packets/packetEngine'
import { SPEED_MS, type PacketProtocol, type PacketRequest, type SimulationRunStatus, type SimulationSpeed } from '../../features/packets/packetTypes'
import { Button } from '../ui/Button'
import { SegmentedControl } from '../ui/SegmentedControl'
import { Select, type SelectOption } from '../ui/Select'

export interface SimulatorControlsProps {
  topology: Topology
  status: SimulationRunStatus
  /** Playback speed from the store; the control is fully controlled. */
  speed: SimulationSpeed
  hasRequest: boolean
  onGenerate: (request: PacketRequest) => void
  onStart: () => void
  onPause: () => void
  onResume: () => void
  onStep: () => void
  onRestart: () => void
  onClear: () => void
  onSpeed: (speed: SimulationSpeed) => void
}

const PROTOCOL_OPTIONS: readonly SelectOption<PacketProtocol>[] = [
  { value: 'icmp', label: 'ICMP (ping)' },
  { value: 'tcp', label: 'TCP' },
  { value: 'udp', label: 'UDP' },
]

const SPEED_OPTIONS: readonly { value: SimulationSpeed; label: string }[] = [
  { value: 'slow', label: 'Slow' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
]

function deviceOptions(topology: Topology, devices: ReturnType<typeof eligibleSources>): SelectOption<string>[] {
  return devices.map((device) => {
    const address = addressCandidates(topology, device.id)[0]?.ip ?? 'no address yet'
    return { value: device.id, label: `${device.name} · ${address}` }
  })
}

function secondsLabel(ms: number): string {
  return `${Math.round(ms / 100) / 10}s`
}

/** Source, destination and protocol pickers plus the full playback control row. */
export function SimulatorControls({
  topology,
  status,
  speed,
  hasRequest,
  onGenerate,
  onStart,
  onPause,
  onResume,
  onStep,
  onRestart,
  onClear,
  onSpeed,
}: SimulatorControlsProps) {
  const sources = useMemo(() => eligibleSources(topology), [topology])
  const destinations = useMemo(() => eligibleDestinations(topology), [topology])
  const sourceOptions = useMemo(() => deviceOptions(topology, sources), [topology, sources])
  const destinationOptions = useMemo(() => deviceOptions(topology, destinations), [topology, destinations])

  const [sourceId, setSourceId] = useState(() => sources[0]?.id ?? '')
  const [destinationId, setDestinationId] = useState(() => destinations[0]?.id ?? '')
  const [protocol, setProtocol] = useState<PacketProtocol>('icmp')

  const sameSelection = sourceId !== '' && sourceId === destinationId
  const canGenerate = sourceId !== '' && destinationId !== '' && !sameSelection

  const generate = () => {
    if (!canGenerate) return
    onGenerate({ sourceDeviceId: sourceId, destinationDeviceId: destinationId, protocol })
  }

  const playResume = status === 'paused'

  return (
    <div className="flex flex-col gap-5">
      <Select label="Source device" value={sourceId} onChange={setSourceId} options={sourceOptions} disabled={sourceOptions.length === 0} />
      <Select label="Destination device" value={destinationId} onChange={setDestinationId} options={destinationOptions} disabled={destinationOptions.length === 0} />
      <Select label="Protocol" value={protocol} onChange={setProtocol} options={PROTOCOL_OPTIONS} />

      {sameSelection && <p className="text-[13px] leading-5 text-warning">A device cannot send a packet to itself. Choose two different devices.</p>}

      <Button variant="primary" onClick={generate} disabled={!canGenerate}>
        <Send className="h-4 w-4" aria-hidden />
        Generate packet
      </Button>

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        {status === 'running' ? (
          <Button variant="primary" size="sm" onClick={onPause}>
            <Pause className="h-4 w-4" aria-hidden />
            Pause
          </Button>
        ) : (
          <Button variant="primary" size="sm" onClick={playResume ? onResume : onStart} disabled={status !== 'ready' && status !== 'paused'}>
            <Play className="h-4 w-4" aria-hidden />
            {playResume ? 'Resume' : 'Start'}
          </Button>
        )}
        <Button size="sm" onClick={onStep} disabled={status !== 'ready' && status !== 'paused'}>
          <SkipForward className="h-4 w-4" aria-hidden />
          Step
        </Button>
        <Button size="sm" onClick={onRestart} disabled={!hasRequest}>
          <RotateCcw className="h-4 w-4" aria-hidden />
          Restart
        </Button>
        <Button size="sm" variant="danger" onClick={onClear} disabled={status === 'idle'}>
          <Trash2 className="h-4 w-4" aria-hidden />
          Clear
        </Button>
      </div>

      <div>
        <p className="text-[13px] leading-5 font-medium text-ink">Playback speed</p>
        <SegmentedControl
          label="Playback speed"
          className="mt-2"
          value={speed}
          onChange={(value) => onSpeed(value)}
          options={SPEED_OPTIONS.map((option) => ({ value: option.value, label: `${option.label} (${secondsLabel(SPEED_MS[option.value])})` }))}
        />
        <p className="mt-2 text-xs leading-5 text-ink-subtle">One playback tick performs exactly one engine operation — the same operation the Step button performs.</p>
      </div>
    </div>
  )
}
