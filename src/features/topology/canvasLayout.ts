/**
 * Layout rules of the topology canvas, kept free of React so they can be unit
 * tested.
 *
 * React Flow reads a numeric fit-view padding as a number of pixels (a plain
 * fraction such as 0.2 becomes 0 px), so the space for the canvas controls is
 * given in pixels.
 */
import type { FitViewOptions } from '@xyflow/react'
import type { ElementSize } from '../../lib/useElementSize'

/**
 * Space in pixels that the fitted devices keep away from each edge of the
 * canvas. It holds the legend (top left) and the zoom controls (bottom left),
 * so neither of them covers a device.
 */
export const FIT_PADDING = Object.freeze({ top: 56, right: 24, bottom: 112, left: 48 })

/** Space added below the devices when the mini-map is shown in the bottom right corner. */
export const MINI_MAP_SPACE = 84

/** Smallest scale of the diagram; small canvases, such as on a phone, need it to show every device. */
export const MIN_ZOOM = 0.2

/** Largest scale of the diagram when it is fitted. */
export const MAX_ZOOM = 1.1

/**
 * The mini-map is 200 x 150 px. On a smaller canvas it would cover a large
 * part of the diagram, so it is reserved for canvases with room for it.
 */
export const MINI_MAP_MIN_WIDTH = 560
export const MINI_MAP_MIN_HEIGHT = 600

/** Decides whether the mini-map is drawn: only when enabled and on a canvas that is wide and tall enough. */
export function isMiniMapShown(showMiniMap: boolean, size: ElementSize): boolean {
  return showMiniMap && size.width >= MINI_MAP_MIN_WIDTH && size.height >= MINI_MAP_MIN_HEIGHT
}

/** Options of the fit-to-view calculation: the reserved space and the zoom range. */
export function canvasFitViewOptions(miniMapShown: boolean): FitViewOptions {
  return {
    padding: { ...FIT_PADDING, bottom: FIT_PADDING.bottom + (miniMapShown ? MINI_MAP_SPACE : 0) },
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
  }
}

/** The canvas size and the options that the devices were last fitted with. */
export interface CanvasFit {
  options: FitViewOptions
  width: number
  height: number
}

/**
 * Decides whether the devices must be fitted again: when the canvas changed
 * size, so the diagram stays centred, or when the reserved space changed
 * because the mini-map appeared or disappeared.
 */
export function needsFit(previous: CanvasFit, next: CanvasFit): boolean {
  return previous.options !== next.options || previous.width !== next.width || previous.height !== next.height
}
