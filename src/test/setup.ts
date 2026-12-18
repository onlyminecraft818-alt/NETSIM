import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeAll } from 'vitest'

/**
 * Minimal stand-ins for browser APIs that jsdom does not implement and that
 * NETSIM or its dependencies call: ResizeObserver (React Flow), matchMedia
 * (theme detection) and scrollTo.
 */
export function installBrowserStubs(): void {
  class ResizeObserverStub implements ResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  globalThis.ResizeObserver = ResizeObserverStub

  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  })

  window.scrollTo = () => undefined

  // The canvas mounts only after it has been measured, so its wrapper reports
  // the size of a desktop canvas. Every other element keeps the zero size of
  // jsdom.
  const getBoundingClientRect = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (!this.classList.contains('netsim-flow')) return getBoundingClientRect.call(this)
    return { ...getBoundingClientRect.call(this), width: 900, height: 640 } as DOMRect
  }
}

beforeAll(() => {
  installBrowserStubs()
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  document.documentElement.classList.remove('dark')
  document.documentElement.style.colorScheme = ''
  delete document.documentElement.dataset.reduceMotion
  window.history.replaceState(null, '', '/')
})
