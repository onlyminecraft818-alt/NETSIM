import type { ReactNode } from 'react'
import { ServicesContext } from './ServicesContext'
import type { AppServices } from './services'

/** Provides the application services to the component tree. */
export function ServicesProvider({ services, children }: { services: AppServices; children: ReactNode }) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>
}
