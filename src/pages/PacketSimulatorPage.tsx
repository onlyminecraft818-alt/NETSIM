import { useEffect, useMemo, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { FlaskConical, Globe } from 'lucide-react'
import { useServices } from '../app/ServicesContext'
import { OsiInspector } from '../components/simulator/OsiInspector'
import { PacketInspector } from '../components/simulator/PacketInspector'
import { SimulationCanvas } from '../components/simulator/SimulationCanvas'
import { SimulationTables } from '../components/simulator/SimulationTables'
import { SimulationTimeline } from '../components/simulator/SimulationTimeline'
import { SimulatorControls } from '../components/simulator/SimulatorControls'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { EmptyState } from '../components/ui/EmptyState'
import { Notice } from '../components/ui/Notice'
import { PageHeader } from '../components/ui/PageHeader'
import type { SimulationRunStatus, SimulationSpeed } from '../features/packets/packetTypes'
import type { PacketRequest } from '../features/packets/packetTypes'
import { eligibleDestinations, eligibleSources } from '../features/packets/packetEngine'
import { SCENARIO_NAME } from '../features/packets/scenarioTopology'
import { useCanvasOptions } from '../features/topology/useCanvasOptions'
import { useStoreState } from '../lib/useStore'

const STATUS_LABELS: Record<SimulationRunStatus, string> = {
  idle: 'Idle',
  ready: 'Ready',
  running: 'Running',
  paused: 'Paused',
  finished: 'Finished',
}

export function PacketSimulatorPage() {
  return (
    <ReactFlowProvider>
      <PacketSimulatorView />
    </ReactFlowProvider>
  )
}

function PacketSimulatorView() {
  const { topology: topologyStore, simulator } = useServices()
  const workspace = useStoreState(topologyStore)
  const sim = useStoreState(simulator)
  const canvasOptions = useCanvasOptions()
  const [rejection, setRejection] = useState<string | null>(null)
  const [confirmScenario, setConfirmScenario] = useState(false)

  const topology = workspace.topology
  const devices = useMemo(() => new Map(topology.devices.map((device) => [device.id, device])), [topology])
  const usable = eligibleSources(topology).length > 0 && eligibleDestinations(topology).length > 0
  const selectedEvent = sim.events.find((event) => event.id === sim.selectedEventId) ?? null

  // Playback: one timer tick performs exactly one engine operation. The store
  // owns no timers, so tests drive the engine without waiting on the clock.
  useEffect(() => {
    if (sim.status !== 'running') return
    const timer = setTimeout(() => simulator.stepForward(topology), simulator.intervalMs)
    return () => clearTimeout(timer)
  }, [sim, simulator, topology])

  const handleGenerate = (request: PacketRequest) => {
    const result = simulator.generate(topology, request)
    setRejection(result.ok ? null : result.message)
  }
  const loadScenario = () => {
    if (topology.devices.length > 0) setConfirmScenario(true)
    else topologyStore.loadPacketScenario()
  }

  const statusBadge = <RunStatusBadge status={sim.status} delivered={sim.outcome?.kind === 'delivered'} dropped={sim.outcome?.kind === 'dropped'} />

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Packet Simulator"
        badge={<Badge tone="accent">Phase 4</Badge>}
        description="Send a packet between two devices of the live workspace and follow it hop by hop: ARP, switching, routing, TTL and delivery — every step comes from the simulated network state."
        actions={
          <Button variant="secondary" onClick={loadScenario}>
            <Globe className="h-4 w-4" aria-hidden />
            Load demo scenario
          </Button>
        }
      />

      {rejection && (
        <Notice tone="warning" title="Packet not created">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{rejection}</span>
            <button type="button" className="focus-ring rounded text-xs text-ink-muted underline" onClick={() => setRejection(null)}>
              Dismiss
            </button>
          </div>
        </Notice>
      )}

      {!usable ? (
        <Card>
          <EmptyState
            icon={FlaskConical}
            title="This network cannot send packets yet"
            description="A packet needs a source with an IPv4 address, subnet mask and (for other subnets) a default gateway, and a destination with an address. Configure devices in the Network Workspace, or load the demo scenario: two subnets with everything configured."
            action={
              <Button variant="primary" onClick={loadScenario}>
                <Globe className="h-4 w-4" aria-hidden />
                Load demo scenario
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)_340px] xl:grid-cols-[320px_minmax(0,1fr)_360px]">
            <Card title="Controls" className="lg:order-1" bodyClassName="p-5">
              <SimulatorControls
                topology={topology}
                status={sim.status}
                speed={sim.speed}
                hasRequest={sim.request !== null}
                onGenerate={handleGenerate}
                onStart={() => simulator.start(topology)}
                onPause={() => simulator.pause()}
                onResume={() => simulator.resume()}
                onStep={() => simulator.stepForward(topology)}
                onRestart={() => simulator.restart(topology)}
                onClear={() => simulator.clear()}
                onSpeed={(speed: SimulationSpeed) => simulator.setSpeed(speed)}
              />
            </Card>

            <div className="flex min-w-0 flex-col gap-4 lg:order-2">
              <Card
                title="Packet journey"
                description="Markers show the source, destination, visited devices and where the packet is right now."
                actions={statusBadge}
                bodyClassName="p-3"
              >
                <SimulationCanvas topology={topology} state={sim} options={{ showGrid: canvasOptions.showGrid, animate: canvasOptions.animate }} label="Packet simulation canvas" className="h-[380px] lg:h-[500px]" />
              </Card>

              {sim.outcome?.kind === 'delivered' && (
                <Notice tone="success" title="The packet was delivered.">
                  {sim.outcome.hops} frame hop{sim.outcome.hops === 1 ? '' : 's'} on the wire, TTL {sim.packet?.ttl} of {sim.packet?.initialTtl} remaining. Walk the timeline below to see every decision on the way.
                </Notice>
              )}
              {sim.outcome?.kind === 'dropped' && (
                <Notice tone="danger" title={`The packet was dropped (${sim.outcome.reason.replace(/-/g, ' ')}).`}>
                  {sim.outcome.message}
                </Notice>
              )}

              <Card title="Simulation timeline" description="Every operation the engine performed, oldest first." bodyClassName="p-0">
                <SimulationTimeline state={sim} devices={devices} onSelect={(eventId) => simulator.selectEvent(eventId)} />
              </Card>
            </div>

            <div className="flex flex-col gap-4 lg:order-3">
              <Card title="Packet inspector" bodyClassName="p-4">
                <PacketInspector state={sim} devices={devices} />
              </Card>
              <Card title="OSI layers" description="What each layer does for this packet, following the selected event." className="lg:max-h-[640px] lg:overflow-y-auto" bodyClassName="p-4">
                <OsiInspector packet={sim.packet} event={selectedEvent} />
              </Card>
            </div>
          </div>

          <Card title="Simulated tables" description="ARP caches and MAC address tables exactly as the engine holds them." bodyClassName="p-5">
            <SimulationTables tables={sim.tables} devices={devices} />
          </Card>
        </>
      )}

      <ConfirmDialog
        open={confirmScenario}
        title={`Replace the workspace with the ${SCENARIO_NAME.toLowerCase()}?`}
        confirmLabel="Load demo scenario"
        tone="default"
        onCancel={() => setConfirmScenario(false)}
        onConfirm={() => {
          topologyStore.loadPacketScenario()
          setConfirmScenario(false)
          setRejection(null)
        }}
      >
        Your current devices and connections are replaced by two configured subnets. You can bring your network back with Undo.
      </ConfirmDialog>
    </div>
  )
}

function RunStatusBadge({ status, delivered, dropped }: { status: SimulationRunStatus; delivered: boolean; dropped: boolean }) {
  const tone = delivered ? 'success' : dropped ? 'danger' : status === 'running' ? 'accent' : status === 'paused' ? 'warning' : 'neutral'
  const label = status === 'finished' ? (delivered ? 'Delivered' : dropped ? 'Dropped' : 'Finished') : STATUS_LABELS[status]
  return (
    <Badge tone={tone} aria-label={`Simulation status: ${label}`}>
      {label}
    </Badge>
  )
}
