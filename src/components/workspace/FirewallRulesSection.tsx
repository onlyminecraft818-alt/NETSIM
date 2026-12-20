import { useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, CheckCircle2, Plus, Save, ShieldCheck, Trash2, XCircle } from 'lucide-react'
import { validateFirewallConfig } from '../../features/firewall/firewall'
import { createId } from '../../lib/id'
import type { Device, FirewallConfig, FirewallRule } from '../../engine/types'
import type { TopologyStore } from '../../features/topology/topologyStore'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Select, type SelectOption } from '../ui/Select'

export interface FirewallRulesSectionProps {
  device: Device
  store: TopologyStore
  /** Select fields are labelled with this prefix so two editors never clash. */
  idPrefix?: string
}

const ACTION_OPTIONS: readonly SelectOption<FirewallRule['action']>[] = [
  { value: 'allow', label: 'Allow' },
  { value: 'block', label: 'Block' },
]

const PROTOCOL_OPTIONS: readonly SelectOption<FirewallRule['protocol']>[] = [
  { value: 'any', label: 'Any protocol' },
  { value: 'icmp', label: 'ICMP' },
  { value: 'tcp', label: 'TCP' },
  { value: 'udp', label: 'UDP' },
]

const ACTION_TONES = { allow: 'success', block: 'danger' } as const

/**
 * Editor for the ordered rule list of one firewall. Edits happen on a local
 * draft and are saved as one undoable step, matching the other configuration
 * forms of the workspace.
 */
export function FirewallRulesSection({ device, store, idPrefix = 'fw' }: FirewallRulesSectionProps) {
  const saved = device.config.firewall ?? { rules: [], defaultAction: 'allow' as const }
  const [rules, setRules] = useState<FirewallRule[]>(() => saved.rules.map((rule) => ({ ...rule })))
  const [defaultAction, setDefaultAction] = useState<FirewallRule['action']>(saved.defaultAction)
  const [feedback, setFeedback] = useState<'saved' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const draft: FirewallConfig = { rules, defaultAction }
  const isDirty = JSON.stringify(draft) !== JSON.stringify(saved)
  const draftIssues = validateFirewallConfig(draft)

  const updateRule = (id: string, patch: Partial<FirewallRule>): void => {
    setRules((current) => current.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)))
    setFeedback(null)
    setError(null)
  }

  const moveRule = (id: string, direction: -1 | 1): void => {
    setRules((current) => {
      const index = current.findIndex((rule) => rule.id === id)
      const target = index + direction
      if (index === -1 || target < 0 || target >= current.length) return current
      const next = [...current]
      const [moved] = next.splice(index, 1)
      next.splice(target, 0, moved as FirewallRule)
      return next
    })
    setFeedback(null)
    setError(null)
  }

  const removeRule = (id: string): void => {
    setRules((current) => current.filter((rule) => rule.id !== id))
    setFeedback(null)
    setError(null)
  }

  const addRule = (): void => {
    setRules((current) => [
      ...current,
      {
        id: createId('fw'),
        action: 'allow',
        protocol: 'any',
        sourceNetwork: 'any',
        destinationNetwork: 'any',
        enabled: true,
        description: '',
      },
    ])
    setFeedback(null)
    setError(null)
  }

  const handleSave = (event: FormEvent) => {
    event.preventDefault()
    if (draftIssues.length > 0) {
      setError(draftIssues[0] ?? 'The rule list contains invalid networks.')
      return
    }
    const result = store.updateFirewallConfig(device.id, draft)
    if (!result.ok) {
      setError(result.message)
      return
    }
    setError(null)
    setFeedback('saved')
  }

  const revert = (): void => {
    setRules(saved.rules.map((rule) => ({ ...rule })))
    setDefaultAction(saved.defaultAction)
    setError(null)
    setFeedback(null)
  }

  const rowInput = (id: string, field: 'sourceNetwork' | 'destinationNetwork') =>
    `${idPrefix}-rule-${id}-${field}`

  return (
    <form onSubmit={handleSave} aria-label={`Firewall rules of ${device.name}`} className="flex flex-col gap-3 rounded-lg border border-line bg-surface-alt p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <ShieldCheck className="h-3.5 w-3.5 text-accent" aria-hidden /> Firewall rules
        </span>
        <Badge tone="accent" className="font-mono text-[11px]">
          {rules.length} rule{rules.length === 1 ? '' : 's'}
        </Badge>
      </div>
      <p className="text-[11px] leading-4 text-ink-muted">
        Evaluated top down when a packet reaches the firewall; the first enabled rule that matches the source, the destination and the
        protocol decides. Ports are not simulated in NETSIM, so rules have no port criteria.
      </p>

      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-ink-muted">Default policy when nothing matches:</span>
        <Select
          label="Default policy"
          hideLabel
          value={defaultAction}
          onChange={(value) => {
            setDefaultAction(value)
            setFeedback(null)
            setError(null)
          }}
          options={ACTION_OPTIONS}
          className="w-36"
        />
      </div>

      {rules.length === 0 && (
        <p className="rounded-md border border-line bg-surface px-3 py-2 text-[11px] leading-4 text-ink-muted">
          No rules yet — every packet passes under the default policy. Add a rule to filter traffic.
        </p>
      )}

      <ol className="flex flex-col gap-2" aria-label="Ordered rule list">
        {rules.map((rule, index) => (
          <li key={rule.id} className="rounded-md border border-line bg-surface p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-5 text-center text-[11px] font-semibold tabular-nums text-ink-subtle" aria-label={`Rule ${index + 1}`}>
                {index + 1}
              </span>
              <Badge tone={ACTION_TONES[rule.action]}>{rule.action}</Badge>
              <Badge>{rule.protocol.toUpperCase()}</Badge>
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink">
                {rule.sourceNetwork} → {rule.destinationNetwork}
              </span>
              <div className="flex items-center gap-1">
                <Button type="button" size="sm" variant="ghost" aria-label={`Move rule ${index + 1} up`} disabled={index === 0} onClick={() => moveRule(rule.id, -1)}>
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden />
                </Button>
                <Button type="button" size="sm" variant="ghost" aria-label={`Move rule ${index + 1} down`} disabled={index === rules.length - 1} onClick={() => moveRule(rule.id, 1)}>
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                </Button>
                <Button type="button" size="sm" variant="ghost" aria-label={`Delete rule ${index + 1}`} onClick={() => removeRule(rule.id)}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </div>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
              <Select
                label={`Rule ${index + 1} protocol`}
                hideLabel
                value={rule.protocol}
                onChange={(value) => updateRule(rule.id, { protocol: value })}
                options={PROTOCOL_OPTIONS}
              />
              <input
                id={rowInput(rule.id, 'sourceNetwork')}
                aria-label={`Rule ${index + 1} source network`}
                value={rule.sourceNetwork}
                placeholder="any or 192.168.10.0/24"
                spellCheck={false}
                onChange={(event) => updateRule(rule.id, { sourceNetwork: event.target.value })}
                className="focus-ring h-8 w-full min-w-0 rounded-md border border-line-strong bg-surface px-2 font-mono text-xs text-ink placeholder:text-ink-subtle/70"
              />
              <input
                id={rowInput(rule.id, 'destinationNetwork')}
                aria-label={`Rule ${index + 1} destination network`}
                value={rule.destinationNetwork}
                placeholder="any or 192.168.20.0/24"
                spellCheck={false}
                onChange={(event) => updateRule(rule.id, { destinationNetwork: event.target.value })}
                className="focus-ring h-8 w-full min-w-0 rounded-md border border-line-strong bg-surface px-2 font-mono text-xs text-ink placeholder:text-ink-subtle/70"
              />
              <input
                aria-label={`Rule ${index + 1} description`}
                value={rule.description ?? ''}
                placeholder="Description"
                onChange={(event) => updateRule(rule.id, { description: event.target.value })}
                className="focus-ring h-8 w-full min-w-0 rounded-md border border-line-strong bg-surface px-2 text-xs text-ink placeholder:text-ink-subtle/70"
              />
              <Button
                type="button"
                size="sm"
                variant={rule.enabled ? 'secondary' : 'ghost'}
                aria-label={`${rule.enabled ? 'Disable' : 'Enable'} rule ${index + 1}`}
                onClick={() => updateRule(rule.id, { enabled: !rule.enabled })}
              >
                {rule.enabled ? <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden /> : <XCircle className="h-3.5 w-3.5 text-ink-subtle" aria-hidden />}
                {rule.enabled ? 'Enabled' : 'Disabled'}
              </Button>
            </div>
          </li>
        ))}
      </ol>

      <Button type="button" size="sm" variant="secondary" className="self-start" onClick={addRule}>
        <Plus className="h-3.5 w-3.5" aria-hidden /> Add rule
      </Button>

      {error && (
        <p role="alert" className="text-[11px] leading-4 text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={!isDirty && draftIssues.length === 0 && error === null}>
          <Save className="h-3.5 w-3.5" aria-hidden /> Save rules
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={!isDirty} onClick={revert}>
          Revert
        </Button>
        {feedback === 'saved' && (
          <span role="status" className="inline-flex items-center gap-1 text-[11px] text-success">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Saved
          </span>
        )}
      </div>
    </form>
  )
}
