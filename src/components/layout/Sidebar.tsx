import { X } from 'lucide-react'
import { CURRENT_PHASE } from '../../lib/env'
import { cx } from '../../lib/cx'
import { buildHash, ROUTES, type RouteId } from '../../app/router'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'

export interface SidebarProps {
  currentRouteId: RouteId
  /** State of the drawer on small screens. Ignored from the `lg` breakpoint, where the sidebar is always visible. */
  open: boolean
  onClose: () => void
  onNavigate: (id: RouteId) => void
}

const TOTAL_PHASES = 8

function BrandMark() {
  return (
    <svg viewBox="0 0 64 64" className="h-9 w-9 shrink-0" role="img" aria-label="NETSIM logo">
      <rect width="64" height="64" rx="14" fill="var(--ns-raised)" />
      <g stroke="var(--ns-accent)" strokeWidth="3" strokeLinecap="round" opacity="0.6">
        <path d="M32 32 17 17" />
        <path d="M32 32 47 17" />
        <path d="M32 32v17" />
      </g>
      <circle cx="32" cy="32" r="7" fill="var(--ns-accent)" />
      <circle cx="17" cy="17" r="4.5" fill="var(--ns-accent-strong)" />
      <circle cx="47" cy="17" r="4.5" fill="var(--ns-accent-strong)" />
      <circle cx="32" cy="49" r="4.5" fill="var(--ns-accent-strong)" />
    </svg>
  )
}

/** Main navigation. Fixed drawer on small screens, permanent column from the `lg` breakpoint. */
export function Sidebar({ currentRouteId, open, onClose, onNavigate }: SidebarProps) {
  return (
    <>
      <div
        className={cx(
          'fixed inset-0 z-40 bg-black/60 transition-opacity duration-200 lg:hidden',
          open ? 'visible opacity-100' : 'invisible opacity-0',
        )}
        onClick={onClose}
        aria-hidden
      />
      <aside
        aria-label="Main navigation"
        className={cx(
          'fixed inset-y-0 left-0 z-50 flex w-[304px] max-w-[88vw] flex-col border-r border-line bg-surface transition-[transform,visibility] duration-200',
          'lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:max-w-none lg:w-(--ns-sidebar-width) lg:translate-x-0 lg:visible',
          open ? 'visible translate-x-0' : 'invisible -translate-x-full',
        )}
      >
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-line pr-2 pl-5">
          <BrandMark />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] leading-5 font-semibold tracking-wide text-ink">NETSIM</p>
            <p className="truncate text-xs leading-4 text-ink-subtle">Network Simulator</p>
          </div>
          <Button variant="ghost" size="sm" className="lg:hidden" aria-label="Close menu" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <nav aria-label="Sections" className="flex-1 overflow-y-auto px-3 py-4">
          <ul className="flex flex-col gap-1">
            {ROUTES.map((route) => {
              const active = route.id === currentRouteId
              const Glyph = route.icon
              return (
                <li key={route.id}>
                  <a
                    href={buildHash(route.id)}
                    aria-current={active ? 'page' : undefined}
                    title={
                      route.status === 'available'
                        ? undefined
                        : `Full functionality arrives in Phase ${route.phase}.`
                    }
                    onClick={() => onNavigate(route.id)}
                    className={cx(
                      'focus-ring group flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150',
                      active ? 'bg-accent/10 text-ink' : 'text-ink-muted hover:bg-raised hover:text-ink',
                    )}
                  >
                    <Glyph
                      className={cx(
                        'h-[18px] w-[18px] shrink-0',
                        active ? 'text-accent' : 'text-ink-subtle group-hover:text-ink',
                      )}
                      aria-hidden
                    />
                    {/* Wraps instead of truncating, so a label is never shortened on narrow screens. */}
                    <span className="min-w-0 flex-1 break-words">{route.label}</span>
                    {route.status !== 'available' && (
                      <Badge tone={active ? 'accent' : 'neutral'}>Phase {route.phase}</Badge>
                    )}
                  </a>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="shrink-0 border-t border-line px-5 py-4">
          <p className="text-xs leading-4 font-medium text-ink-muted">
            Development phase {CURRENT_PHASE} of {TOTAL_PHASES}
          </p>
          <div
            role="progressbar"
            aria-label="Roadmap progress"
            aria-valuemin={1}
            aria-valuemax={TOTAL_PHASES}
            aria-valuenow={CURRENT_PHASE}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised"
          >
            <div className="h-full rounded-full bg-accent" style={{ width: `${(CURRENT_PHASE / TOTAL_PHASES) * 100}%` }} />
          </div>
          <p className="mt-2 text-xs leading-5 text-ink-subtle">
            Foundation complete. Next: the interactive topology builder in Phase 2.
          </p>
        </div>
      </aside>
    </>
  )
}
