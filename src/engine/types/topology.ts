import type { Connection } from './connection'
import type { Device } from './device'

/** A complete network: the devices on the canvas and the links between them. */
export interface Topology {
  devices: Device[]
  connections: Connection[]
}
