/**
 * Minimal observable store used by the settings and log state.
 *
 * State is kept outside React so that the networking logic of later phases
 * can read and update it without going through components.
 */
/** Part of a store that components and the engine can read and observe without writing to it. */
export interface ReadableStore<T> {
  getState: () => T
  subscribe: (listener: () => void) => () => void
}

export interface Store<T> extends ReadableStore<T> {
  setState: (next: T) => void
}

export function createStore<T>(initial: T): Store<T> {
  let state = initial
  const listeners = new Set<() => void>()

  return {
    getState: () => state,
    setState(next) {
      if (Object.is(next, state)) return
      state = next
      for (const listener of listeners) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
