import { useSyncExternalStore } from 'react'
import type { ReadableStore } from './store'

/**
 * Subscribes a component to a readable store, such as the settings or log
 * store. The store must replace its state object on every change (never mutate
 * it in place) so React can detect updates.
 */
export function useStoreState<T>(store: ReadableStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState)
}
