import type { ReactNode } from 'react'
import { ArrowRight, type LucideIcon } from 'lucide-react'
import { buildHash, type RouteId } from '../../app/router'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'
import { Notice } from '../ui/Notice'
import { PageHeader } from '../ui/PageHeader'

export interface RelatedLink {
  routeId: RouteId
  label: string
  description: string
}

export interface PlannedFeaturePageProps {
  title: string
  /** Roadmap phase that implements the section. */
  phase: number
  icon: LucideIcon
  /** One or two sentences on what the section will let students do. */
  summary: string
  /** Capabilities the section will provide, in the order they are built. */
  features: readonly string[]
  /** Working sections that relate to this one. */
  relatedLinks: readonly RelatedLink[]
  /** Optional extra content below the two columns. */
  children?: ReactNode
}

/**
 * Page of a section whose functionality is implemented in a later phase. It
 * explains what is coming and links to sections that work today; it contains
 * no controls.
 */
export function PlannedFeaturePage({
  title,
  phase,
  icon: Glyph,
  summary,
  features,
  relatedLinks,
  children,
}: PlannedFeaturePageProps) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} badge={<Badge>Planned, Phase {phase}</Badge>} description={summary} />

      {/*
       * Two columns on wide screens; the cards keep their natural height. The
       * notice and the working links form the right column and come first in
       * the document, so on a narrow screen the notice is read before the plans.
       */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(300px,2fr)] xl:items-start">
        <div className="flex min-w-0 flex-col gap-6 xl:col-start-2 xl:row-start-1">
          <Notice tone="info" title="This section is not available yet">
            It is implemented in Phase {phase} of the NETSIM roadmap. This page describes the planned behaviour and
            contains no controls, so nothing here changes your workspace.
          </Notice>

          <Card title="Available now" description="Working sections of NETSIM related to this one.">
            <ul className="flex flex-col divide-y divide-line">
              {relatedLinks.map((link) => (
                <li key={link.routeId}>
                  <a
                    href={buildHash(link.routeId)}
                    className="focus-ring group -mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors duration-150 hover:bg-raised first:pt-1 last:pb-1"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm leading-5 font-medium text-ink">{link.label}</span>
                      <span className="block text-[13px] leading-5 text-ink-muted">{link.description}</span>
                    </span>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-ink-subtle transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-ink"
                      aria-hidden
                    />
                  </a>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card title="Planned capabilities" description={`Delivered in Phase ${phase}.`} className="xl:col-start-1 xl:row-start-1">
          <ul className="flex flex-col divide-y divide-line">
            {features.map((feature) => (
              <li key={feature} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <span
                  className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent/10 text-accent"
                  aria-hidden
                >
                  <Glyph className="h-4 w-4" />
                </span>
                <span className="text-sm leading-6 text-ink">{feature}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {children}
    </div>
  )
}
