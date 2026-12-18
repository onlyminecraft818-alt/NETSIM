import { describe, expect, it } from 'vitest'
import {
  canvasFitViewOptions,
  FIT_PADDING,
  isMiniMapShown,
  needsFit,
  MINI_MAP_MIN_HEIGHT,
  MINI_MAP_MIN_WIDTH,
  MINI_MAP_SPACE,
  MIN_ZOOM,
} from './canvasLayout'

describe('isMiniMapShown', () => {
  it('never shows the mini-map when the option is off, whatever the canvas size', () => {
    expect(isMiniMapShown(false, { width: 1200, height: 800 })).toBe(false)
    expect(isMiniMapShown(false, { width: 0, height: 0 })).toBe(false)
  })

  it('does not show the mini-map on a canvas that has not been measured', () => {
    expect(isMiniMapShown(true, { width: 0, height: 0 })).toBe(false)
    expect(isMiniMapShown(true, { width: 900, height: 0 })).toBe(false)
  })

  it('shows the mini-map only on a canvas that is wide and tall enough', () => {
    expect(isMiniMapShown(true, { width: MINI_MAP_MIN_WIDTH, height: MINI_MAP_MIN_HEIGHT })).toBe(true)
    expect(isMiniMapShown(true, { width: 1024, height: 760 })).toBe(true)
    expect(isMiniMapShown(true, { width: MINI_MAP_MIN_WIDTH - 1, height: 760 })).toBe(false)
    expect(isMiniMapShown(true, { width: 1024, height: MINI_MAP_MIN_HEIGHT - 1 })).toBe(false)
    // The preview on the dashboard (about 676 x 525) and a phone canvas.
    expect(isMiniMapShown(true, { width: 676, height: 525 })).toBe(false)
    expect(isMiniMapShown(true, { width: 299, height: 318 })).toBe(false)
  })
})

describe('canvasFitViewOptions', () => {
  it('keeps a margin for the legend and the zoom controls', () => {
    const options = canvasFitViewOptions(false)
    expect(options.padding).toEqual(FIT_PADDING)
    expect(options.minZoom).toBe(MIN_ZOOM)
    expect(options.maxZoom).toBe(1.1)
  })

  it('reserves the space of the mini-map below the devices when it is shown', () => {
    const options = canvasFitViewOptions(true)
    expect(options.padding).toEqual({ ...FIT_PADDING, bottom: FIT_PADDING.bottom + MINI_MAP_SPACE })
    expect((options.padding as { bottom: number }).bottom).toBeGreaterThanOrEqual(165)
  })

  it('fits the sample network on a phone canvas without going below the minimum zoom', () => {
    // The sample network is 716 px wide: three columns of 196 px devices,
    // 260 px apart.
    const canvasWidth = 299
    const zoom = (canvasWidth - FIT_PADDING.left - FIT_PADDING.right) / 716
    expect(zoom).toBeGreaterThanOrEqual(MIN_ZOOM)
    // The same network on the dashboard preview, wide enough for readable device names.
    expect((676 - FIT_PADDING.left - FIT_PADDING.right) / 716).toBeGreaterThan(0.8)
  })
})

describe('needsFit', () => {
  const withMiniMap = canvasFitViewOptions(true)
  const withoutMiniMap = canvasFitViewOptions(false)

  it('does not fit again when neither the canvas size nor the reserved space changed', () => {
    const fit = { options: withMiniMap, width: 640, height: 640 }
    expect(needsFit(fit, { options: withMiniMap, width: 640, height: 640 })).toBe(false)
  })

  it('fits again when the canvas changed size', () => {
    const fit = { options: withMiniMap, width: 640, height: 640 }
    expect(needsFit(fit, { options: withMiniMap, width: 641, height: 640 })).toBe(true)
    expect(needsFit(fit, { options: withMiniMap, width: 640, height: 380 })).toBe(true)
  })

  it('fits again when the mini-map appeared or disappeared', () => {
    const fit = { options: withMiniMap, width: 640, height: 640 }
    expect(needsFit(fit, { options: withoutMiniMap, width: 640, height: 640 })).toBe(true)
  })
})
