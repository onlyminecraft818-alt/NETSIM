/**
 * Central registry of the localStorage keys NETSIM writes.
 *
 * Never rename a key once it has shipped: bump its version suffix and add a
 * migration step instead, otherwise users silently lose saved data.
 * `index.html` repeats the settings key in its inline theme bootstrap script.
 */
export const STORAGE_KEYS = {
  settings: 'netsim.settings.v1',
  logs: 'netsim.logs.v1',
  workspace: 'netsim.workspace.v1',
} as const

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS]
