import { createContext, useContext } from 'react'
import type { AppServices } from './services'

/** React context that gives the components access to the application services. */
export const ServicesContext = createContext<AppServices | null>(null)

/** Returns the application services. Throws when used outside a {@link ServicesProvider}. */
export function useServices(): AppServices {
  const services = useContext(ServicesContext)
  if (!services) throw new Error('useServices must be used inside a ServicesProvider.')
  return services
}
