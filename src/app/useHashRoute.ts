import { useCallback, useEffect, useState } from 'react'
import { buildHash, getRoute, isCanonicalHash, parseRoute, type RouteEntry, type RouteId } from './router'

function readCurrentRoute(): RouteId {
  return parseRoute(window.location.hash)
}

export interface HashRoute {
  route: RouteEntry
  /** Switches to a route by updating the location hash. */
  navigate: (id: RouteId) => void
}

/**
 * Hash based navigation. Hashes work on every static host without rewrite
 * rules and keep the browser back and forward buttons working.
 */
export function useHashRoute(): HashRoute {
  const [routeId, setRouteId] = useState<RouteId>(readCurrentRoute)

  useEffect(() => {
    const onHashChange = () => setRouteId(readCurrentRoute())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // Replace an empty, unknown or non-canonical hash so the address bar always shows a shareable route.
  useEffect(() => {
    if (!isCanonicalHash(window.location.hash)) {
      window.history.replaceState(window.history.state, '', buildHash(routeId))
    }
  }, [routeId])

  const navigate = useCallback((id: RouteId) => {
    window.location.hash = buildHash(id)
  }, [])

  return { route: getRoute(routeId), navigate }
}
