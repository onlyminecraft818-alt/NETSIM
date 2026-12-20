import { parseIpv4 } from '../../engine/config/validation'
import type { DeviceType, FirewallConfig, FirewallRule } from '../../engine/types'
import type { PacketProtocol } from '../packets/packetTypes'

/**
 * Firewall rules (Phase 5).
 *
 * A firewall holds an ordered rule list. When an IP packet reaches a firewall
 * for forwarding, the rules are evaluated top down: the first *enabled* rule
 * whose protocol and networks match decides the verdict. When nothing matches,
 * the firewall's default action applies (`allow`, unless configured to
 * `block`).
 *
 * Rules match protocols and IPv4 networks. NETSIM does not simulate transport
 * ports, so there are deliberately no port criteria; the IP header carries
 * enough for every Phase 5 lab.
 */

/** Every value a rule's network field accepts in the UI and the parser. */
export const RULE_PROTOCOLS: readonly FirewallRule['protocol'][] = ['any', 'icmp', 'tcp', 'udp']

export type FirewallAction = 'allow' | 'block'

/** Placeholder that matches every source or destination address. */
export const ANY_NETWORK = 'any'

/** An empty rule list is valid; a firewall without rules runs on its default action. */
export function emptyFirewallConfig(): FirewallConfig {
  return { rules: [], defaultAction: 'allow' }
}

/** `true` for the device types that hold firewall rules. */
export function supportsFirewallRules(type: DeviceType): boolean {
  return type === 'firewall'
}

/** Facts about one firewall, used by the page and the store messages. */
export interface FirewallSummary {
  rules: number
  enabledRules: number
  defaultAction: FirewallAction
}

/** Counts the rules of a firewall configuration. */
export function summarizeFirewall(config: FirewallConfig | undefined): FirewallSummary {
  const rules = config?.rules ?? []
  return {
    rules: rules.length,
    enabledRules: rules.filter((rule) => rule.enabled).length,
    defaultAction: config?.defaultAction ?? 'allow',
  }
}

/* ---------- network parsing ---------- */

export interface ParsedNetwork {
  /** Network address as an unsigned 32-bit integer. */
  network: number
  prefix: number
}

/**
 * Parses a rule network: CIDR notation (`192.168.10.0/24`) or a plain address
 * (treated as a single host, `/32`). Rejects every malformed input, so the
 * validation messages can be precise.
 */
export function parseRuleNetwork(raw: string): ParsedNetwork | null {
  const value = raw.trim()
  if (value.length === 0) return null
  if (value.split('/').length > 2) return null
  const [address, prefixRaw] = value.split('/')
  const ip = parseIpv4(address ?? '')
  if (ip === null) return null
  if (prefixRaw === undefined || prefixRaw === '') return { network: ip, prefix: 32 }
  if (!/^\d{1,2}$/.test(prefixRaw)) return null
  const prefix = Number(prefixRaw)
  if (prefix < 0 || prefix > 32) return null
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0
  return { network: (ip & mask) >>> 0, prefix }
}

/** `true` when `network` (host bits are ignored) contains the given address. */
export function networkContains(network: ParsedNetwork, ip: string): boolean {
  const value = parseIpv4(ip)
  if (value === null) return false
  const mask = network.prefix === 0 ? 0 : (0xffffffff << (32 - network.prefix)) >>> 0
  return ((value & mask) >>> 0) === network.network
}

/** Canonical form of a rule network for display: `192.168.10.0/24` or `192.168.20.10/32`. */
export function formatRuleNetwork(network: ParsedNetwork): string {
  const n = network.network >>> 0
  const address = [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
  return `${address}/${network.prefix}`
}

/* ---------- rule evaluation ---------- */

/** The packet facts a firewall rule can match on. */
export interface FirewallPacket {
  sourceIp: string
  destinationIp: string
  protocol: PacketProtocol
}

/** Outcome of evaluating a firewall configuration for one packet. */
export interface FirewallVerdict {
  action: FirewallAction
  /** The deciding rule, or `null` when the default action applied. */
  matchedRule: FirewallRule | null
  /** Human-readable reason for the timeline and the security log. */
  reason: string
}

/** `true` when an enabled rule matches the packet. Disabled rules are skipped. */
export function ruleMatches(rule: FirewallRule, packet: FirewallPacket): boolean {
  if (!rule.enabled) return false
  if (rule.protocol !== 'any' && rule.protocol !== packet.protocol) return false
  if (rule.sourceNetwork !== ANY_NETWORK) {
    const source = parseRuleNetwork(rule.sourceNetwork)
    if (!source || !networkContains(source, packet.sourceIp)) return false
  }
  if (rule.destinationNetwork !== ANY_NETWORK) {
    const destination = parseRuleNetwork(rule.destinationNetwork)
    if (!destination || !networkContains(destination, packet.destinationIp)) return false
  }
  return true
}

/**
 * Evaluates the ordered rule list: the first enabled matching rule decides,
 * otherwise the default action applies. Pure and deterministic.
 */
export function evaluateFirewall(config: FirewallConfig | undefined, packet: FirewallPacket): FirewallVerdict {
  const rules = config?.rules ?? []
  const matched = rules.find((rule) => ruleMatches(rule, packet)) ?? null
  if (matched) {
    return {
      action: matched.action,
      matchedRule: matched,
      reason: matched.description
        ? `Rule "${matched.description}" matched (${matched.action}).`
        : `The first matching rule (${matched.action}) decided the verdict.`,
    }
  }
  const action = config?.defaultAction ?? 'allow'
  return {
    action,
    matchedRule: null,
    reason:
      rules.length === 0
        ? `No rules are configured; the default policy (${action}) applied.`
        : `No enabled rule matched; the default policy (${action}) applied.`,
  }
}

/* ---------- validation and decoding ---------- */

/** Validates a whole firewall configuration; returns every problem found. */
export function validateFirewallConfig(config: FirewallConfig): string[] {
  const messages: string[] = []
  config.rules.forEach((rule, index) => {
    const label = rule.description?.trim() || `Rule ${index + 1}`
    if (rule.sourceNetwork !== ANY_NETWORK && parseRuleNetwork(rule.sourceNetwork) === null) {
      messages.push(`${label}: the source network "${rule.sourceNetwork}" is not valid CIDR or IPv4.`)
    }
    if (rule.destinationNetwork !== ANY_NETWORK && parseRuleNetwork(rule.destinationNetwork) === null) {
      messages.push(`${label}: the destination network "${rule.destinationNetwork}" is not valid CIDR or IPv4.`)
    }
  })
  return messages
}

/**
 * Decodes a saved network value.
 * Missing/blank values retain the legacy "any" default, but malformed values
 * return null so they cannot silently broaden a firewall rule.
 */
function decodeNetwork(raw: unknown): string | null {
  if (raw === undefined || raw === null) return ANY_NETWORK
  if (typeof raw !== 'string') return null

  const value = raw.trim().toLowerCase()
  if (value.length === 0 || value === ANY_NETWORK) return ANY_NETWORK

  return parseRuleNetwork(value) ? value : null
}

function decodeRule(raw: unknown, index: number): FirewallRule | null {
  if (typeof raw !== 'object' || raw === null) return null

  const record = raw as Record<string, unknown>
  const action = record.action === 'block' ? 'block' : record.action === 'allow' ? 'allow' : null
  const protocol = RULE_PROTOCOLS.includes(record.protocol as FirewallRule['protocol'])
    ? (record.protocol as FirewallRule['protocol'])
    : null

  if (!action || !protocol) return null

  const sourceNetwork = decodeNetwork(record.sourceNetwork)
  const destinationNetwork = decodeNetwork(record.destinationNetwork)

  // Drop the whole rule if either saved network is malformed.
  if (sourceNetwork === null || destinationNetwork === null) return null

  return {
    id: typeof record.id === 'string' && record.id.length > 0 ? record.id : `fw-rule-${index + 1}`,
    action,
    protocol,
    sourceNetwork,
    destinationNetwork,
    enabled: record.enabled !== false,
    ...(typeof record.description === 'string' && record.description.trim().length > 0
      ? { description: record.description.trim().slice(0, 64) }
      : {}),
  }
}

/**
 * Rebuilds firewall configuration from untrusted saved data. Malformed rules
 * are dropped instead of failing the whole workspace load.
 */
export function decodeFirewallConfig(raw: unknown): FirewallConfig | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const record = raw as Record<string, unknown>
  if (!Array.isArray(record.rules) && record.defaultAction !== 'block' && record.defaultAction !== 'allow') return undefined
  const rules = Array.isArray(record.rules) ? record.rules.map(decodeRule).filter((rule) => rule !== null) : []
  const config: FirewallConfig = {
    rules: rules as FirewallRule[],
    defaultAction: record.defaultAction === 'block' ? 'block' : 'allow',
  }
  return config
}
