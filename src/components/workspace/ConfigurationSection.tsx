import { useState, type FormEvent } from 'react'
import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, Eraser, Power, Save } from 'lucide-react'
import { getDeviceConfigCapabilities } from '../../engine/config/capabilities'
import {
  MAX_INTERFACE_DESCRIPTION_LENGTH,
  subnetMaskToPrefix,
  validateDeviceConfig,
  validateInterfaceConfig,
  validateManagementConfig,
  type ConfigFieldErrors,
} from '../../engine/config/validation'
import { connectionsForDevice, describeEndpoint, usesInterface } from '../../engine/topology/selectors'
import { FirewallRulesSection } from './FirewallRulesSection'
import type { Device, DeviceInterface, InterfaceConfig, InterfaceStatus, ManagementConfig, Topology } from '../../engine/types'
import type { TopologyStore } from '../../features/topology/topologyStore'
import { Badge, type BadgeTone } from '../ui/Badge'
import { Button } from '../ui/Button'

const INTERFACE_TONES: Record<InterfaceStatus, BadgeTone> = {
  up: 'success',
  down: 'neutral',
  disabled: 'warning',
}

interface TextFieldProps {
  id: string
  label: string
  value: string
  placeholder?: string
  mono?: boolean
  maxLength?: number
  error?: string
  onChange: (value: string) => void
}

function ConfigField({ id, label, value, placeholder, mono, maxLength, error, onChange }: TextFieldProps) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-ink-muted">
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error !== undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`focus-ring h-8 w-full min-w-0 rounded-md border bg-surface px-2.5 text-xs text-ink placeholder:text-ink-subtle/70 ${
          error ? 'border-danger' : 'border-line-strong'
        } ${mono ? 'font-mono' : ''}`}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-[11px] leading-4 text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

function formatIpSummary(config?: { ipv4Address?: string; subnetMask?: string }): string | null {
  const ip = config?.ipv4Address?.trim()
  if (!ip) return null
  const mask = config?.subnetMask?.trim()
  const prefix = mask ? subnetMaskToPrefix(mask) : null
  return prefix !== null ? `${ip}/${prefix}` : ip
}

/* ---------- Management IPv4 Form ---------- */

function ManagementConfigForm({
  device,
  topology,
  store,
}: {
  device: Device
  topology: Topology
  store: TopologyStore
}) {
  const saved = device.config.management ?? {}
  const [ipv4Address, setIpv4Address] = useState(saved.ipv4Address ?? '')
  const [subnetMask, setSubnetMask] = useState(saved.subnetMask ?? '')
  const [defaultGateway, setDefaultGateway] = useState(saved.defaultGateway ?? '')
  const [errors, setErrors] = useState<ConfigFieldErrors>({})
  const [feedback, setFeedback] = useState<'saved' | 'cleared' | null>(null)

  const draft: ManagementConfig = { ipv4Address, subnetMask, defaultGateway }
  const isDirty =
    ipv4Address.trim() !== (saved.ipv4Address ?? '') ||
    subnetMask.trim() !== (saved.subnetMask ?? '') ||
    defaultGateway.trim() !== (saved.defaultGateway ?? '')
  const hasSaved = Boolean(saved.ipv4Address || saved.subnetMask || saved.defaultGateway)

  const handleField = (setter: (v: string) => void) => (value: string) => {
    setter(value)
    setFeedback(null)
    if (Object.keys(errors).length > 0) setErrors({})
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const validationErrors = validateManagementConfig(draft, { topology, deviceId: device.id })
    if (Object.values(validationErrors).some(Boolean)) {
      setErrors(validationErrors)
      setFeedback(null)
      return
    }
    const result = store.updateManagementConfig(device.id, draft)
    if (!result.ok) {
      setErrors(result.errors)
      setFeedback(null)
      return
    }
    setErrors({})
    setFeedback('saved')
  }

  const handleClear = () => {
    store.clearManagementConfig(device.id)
    setIpv4Address('')
    setSubnetMask('')
    setDefaultGateway('')
    setErrors({})
    setFeedback('cleared')
  }

  const idPrefix = `mgmt-${device.id}`
  const summary = formatIpSummary(saved)

  return (
    <form onSubmit={handleSubmit} aria-label="Management configuration" className="flex flex-col gap-2.5 rounded-lg border border-line bg-surface-alt p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">Management IPv4</span>
        {summary ? (
          <Badge tone="accent" className="font-mono text-[11px]">{summary}</Badge>
        ) : (
          <Badge tone="neutral">Not configured</Badge>
        )}
      </div>

      <ConfigField
        id={`${idPrefix}-ip`}
        label="IPv4 address"
        value={ipv4Address}
        placeholder="e.g. 192.168.1.2"
        mono
        error={errors.ipv4Address}
        onChange={handleField(setIpv4Address)}
      />
      <ConfigField
        id={`${idPrefix}-mask`}
        label="Subnet mask"
        value={subnetMask}
        placeholder="e.g. 255.255.255.0"
        mono
        error={errors.subnetMask}
        onChange={handleField(setSubnetMask)}
      />
      <ConfigField
        id={`${idPrefix}-gw`}
        label="Default gateway"
        value={defaultGateway}
        placeholder="e.g. 192.168.1.1"
        mono
        error={errors.defaultGateway}
        onChange={handleField(setDefaultGateway)}
      />

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <Button type="submit" size="sm" variant="primary" disabled={!isDirty && Object.keys(errors).length === 0}>
          <Save className="h-3.5 w-3.5" aria-hidden /> Save
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={!hasSaved && !isDirty} onClick={handleClear}>
          <Eraser className="h-3.5 w-3.5" aria-hidden /> Clear
        </Button>
        {feedback === 'saved' && (
          <span role="status" className="inline-flex items-center gap-1 text-[11px] text-success">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Saved
          </span>
        )}
        {feedback === 'cleared' && (
          <span role="status" className="text-[11px] text-ink-muted">Cleared</span>
        )}
      </div>
    </form>
  )
}

/* ---------- Per-interface Configuration Form ---------- */

function InterfaceConfigForm({
  device,
  networkInterface,
  topology,
  store,
  supportsIpv4,
  supportsGateway,
}: {
  device: Device
  networkInterface: DeviceInterface
  topology: Topology
  store: TopologyStore
  supportsIpv4: boolean
  supportsGateway: boolean
}) {
  const saved = device.config.interfaces[networkInterface.id] ?? {}
  const [ipv4Address, setIpv4Address] = useState(saved.ipv4Address ?? '')
  const [subnetMask, setSubnetMask] = useState(saved.subnetMask ?? '')
  const [defaultGateway, setDefaultGateway] = useState(saved.defaultGateway ?? '')
  const [description, setDescription] = useState(saved.description ?? '')
  const [errors, setErrors] = useState<ConfigFieldErrors>({})
  const [feedback, setFeedback] = useState<'saved' | 'cleared' | null>(null)

  const draft: InterfaceConfig = {
    ...(supportsIpv4 ? { ipv4Address, subnetMask } : {}),
    ...(supportsGateway ? { defaultGateway } : {}),
    description,
  }

  const isDirty =
    (supportsIpv4 && ipv4Address.trim() !== (saved.ipv4Address ?? '')) ||
    (supportsIpv4 && subnetMask.trim() !== (saved.subnetMask ?? '')) ||
    (supportsGateway && defaultGateway.trim() !== (saved.defaultGateway ?? '')) ||
    description.trim() !== (saved.description ?? '')

  const hasSaved = Boolean(
    saved.ipv4Address || saved.subnetMask || saved.defaultGateway || saved.description,
  )

  const handleField = (setter: (v: string) => void) => (value: string) => {
    setter(value)
    setFeedback(null)
    if (Object.keys(errors).length > 0) setErrors({})
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const validationErrors = validateInterfaceConfig(draft, {
      topology,
      deviceId: device.id,
      interfaceId: networkInterface.id,
      supportsGateway,
    })
    if (Object.values(validationErrors).some(Boolean)) {
      setErrors(validationErrors)
      setFeedback(null)
      return
    }
    const result = store.updateInterfaceConfig(device.id, networkInterface.id, draft)
    if (!result.ok) {
      setErrors(result.errors)
      setFeedback(null)
      return
    }
    setErrors({})
    setFeedback('saved')
  }

  const handleClear = () => {
    store.clearInterfaceConfig(device.id, networkInterface.id)
    setIpv4Address('')
    setSubnetMask('')
    setDefaultGateway('')
    setDescription('')
    setErrors({})
    setFeedback('cleared')
  }

  const idPrefix = `iface-${device.id}-${networkInterface.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={`${networkInterface.name} configuration`}
      className="mt-2.5 flex flex-col gap-2.5 border-t border-line pt-2.5"
    >
      {supportsIpv4 && (
        <>
          <ConfigField
            id={`${idPrefix}-ip`}
            label="IPv4 address"
            value={ipv4Address}
            placeholder="e.g. 192.168.1.10"
            mono
            error={errors.ipv4Address}
            onChange={handleField(setIpv4Address)}
          />
          <ConfigField
            id={`${idPrefix}-mask`}
            label="Subnet mask"
            value={subnetMask}
            placeholder="e.g. 255.255.255.0"
            mono
            error={errors.subnetMask}
            onChange={handleField(setSubnetMask)}
          />
        </>
      )}
      {supportsGateway && (
        <ConfigField
          id={`${idPrefix}-gw`}
          label="Default gateway"
          value={defaultGateway}
          placeholder="e.g. 192.168.1.1"
          mono
          error={errors.defaultGateway}
          onChange={handleField(setDefaultGateway)}
        />
      )}
      <ConfigField
        id={`${idPrefix}-desc`}
        label="Description"
        value={description}
        placeholder="e.g. Uplink to core switch"
        maxLength={MAX_INTERFACE_DESCRIPTION_LENGTH + 8}
        error={errors.description}
        onChange={handleField(setDescription)}
      />

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <Button type="submit" size="sm" variant="primary" disabled={!isDirty && Object.keys(errors).length === 0}>
          <Save className="h-3.5 w-3.5" aria-hidden /> Save
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={!hasSaved && !isDirty} onClick={handleClear}>
          <Eraser className="h-3.5 w-3.5" aria-hidden /> Clear
        </Button>
        {feedback === 'saved' && (
          <span role="status" className="inline-flex items-center gap-1 text-[11px] text-success">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Saved
          </span>
        )}
        {feedback === 'cleared' && (
          <span role="status" className="text-[11px] text-ink-muted">Cleared</span>
        )}
      </div>
    </form>
  )
}

/* ---------- Main ConfigurationSection ---------- */

export interface ConfigurationSectionProps {
  device: Device
  topology: Topology
  store: TopologyStore
}

/**
 * Displays validation summary, device management IPv4 (when supported),
 * and collapsible per-interface configuration & status controls.
 */
export function ConfigurationSection({ device, topology, store }: ConfigurationSectionProps) {
  const capabilities = getDeviceConfigCapabilities(device.type)
  const validation = validateDeviceConfig(topology, device)
  const links = connectionsForDevice(topology, device.id)

  // Default to expanding the first interface when a device has 3 or fewer ports (PCs, routers, firewalls).
  const defaultExpanded = device.interfaces.length <= 3 ? (device.interfaces[0]?.id ?? null) : null
  const [expandedId, setExpandedId] = useState<string | null>(defaultExpanded)

  const toggleExpanded = (interfaceId: string) => {
    setExpandedId((current) => (current === interfaceId ? null : interfaceId))
  }

  const mgmtKey = JSON.stringify(device.config.management ?? {})

  return (
    <div className="flex flex-col gap-3">
      {/* Validation status summary */}
      <div
        role="status"
        aria-label="Configuration validation status"
        className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs ${
          validation.valid
            ? 'border-success/30 bg-success/10 text-success'
            : 'border-danger/40 bg-danger/10 text-danger'
        }`}
      >
        {validation.valid ? (
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        ) : (
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {validation.valid
              ? validation.configuredCount > 0
                ? `Valid · ${validation.configuredCount} IPv4 ${validation.configuredCount === 1 ? 'address' : 'addresses'} configured`
                : 'Valid · No IPv4 addresses configured'
              : `${validation.messages.length} validation ${validation.messages.length === 1 ? 'issue' : 'issues'}`}
          </p>
          {!validation.valid && (
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] leading-4 text-ink">
              {validation.messages.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Device-level management IPv4 for switches, firewalls, APs */}
      {capabilities.management && (
        <ManagementConfigForm
          key={`${device.id}:mgmt:${mgmtKey}`}
          device={device}
          topology={topology}
          store={store}
        />
      )}

      {/* Ordered firewall rule list (Phase 5, firewalls only) */}
      {capabilities.firewallRules && <FirewallRulesSection device={device} store={store} idPrefix={`fw-${device.id}`} />}

      {/* Interfaces list with status toggle & expandable config */}
      <div className="flex flex-col gap-2">
        {device.interfaces.map((networkInterface) => {
          const isExpanded = expandedId === networkInterface.id
          const isEnabled = networkInterface.status !== 'disabled'
          const ifaceConfig = device.config.interfaces[networkInterface.id]
          const ipSummary = formatIpSummary(ifaceConfig)
          const hasError = Boolean(validation.errorsByScope[networkInterface.id])
          const link = links.find((c) => usesInterface(c, device.id, networkInterface.id))
          const peer = link
            ? link.sourceDeviceId === device.id && link.sourceInterfaceId === networkInterface.id
              ? describeEndpoint(topology, link.destinationDeviceId, link.destinationInterfaceId)
              : describeEndpoint(topology, link.sourceDeviceId, link.sourceInterfaceId)
            : null
          const formKey = `${device.id}:${networkInterface.id}:${JSON.stringify(ifaceConfig ?? {})}`

          return (
            <div
              key={networkInterface.id}
              className={`rounded-lg border bg-surface-alt px-3 py-2.5 ${
                hasError ? 'border-danger/60' : 'border-line'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => toggleExpanded(networkInterface.id)}
                  aria-expanded={isExpanded}
                  className="focus-ring flex min-w-0 flex-1 items-start gap-1.5 rounded text-left"
                >
                  {isExpanded ? (
                    <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden />
                  ) : (
                    <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-ink">{networkInterface.name}</span>
                    <span className="block truncate font-mono text-[11px] text-ink-subtle">
                      {networkInterface.macAddress}
                    </span>
                  </span>
                </button>
                <Badge tone={INTERFACE_TONES[networkInterface.status]}>{networkInterface.status}</Badge>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 pl-5">
                <div className="min-w-0 text-[11px] leading-4 text-ink-muted">
                  <p>
                    {networkInterface.kind === 'wireless' ? 'Wireless' : 'Ethernet'}
                    {peer ? ` · Connected to ${peer}` : ' · Not connected'}
                  </p>
                  {ipSummary && <p className="font-mono text-accent">{ipSummary}</p>}
                  {ifaceConfig?.description && (
                    <p className="truncate italic text-ink-subtle">{ifaceConfig.description}</p>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={`${isEnabled ? 'Disable' : 'Enable'} ${networkInterface.name}`}
                  onClick={() => store.setInterfaceEnabled(device.id, networkInterface.id, !isEnabled)}
                >
                  <Power className="h-3.5 w-3.5" aria-hidden />
                  {isEnabled ? 'Disable' : 'Enable'}
                </Button>
              </div>

              {isExpanded && (
                <InterfaceConfigForm
                  key={formKey}
                  device={device}
                  networkInterface={networkInterface}
                  topology={topology}
                  store={store}
                  supportsIpv4={capabilities.interfaceIpv4}
                  supportsGateway={capabilities.defaultGateway}
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
