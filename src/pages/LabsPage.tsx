import { ArrowRight, FlaskConical } from 'lucide-react'
import { buildHash } from '../app/router'
import { PlannedFeaturePage } from '../components/pages/PlannedFeaturePage'
import { buttonClasses } from '../components/ui/buttonStyles'
import { Card } from '../components/ui/Card'
import { LABS, LAB_PARTS } from '../features/labs/labCatalog'

export function LabsPage() {
  return (
    <PlannedFeaturePage
      title="CCNA Labs"
      phase={8}
      icon={FlaskConical}
      summary="Guided labs with an objective, step-by-step tasks and automatic validation, covering the CCNA topics that NETSIM simulates."
      features={LAB_PARTS.map((part) => `Every lab includes: ${part.toLowerCase()}.`)}
      relatedLinks={[
        { routeId: 'workspace', label: 'Network Workspace', description: 'Preview of the topology used by the first labs.' },
        { routeId: 'devices', label: 'Device Catalog', description: 'The devices you will configure in the labs.' },
        { routeId: 'settings', label: 'Settings', description: 'Theme, workspace preview and logs.' },
      ]}
    >
      <Card
        title="Planned labs"
        description={`${LABS.length} guided labs. Each one builds on the previous topics.`}
        bodyClassName="p-0"
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs leading-5 tracking-wide text-ink-subtle uppercase">
                <th scope="col" className="px-5 py-3 font-medium">
                  Lab
                </th>
                <th scope="col" className="px-5 py-3 font-medium">
                  Concepts practiced
                </th>
                <th scope="col" className="px-5 py-3 font-medium">
                  Available
                </th>
              </tr>
            </thead>
            <tbody>
              {LABS.map((lab, index) => (
                <tr key={lab.id} className="border-b border-line last:border-b-0">
                  <th scope="row" className="px-5 py-3 text-left font-medium text-ink">
                    <span className="tabular-nums text-ink-subtle">{index + 1}.</span> {lab.title}
                  </th>
                  <td className="px-5 py-3 text-ink-muted">{lab.concepts.join(', ')}</td>
                  <td className="px-5 py-3 text-ink-muted">Phase 8</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
          <p className="text-xs leading-5 text-ink-subtle">
            Labs cannot be started yet. They become available with their validation in Phase 8.
          </p>
          <a href={buildHash('workspace')} className={buttonClasses('secondary', 'sm')}>
            Open the workspace preview
            <ArrowRight className="h-4 w-4" aria-hidden />
          </a>
        </div>
      </Card>
    </PlannedFeaturePage>
  )
}
