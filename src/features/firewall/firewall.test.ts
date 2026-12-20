import { describe, expect, it } from 'vitest'
import type { FirewallConfig, FirewallRule } from '../../engine/types'
import {
  ANY_NETWORK,
  decodeFirewallConfig,
  emptyFirewallConfig,
  evaluateFirewall,
  formatRuleNetwork,
  networkContains,
  parseRuleNetwork,
  ruleMatches,
  summarizeFirewall,
  supportsFirewallRules,
  validateFirewallConfig,
} from './firewall'

const packet = { sourceIp: '192.168.10.10', destinationIp: '192.168.20.10', protocol: 'icmp' } as const

function rule(patch: Partial<FirewallRule>): FirewallRule {
  return {
    id: 'r1',
    action: 'allow',
    protocol: 'any',
    sourceNetwork: ANY_NETWORK,
    destinationNetwork: ANY_NETWORK,
    enabled: true,
    ...patch,
  }
}

describe('parseRuleNetwork', () => {
  it('parses CIDR and plain addresses and canonicalises the host bits', () => {
    expect(parseRuleNetwork('192.168.10.0/24')).toEqual({ network: parseRuleNetwork('192.168.10.255/24')?.network, prefix: 24 })
    expect(parseRuleNetwork('192.168.20.10')).toEqual({ network: parseRuleNetwork('192.168.20.10')?.network, prefix: 32 })
    expect(parseRuleNetwork('10.0.0.0/8')).toEqual({ network: parseRuleNetwork('10.255.255.255/8')?.network, prefix: 8 })
  })

  it('rejects malformed input', () => {
    for (const bad of ['', 'any-ish', '192.168.1.256', '192.168.1.0/33', '192.168.1.0/x', '192.168.1.0/1.5', '10.0.0.0//8']) {
      expect(parseRuleNetwork(bad)).toBeNull()
    }
  })

  it('formats networks back to canonical strings', () => {
    expect(formatRuleNetwork(parseRuleNetwork('192.168.10.0/24') as NonNullable<ReturnType<typeof parseRuleNetwork>>)).toBe('192.168.10.0/24')
    expect(formatRuleNetwork(parseRuleNetwork('192.168.20.10') as NonNullable<ReturnType<typeof parseRuleNetwork>>)).toBe('192.168.20.10/32')
  })

  it('decides network membership for hosts, subnets and zero-length prefixes', () => {
    const subnet = parseRuleNetwork('192.168.10.0/24') as NonNullable<ReturnType<typeof parseRuleNetwork>>
    const host = parseRuleNetwork('192.168.20.10') as NonNullable<ReturnType<typeof parseRuleNetwork>>
    expect(networkContains(subnet, '192.168.10.77')).toBe(true)
    expect(networkContains(subnet, '192.168.20.10')).toBe(false)
    expect(networkContains(host, '192.168.20.10')).toBe(true)
    expect(networkContains(host, '192.168.20.11')).toBe(false)
    const everything = parseRuleNetwork('0.0.0.0/0') as NonNullable<ReturnType<typeof parseRuleNetwork>>
    expect(networkContains(everything, '8.8.8.8')).toBe(true)
  })
})

describe('ruleMatches', () => {
  it('matches protocol and networks', () => {
    expect(ruleMatches(rule({ protocol: 'icmp' }), packet)).toBe(true)
    expect(ruleMatches(rule({ protocol: 'tcp' }), packet)).toBe(false)
    expect(ruleMatches(rule({ sourceNetwork: '192.168.10.0/24' }), packet)).toBe(true)
    expect(ruleMatches(rule({ sourceNetwork: '10.0.0.0/8' }), packet)).toBe(false)
    expect(ruleMatches(rule({ destinationNetwork: '192.168.20.10' }), packet)).toBe(true)
  })

  it('skips disabled rules', () => {
    expect(ruleMatches(rule({ enabled: false }), packet)).toBe(false)
  })
})

describe('evaluateFirewall', () => {
  it('lets the first enabled matching rule decide', () => {
    const config: FirewallConfig = {
      rules: [
        rule({ id: 'r1', action: 'block', protocol: 'tcp', description: 'block tcp' }),
        rule({ id: 'r2', action: 'allow', protocol: 'icmp', description: 'allow pings' }),
      ],
      defaultAction: 'allow',
    }
    expect(evaluateFirewall(config, packet)).toMatchObject({ action: 'allow', matchedRule: config.rules[1] })
    expect(evaluateFirewall(config, { ...packet, protocol: 'tcp' })).toMatchObject({ action: 'block', matchedRule: config.rules[0] })
  })

  it('applies the default policy when nothing matches', () => {
    const allowAll: FirewallConfig = { rules: [rule({ id: 'r1', action: 'block', protocol: 'udp' })], defaultAction: 'allow' }
    expect(evaluateFirewall(allowAll, packet)).toMatchObject({ action: 'allow', matchedRule: null })
    const denyAll: FirewallConfig = { rules: allowAll.rules, defaultAction: 'block' }
    expect(evaluateFirewall(denyAll, packet)).toMatchObject({ action: 'block', matchedRule: null })
  })

  it('allows everything when no rules are configured and the default policy allows', () => {
    expect(evaluateFirewall(emptyFirewallConfig(), packet)).toMatchObject({ action: 'allow', matchedRule: null })
    expect(evaluateFirewall(undefined, packet)).toMatchObject({ action: 'allow', matchedRule: null })
    expect(evaluateFirewall({ rules: [], defaultAction: 'block' }, packet)).toMatchObject({ action: 'block', matchedRule: null })
  })
})

describe('validateFirewallConfig', () => {
  it('accepts valid configurations including the empty one', () => {
    expect(validateFirewallConfig(emptyFirewallConfig())).toEqual([])
    expect(
      validateFirewallConfig({ rules: [rule({ sourceNetwork: '192.168.10.0/24', destinationNetwork: 'any' })], defaultAction: 'block' }),
      ).toEqual([])
  })

  it('reports invalid networks with the rule they belong to', () => {
    const messages = validateFirewallConfig({
      rules: [rule({ description: 'Broken rule', sourceNetwork: '192.168.1.300' }), rule({ destinationNetwork: 'not-a-network' })],
      defaultAction: 'allow',
    })
    expect(messages).toHaveLength(2)
    expect(messages[0]).toContain('Broken rule')
    expect(messages[1]).toContain('Rule 2')
  })
})

describe('decodeFirewallConfig', () => {
  it('rebuilds a valid configuration from saved data', () => {
    const saved = {
      rules: [
        { id: 'fw-1', action: 'block', protocol: 'tcp', sourceNetwork: '192.168.10.0/24', destinationNetwork: 'any', enabled: true, description: 'no tcp' },
        { id: 'fw-2', action: 'allow', protocol: 'icmp', sourceNetwork: '  ', destinationNetwork: 'ANY', enabled: false },
      ],
      defaultAction: 'allow',
    }
    const decoded = decodeFirewallConfig(saved)
    expect(decoded?.rules).toHaveLength(2)
    expect(decoded?.rules[0]).toMatchObject({ action: 'block', protocol: 'tcp', description: 'no tcp' })
    expect(decoded?.rules[1]).toMatchObject({ sourceNetwork: 'any', destinationNetwork: 'any', enabled: false })
  })

  it('drops malformed rules and keeps the rest', () => {
    const decoded = decodeFirewallConfig({
      rules: [
        { id: 'ok', action: 'allow', protocol: 'udp' },
        { action: 'explode' },
        null,
        { id: 'also-ok', action: 'block', protocol: 'nope', sourceNetwork: 'x' },
      ],
      defaultAction: 'allow',
    })
    expect(decoded?.rules.map((rule) => rule.id)).toEqual(['ok'])
  })

  it('returns undefined for data that is not firewall configuration at all', () => {
    expect(decodeFirewallConfig(undefined)).toBeUndefined()
    expect(decodeFirewallConfig('nope')).toBeUndefined()
    expect(decodeFirewallConfig({})).toBeUndefined()
  })

  it('normalises unknown default actions to allow', () => {
    expect(decodeFirewallConfig({ rules: [], defaultAction: 'destroy' })).toMatchObject({ defaultAction: 'allow' })
    expect(decodeFirewallConfig({ rules: [], defaultAction: 'block' })).toMatchObject({ defaultAction: 'block' })
  })
})

describe('summaries and capabilities', () => {
  it('summarises rule counts and the default action', () => {
    expect(summarizeFirewall(undefined)).toEqual({ rules: 0, enabledRules: 0, defaultAction: 'allow' })
    expect(
      summarizeFirewall({ rules: [rule({}), rule({ enabled: false })], defaultAction: 'block' }),
    ).toEqual({ rules: 2, enabledRules: 1, defaultAction: 'block' })
  })

  it('marks only firewalls as rule holders', () => {
    expect(supportsFirewallRules('firewall')).toBe(true)
    expect(supportsFirewallRules('router')).toBe(false)
    expect(supportsFirewallRules('switch-l3')).toBe(false)
  })
})
