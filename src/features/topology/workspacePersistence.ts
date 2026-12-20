import { isDeviceType } from '../../engine/catalog/deviceCatalog'
import { recomputeLinkState } from '../../engine/topology/operations'
import { decodeFirewallConfig } from '../firewall/firewall'
import { validateTopology } from '../../engine/topology/validateTopology'
import type { Connection, Device, DeviceInterface, Topology } from '../../engine/types'
import type { SafeStorage } from '../../lib/storage'
import { STORAGE_KEYS } from '../../lib/storageKeys'

export const WORKSPACE_VERSION = 1

export interface SavedWorkspace {
  version: number
  savedAt: number
  topology: Topology
}

export type LoadStatus = 'empty' | 'restored' | 'recovered' | 'corrupt'

export interface LoadResult {
  topology: Topology
  status: LoadStatus
  /** Devices and connections dropped because they were invalid. */
  dropped: number
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isString = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const isPoint = (value: unknown): value is { x: number; y: number } =>
  isRecord(value) && typeof value.x === 'number' && typeof value.y === 'number' && Number.isFinite(value.x) && Number.isFinite(value.y)

function decodeInterface(raw: unknown): DeviceInterface | null {
  if (!isRecord(raw) || !isString(raw.id) || !isString(raw.name) || !isString(raw.macAddress)) return null
  if (raw.kind !== 'ethernet' && raw.kind !== 'wireless') return null
  const status = raw.status === 'up' || raw.status === 'disabled' ? raw.status : 'down'
  return { id: raw.id, name: raw.name, kind: raw.kind, status, macAddress: raw.macAddress }
}

function decodeConfig(raw: unknown): Device['config'] {
  const interfaces: Device['config']['interfaces'] = {}
  if (isRecord(raw) && isRecord(raw.interfaces)) {
    for (const [id, value] of Object.entries(raw.interfaces)) {
      if (!isRecord(value)) continue
      interfaces[id] = {
        ...(typeof value.ipv4Address === 'string' && value.ipv4Address.trim().length > 0 ? { ipv4Address: value.ipv4Address.trim() } : {}),
        ...(typeof value.subnetMask === 'string' && value.subnetMask.trim().length > 0 ? { subnetMask: value.subnetMask.trim() } : {}),
        ...(typeof value.defaultGateway === 'string' && value.defaultGateway.trim().length > 0 ? { defaultGateway: value.defaultGateway.trim() } : {}),
        ...(typeof value.description === 'string' && value.description.trim().length > 0 ? { description: value.description.trim() } : {}),
      }
    }
  }
  const config: Device['config'] = { interfaces }
  if (isRecord(raw) && isRecord(raw.management)) {
    const mgmt = raw.management
    const decodedMgmt = {
      ...(typeof mgmt.ipv4Address === 'string' && mgmt.ipv4Address.trim().length > 0 ? { ipv4Address: mgmt.ipv4Address.trim() } : {}),
      ...(typeof mgmt.subnetMask === 'string' && mgmt.subnetMask.trim().length > 0 ? { subnetMask: mgmt.subnetMask.trim() } : {}),
      ...(typeof mgmt.defaultGateway === 'string' && mgmt.defaultGateway.trim().length > 0 ? { defaultGateway: mgmt.defaultGateway.trim() } : {}),
    }
    if (Object.keys(decodedMgmt).length > 0) {
      config.management = decodedMgmt
    }
  }
  const firewall = decodeFirewallConfig(isRecord(raw) ? raw.firewall : undefined)
  if (firewall && (firewall.rules.length > 0 || firewall.defaultAction === 'block')) {
    config.firewall = firewall
  }
  return config
}

function decodeDevice(raw: unknown): Device | null {
  if (!isRecord(raw) || !isString(raw.id) || !isString(raw.name) || !isDeviceType(raw.type) || !isPoint(raw.position)) return null
  if (!Array.isArray(raw.interfaces)) return null
  const interfaces = raw.interfaces.map(decodeInterface)
  if (interfaces.length === 0 || interfaces.some((entry) => entry === null)) return null
  return {
    id: raw.id,
    name: raw.name,
    type: raw.type,
    position: { x: raw.position.x, y: raw.position.y },
    status: raw.status === 'offline' ? 'offline' : 'online',
    interfaces: interfaces as DeviceInterface[],
    config: decodeConfig(raw.config),
    ...(raw.origin === 'demo' || raw.origin === 'user' ? { origin: raw.origin } : {}),
  }
}

const CONNECTION_TYPES = ['copper-straight', 'copper-cross', 'fiber', 'wireless']

function decodeConnection(raw: unknown): Connection | null {
  if (!isRecord(raw)) return null
  if (!isString(raw.id) || !isString(raw.sourceDeviceId) || !isString(raw.sourceInterfaceId)) return null
  if (!isString(raw.destinationDeviceId) || !isString(raw.destinationInterfaceId)) return null
  const type = CONNECTION_TYPES.includes(raw.type as string) ? (raw.type as Connection['type']) : 'copper-straight'
  return {
    id: raw.id,
    sourceDeviceId: raw.sourceDeviceId,
    sourceInterfaceId: raw.sourceInterfaceId,
    destinationDeviceId: raw.destinationDeviceId,
    destinationInterfaceId: raw.destinationInterfaceId,
    type,
    status: raw.status === 'up' ? 'up' : 'down',
  }
}

/**
 * Rebuilds a topology from untrusted saved data. Invalid devices and
 * connections are dropped instead of failing the whole load. Returns `null`
 * only when the data has no usable structure at all.
 */
export function decodeTopology(raw: unknown): { topology: Topology; dropped: number } | null {
  if (!isRecord(raw) || !isRecord(raw.topology)) return null
  const { devices: rawDevices, connections: rawConnections } = raw.topology
  if (!Array.isArray(rawDevices) || !Array.isArray(rawConnections)) return null

  let dropped = 0
  const seenIds = new Set<string>()
  const seenNames = new Set<string>()
  const devices: Device[] = []
  for (const entry of rawDevices) {
    const device = decodeDevice(entry)
    if (!device || seenIds.has(device.id) || seenNames.has(device.name.toLowerCase())) {
      dropped += 1
      continue
    }
    seenIds.add(device.id)
    seenNames.add(device.name.toLowerCase())
    devices.push(device)
  }

  // Keep connections one at a time, so one bad link does not discard the others.
  let topology: Topology = { devices, connections: [] }
  for (const entry of rawConnections) {
    const connection = decodeConnection(entry)
    if (!connection) {
      dropped += 1
      continue
    }
    const candidate: Topology = { devices, connections: [...topology.connections, connection] }
    if (validateTopology(candidate).some((issue) => issue.subjectId === connection.id)) {
      dropped += 1
      continue
    }
    topology = candidate
  }
  return { topology: recomputeLinkState(topology), dropped }
}

/** Loads the saved workspace. Missing data gives an empty workspace; corrupted data is reported, never thrown. */
export function loadWorkspace(storage: SafeStorage, emptyTopology: () => Topology): LoadResult {
  let dropped = 0
  let decoded = false
  const fallback: Topology = emptyTopology()
  // Checked separately: `get` never calls the decoder for text that is not valid
  // JSON, so the decoder alone cannot tell "nothing saved" from "unreadable".
  const marker = storage.has(STORAGE_KEYS.workspace)
  const result = storage.get<Topology | null>(STORAGE_KEYS.workspace, null, (raw) => {
    const parsed = decodeTopology(raw)
    if (!parsed) return null
    decoded = true
    dropped = parsed.dropped
    return parsed.topology
  })
  if (result && decoded) return { topology: result, status: dropped > 0 ? 'recovered' : 'restored', dropped }
  // Something was saved but could not be read: report it instead of silently starting empty.
  return { topology: fallback, status: marker ? 'corrupt' : 'empty', dropped: 0 }
}

/** Writes the topology. Returns `false` when only the session fallback could be written. */
export function saveWorkspace(storage: SafeStorage, topology: Topology, now: number = Date.now()): boolean {
  const saved: SavedWorkspace = { version: WORKSPACE_VERSION, savedAt: now, topology }
  return storage.set(STORAGE_KEYS.workspace, saved)
}

export function clearSavedWorkspace(storage: SafeStorage): void {
  storage.remove(STORAGE_KEYS.workspace)
}
