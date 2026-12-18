import {
  Laptop,
  Layers,
  Monitor,
  Network,
  Printer,
  Router,
  Server,
  ShieldCheck,
  Wifi,
  type LucideIcon,
} from 'lucide-react'
import type { DeviceType } from '../../engine/types/device'

/** Icon of every device type. Kept outside the engine so the model stays free of UI dependencies. */
export const DEVICE_ICONS: Record<DeviceType, LucideIcon> = {
  pc: Monitor,
  laptop: Laptop,
  server: Server,
  printer: Printer,
  router: Router,
  'switch-l2': Network,
  'switch-l3': Layers,
  firewall: ShieldCheck,
  'access-point': Wifi,
}
