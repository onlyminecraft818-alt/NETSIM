/**
 * Wrapper around `window.localStorage` that never throws.
 *
 * Browsers can deny storage access (privacy modes, blocked third-party
 * contexts, full quotas). When that happens NETSIM keeps working for the
 * current session using an in-memory fallback and reports through
 * `isAvailable` that nothing will survive a reload.
 */

export interface SafeStorage {
  /** `true` when values written with `set` survive a page reload. */
  readonly isAvailable: boolean
  /**
   * Reads a key. The `decode` function validates the parsed JSON and returns
   * `null` when the value is malformed or has an unexpected shape, in which
   * case `fallback` is returned.
   */
  get<T>(key: string, fallback: T, decode: (raw: unknown) => T | null): T
  /** `true` when something is stored under the key, whether or not it can be parsed. */
  has(key: string): boolean
  /** Writes a JSON-serialisable value. Returns `false` when only the session fallback was written. */
  set(key: string, value: unknown): boolean
  remove(key: string): void
}

/** The subset of the Storage API NETSIM relies on. Tests pass in-memory fakes. */
export type StorageBacking = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const PROBE_KEY = '__netsim_storage_probe__'

function defaultBacking(): StorageBacking | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function createSafeStorage(resolveBacking: () => StorageBacking | null = defaultBacking): SafeStorage {
  const memory = new Map<string, string>()
  let backing: StorageBacking | null = null
  let isAvailable = false

  try {
    backing = resolveBacking()
    if (backing) {
      backing.setItem(PROBE_KEY, '1')
      backing.removeItem(PROBE_KEY)
      isAvailable = true
    }
  } catch {
    isAvailable = false
  }

  return {
    get isAvailable() {
      return isAvailable
    },
    get<T>(key: string, fallback: T, decode: (raw: unknown) => T | null): T {
      let raw: string | null = null
      try {
        raw = backing?.getItem(key) ?? null
      } catch {
        raw = null
      }
      if (raw === null) raw = memory.get(key) ?? null
      if (raw === null) return fallback
      try {
        return decode(JSON.parse(raw)) ?? fallback
      } catch {
        return fallback
      }
    },
    has(key) {
      try {
        if ((backing?.getItem(key) ?? null) !== null) return true
      } catch {
        // Fall through to the session copy.
      }
      return memory.has(key)
    },
    set(key, value) {
      let serialized: string
      try {
        serialized = JSON.stringify(value)
      } catch {
        return false
      }
      memory.set(key, serialized)
      try {
        backing?.setItem(key, serialized)
        return isAvailable
      } catch {
        return false
      }
    },
    remove(key) {
      memory.delete(key)
      try {
        backing?.removeItem(key)
      } catch {
        // Storage is unusable; the in-memory copy is already gone.
      }
    },
  }
}

/** In-memory Storage fake with the same signature as the real API, for tests. */
export function createMemoryStorage(): StorageBacking {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, String(value))
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}

/** Storage fake whose methods throw, simulating blocked localStorage. */
export function createBlockedStorage(): StorageBacking {
  const blocked = (): never => {
    throw new DOMException('Storage access is denied', 'SecurityError')
  }
  return {
    getItem: blocked,
    setItem: blocked,
    removeItem: blocked,
  }
}
