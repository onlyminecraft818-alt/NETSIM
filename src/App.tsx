import { ServicesProvider } from './app/ServicesProvider'
import { getDefaultServices } from './app/services'
import { AppShell } from './components/layout/AppShell'

/** Root component: provides the application services and renders the application frame. */
export function App() {
  return (
    <ServicesProvider services={getDefaultServices()}>
      <AppShell />
    </ServicesProvider>
  )
}
