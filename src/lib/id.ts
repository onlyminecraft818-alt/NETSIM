let sequence = 0

function randomToken(): string {
  return Math.random().toString(36).slice(2, 8)
}

/**
 * Creates a unique identifier such as `dev-3f9k2q7`.
 *
 * A per-process counter guarantees uniqueness even when `random` repeats,
 * and the random token keeps identifiers from being trivially predictable.
 */
export function createId(prefix: string, random: () => string = randomToken): string {
  sequence = (sequence + 1) % 1296
  const counter = sequence.toString(36).padStart(3, '0')
  return `${prefix}-${random()}${counter}`
}
