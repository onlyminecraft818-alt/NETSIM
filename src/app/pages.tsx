import type { ComponentType } from 'react'
import type { RouteId } from './router'
import { DashboardPage } from '../pages/DashboardPage'
import { DevicesPage } from '../pages/DevicesPage'
import { FirewallPage } from '../pages/FirewallPage'
import { LabsPage } from '../pages/LabsPage'
import { MonitoringPage } from '../pages/MonitoringPage'
import { PacketSimulatorPage } from '../pages/PacketSimulatorPage'
import { SettingsPage } from '../pages/SettingsPage'
import { WorkspacePage } from '../pages/WorkspacePage'

/** Page component of every route. */
export const PAGE_COMPONENTS: Record<RouteId, ComponentType> = {
  dashboard: DashboardPage,
  workspace: WorkspacePage,
  devices: DevicesPage,
  simulator: PacketSimulatorPage,
  firewall: FirewallPage,
  monitoring: MonitoringPage,
  labs: LabsPage,
  settings: SettingsPage,
}
