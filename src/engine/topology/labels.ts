import type { ConnectionType, DeviceCategory } from '../types'

export const CONNECTION_TYPE_LABELS: Record<ConnectionType, string> = {
  'copper-straight': 'Straight-through cable',
  'copper-cross': 'Crossover cable',
  fiber: 'Fiber optic cable',
  wireless: 'Wireless link',
}

export const DEVICE_CATEGORY_LABELS: Record<DeviceCategory, string> = {
  end: 'End device',
  network: 'Network device',
}
