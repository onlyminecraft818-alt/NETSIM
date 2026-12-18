import type { LucideIcon } from 'lucide-react'
import { cx } from '../../lib/cx'
import { DEVICE_ICONS } from './deviceIcons'

export interface DeviceIconProps {
  type: keyof typeof DEVICE_ICONS
  className?: string
}

/** Renders the icon of a device type. */
export function DeviceIcon({ type, className }: DeviceIconProps) {
  const Glyph: LucideIcon = DEVICE_ICONS[type]
  return <Glyph className={cx('h-5 w-5', className)} aria-hidden />
}
