import { useMemo, useState } from 'react'
import { Globe, ScrollText, ShieldCheck, ShieldOff } from 'lucide-react'
import { useServices } from '../app/ServicesContext'
import { LogList } from '../components/logs/LogList'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { EmptyState } from '../components/ui/EmptyState'
import { Notice } from '../components/ui/Notice'
import { PageHeader } from '../components/ui/PageHeader'
import { Select, type SelectOption } from '../components/ui/Select'
import { FirewallRulesSection } from '../components/workspace/FirewallRulesSection'
import { summarizeFirewall } from '../features/firewall/firewall'
import { filterEntries } from '../features/logs/logStore'
import { FIREWALL_SCENARIO_NAME } from '../features/packets/scenarioTopology'
import { useStoreState } from '../lib/useStore'

const MAX_DECISIONS = 15

/**
 * The Firewall page (Phase 5): the ordered rule editor for the firewalls of
 * the live workspace, plus the security decisions they have recorded. The
 * verdicts themselves happen in the Packet Simulator, which hands every
 * packet to the rule engine before it may be routed.
 */
export function FirewallPage() {
  const { topology: store, logs } = useServices()
  const workspace = useStoreState(store)
  const logState = useStoreState(logs)
  const [selectedId, setSelectedId] = useState<string>('')
  const [confirmScenario, setConfirmScenario] = useState(false)

  const firewalls = workspace.topology.devices.filter((device) => device.type === 'firewall')
  const selected = firewalls.find((device) => device.id === selectedId) ?? firewalls[0]
  const firewallOptions: SelectOption<string>[] = firewalls.map((device) => ({ value: device.id, label: device.name }))
  const decisions = useMemo(
    () => filterEntries(logState.entries, { source: 'firewall' }).slice(-MAX_DECISIONS).reverse(),
    [logState.entries],
  )

  const loadScenario = () => {
    if (workspace.topology.devices.length > 0) setConfirmScenario(true)
    else store.loadFirewallScenario()
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Firewall"
        badge={<Badge tone="accent">Phase 5</Badge>}
        description="Firewalls hold an ordered rule list. When a simulated packet reaches a firewall, the first enabled rule that matches the source, the destination and the protocol decides — and every verdict is recorded."
        actions={
          <Button variant="secondary" onClick={loadScenario}>
            <Globe className="h-4 w-4" aria-hidden />
            Load demo scenario
          </Button>
        }
      />

      <Notice tone="info" title="How a verdict is reached" className="lg:max-w-4xl">
        Rules are evaluated top down; the first <strong>enabled</strong> rule whose networks and protocol match decides, and the
        firewall's default policy applies when nothing matches. Rules match IPv4 networks and protocols — NETSIM does not simulate
        transport ports, so there are no port criteria. Watch verdicts in the Packet Simulator: an ICMP ping through the demo
        firewall is allowed, a TCP packet into the server zone is blocked.
      </Notice>

      {firewalls.length === 0 ? (
        <Card>
          <EmptyState
            icon={ShieldOff}
            title="This network has no firewall yet"
            description="Add a firewall in the Network Workspace, cable it between two zones, and configure its interface addresses — or load the demo scenario: two zones separated by Firewall-1 with a working rule list."
            action={
              <Button variant="primary" onClick={loadScenario}>
                <Globe className="h-4 w-4" aria-hidden />
                Load demo scenario
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          <Card
            title={selected ? `Rules of ${selected.name}` : 'Firewall rules'}
            description="Edits apply to a local draft; Save writes the whole list as one undoable step."
            actions={
              firewalls.length > 1 ? (
                <Select label="Firewall" value={selected?.id ?? ''} onChange={setSelectedId} options={firewallOptions} className="w-44" />
              ) : selected ? (
                <Badge tone="accent" className="font-mono text-[11px]">
                  {(() => {
                    const summary = summarizeFirewall(selected.config.firewall)
                    return `${summary.enabledRules}/${summary.rules} enabled · default ${summary.defaultAction}`
                  })()}
                </Badge>
              ) : undefined
            }
          >
            {selected ? (
              <FirewallRulesSection device={selected} store={store} idPrefix={`page-fw-${selected.id}`} />
            ) : (
              <EmptyState icon={ShieldCheck} title="Pick a firewall" description="Choose one of the firewalls in this network to edit its rules." />
            )}
          </Card>

          <Card
            title="Recent firewall decisions"
            description={`The last ${MAX_DECISIONS} verdicts recorded in the activity log, newest first. Run the Packet Simulator to produce new ones.`}
            bodyClassName="p-4"
          >
            <LogList
              entries={decisions}
              emptyTitle="No firewall decisions yet"
              emptyDescription="Generate a packet in the Packet Simulator and send it through a firewall; allowed and blocked verdicts appear here and in the Network Monitoring log."
            />
            {decisions.length > 0 && (
              <p className="mt-3 flex items-center gap-1.5 border-t border-line pt-3 text-xs leading-5 text-ink-subtle">
                <ScrollText className="h-3.5 w-3.5" aria-hidden />
                The complete history lives in Network Monitoring under the source `firewall`.
              </p>
            )}
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={confirmScenario}
        title={`Replace the workspace with the ${FIREWALL_SCENARIO_NAME.toLowerCase()}?`}
        confirmLabel="Load demo scenario"
        tone="default"
        onCancel={() => setConfirmScenario(false)}
        onConfirm={() => {
          store.loadFirewallScenario()
          setConfirmScenario(false)
        }}
      >
        Your current devices and connections are replaced by two zones separated by a configured firewall. You can bring your
        network back with Undo.
      </ConfirmDialog>
    </div>
  )
}
