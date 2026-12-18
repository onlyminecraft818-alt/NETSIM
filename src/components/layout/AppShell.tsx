import { useEffect, useState } from 'react'
import { PAGE_COMPONENTS } from '../../app/pages'
import type { RouteId } from '../../app/router'
import { useDocumentTitle } from '../../app/useDocumentTitle'
import { useHashRoute } from '../../app/useHashRoute'
import { useTheme } from '../../features/settings/useTheme'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

/**
 * Application frame: sidebar navigation, top bar and the page of the current
 * route. Below the `lg` breakpoint the sidebar becomes a drawer.
 */
export function AppShell() {
  const { route, navigate } = useHashRoute()
  // The route whose drawer is open. The drawer closes by itself when the route
  // changes, including through the browser's back and forward buttons.
  const [drawerRoute, setDrawerRoute] = useState<RouteId | null>(null)
  const menuOpen = drawerRoute === route.id
  const Page = PAGE_COMPONENTS[route.id]

  useTheme()
  useDocumentTitle(route.title)

  // Every route change starts at the top of the new page.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route.id])

  useEffect(() => {
    if (!menuOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerRoute(null)
    }
    document.addEventListener('keydown', onKeyDown)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [menuOpen])

  const skipToContent = () => {
    document.getElementById('main-content')?.focus()
  }

  function handleNavigate(id: RouteId): void {
    setDrawerRoute(null)
    navigate(id)
  }

  return (
    <>
      {/* A button, not an anchor: an in-page anchor would overwrite the hash used for routing. */}
      <button
        type="button"
        onClick={skipToContent}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-accent-contrast"
      >
        Skip to main content
      </button>
      <div className="min-h-dvh lg:grid lg:grid-cols-[var(--ns-sidebar-width)_minmax(0,1fr)]">
        <Sidebar currentRouteId={route.id} open={menuOpen} onClose={() => setDrawerRoute(null)} onNavigate={handleNavigate} />
        <div className="flex min-w-0 flex-col">
          <TopBar route={route} onOpenMenu={() => setDrawerRoute(route.id)} />
          <main id="main-content" tabIndex={-1} className="flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8">
            <div className="mx-auto w-full max-w-[1440px]">
              <Page />
            </div>
          </main>
        </div>
      </div>
    </>
  )
}
