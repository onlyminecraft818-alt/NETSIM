const numberFormatter = new Intl.NumberFormat('en-US')

/** Formats an integer with thousands separators, e.g. `1284` becomes `1,284`. */
export function formatNumber(value: number): string {
  return numberFormatter.format(value)
}

/** Formats a fraction between 0 and 1 as a percentage string such as `1.3%`. */
export function formatFraction(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return `${(0).toFixed(digits)}%`
  return `${(value * 100).toFixed(digits)}%`
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Formats a timestamp as local wall-clock time, e.g. `14:02:11`. */
export function formatTime(timestamp: number): string {
  const date = new Date(timestamp)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/** Formats a timestamp with its local date, e.g. `Dec 18, 2026 14:02:11`. */
export function formatDateTime(timestamp: number): string {
  const date = new Date(timestamp)
  const day = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  return `${day} ${formatTime(timestamp)}`
}
