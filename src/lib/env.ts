export const APP_NAME = 'NETSIM'
export const APP_VERSION = '0.1.0'

/** Number of the roadmap phase the code base has completed. */
export const CURRENT_PHASE = 1

/** Returns `production` for a production build and `development` for the dev server and tests. */
export function buildMode(): 'production' | 'development' {
  return import.meta.env.PROD ? 'production' : 'development'
}
