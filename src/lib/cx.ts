export type ClassValue = string | false | null | undefined

/**
 * Joins class names, skipping falsy values. Keeps conditional class lists
 * readable without pulling in a class-name dependency.
 */
export function cx(...values: ClassValue[]): string {
  return values.filter(Boolean).join(' ')
}
