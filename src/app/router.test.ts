import { describe, expect, it } from 'vitest'
import { ROUTES, buildHash, getRoute, isCanonicalHash, parseRoute, routePath } from './router'
import { CURRENT_PHASE } from '../lib/env'

const SECTIONS = ['dashboard', 'workspace', 'devices', 'simulator', 'firewall', 'monitoring', 'labs', 'settings']

describe('route table', () => {
  it('defines the eight main sections of the roadmap', () => {
    expect(ROUTES.map((route) => route.id)).toEqual(SECTIONS)
    expect(ROUTES.map((route) => route.label)).toEqual([
      'Dashboard',
      'Network Workspace',
      'Devices',
      'Packet Simulator',
      'Firewall',
      'Network Monitoring',
      'CCNA Labs',
      'Settings',
    ])
  })

  it('gives every route a unique path, a title and a phase', () => {
    const paths = ROUTES.map((route) => route.path)
    expect(new Set(paths).size).toBe(ROUTES.length)
    for (const route of ROUTES) {
      expect(route.path).toMatch(/^\/[a-z]+$/)
      expect(route.title).not.toBe('')
      expect(route.description).not.toBe('')
      expect(route.phase).toBeGreaterThanOrEqual(1)
      expect(route.phase).toBeLessThanOrEqual(8)
    }
  })

  it('marks only sections of the current phase as available', () => {
    for (const route of ROUTES) {
      if (route.status === 'available') expect(route.phase).toBeLessThanOrEqual(CURRENT_PHASE)
      if (route.status === 'planned') expect(route.phase).toBeGreaterThan(CURRENT_PHASE)
    }
    expect(ROUTES.filter((route) => route.status === 'available').map((route) => route.id)).toEqual([
      'dashboard',
      'simulator',
      'firewall',
      'settings',
    ])
  })

  it('builds and resolves hashes', () => {
    expect(buildHash('workspace')).toBe('#/workspace')
    expect(routePath('settings')).toBe('/settings')
    expect(getRoute('labs').title).toBe('CCNA Labs')
  })
})

describe('parseRoute', () => {
  it('maps every canonical hash to its route', () => {
    for (const route of ROUTES) {
      expect(parseRoute(buildHash(route.id))).toBe(route.id)
      expect(isCanonicalHash(buildHash(route.id))).toBe(true)
    }
  })

  it('normalises hashes before matching them', () => {
    expect(parseRoute('#/workspace/')).toBe('workspace')
    expect(parseRoute('#/WORKSPACE')).toBe('workspace')
    expect(parseRoute('#workspace')).toBe('workspace')
    expect(parseRoute('workspace')).toBe('workspace')
    expect(parseRoute('# /labs ')).toBe('labs')
    expect(parseRoute('#')).toBe('dashboard')
    expect(parseRoute('')).toBe('dashboard')
  })

  it('falls back to the dashboard for unknown hashes', () => {
    expect(parseRoute('#/unknown')).toBe('dashboard')
    expect(parseRoute('#/workspace/devices')).toBe('dashboard')
    expect(parseRoute('#/dashboards')).toBe('dashboard')
  })

  it('recognises only the canonical spelling of a hash', () => {
    expect(isCanonicalHash('#/settings')).toBe(true)
    expect(isCanonicalHash('#/settings/')).toBe(false)
    expect(isCanonicalHash('#/SETTINGS')).toBe(false)
    expect(isCanonicalHash('#settings')).toBe(false)
    expect(isCanonicalHash('')).toBe(false)
    expect(isCanonicalHash('#/unknown')).toBe(false)
  })
})
