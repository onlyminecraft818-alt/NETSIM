/** Virtual cable types. They describe the simulated link, not a physical cable. */
export type ConnectionType = 'copper-straight' | 'copper-cross' | 'fiber' | 'wireless'

export type ConnectionStatus = 'up' | 'down'

/**
 * A virtual link between two device interfaces. A connection is undirected;
 * `source` and `destination` only record which end started the connection.
 */
export interface Connection {
  /** Unique id, e.g. `con-3f9k2q7001`. */
  id: string
  sourceDeviceId: string
  sourceInterfaceId: string
  destinationDeviceId: string
  destinationInterfaceId: string
  type: ConnectionType
  status: ConnectionStatus
}
