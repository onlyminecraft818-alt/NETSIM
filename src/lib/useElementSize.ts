import { useEffect, useState } from 'react'

export interface ElementSize {
  width: number
  height: number
}

export interface ElementSizeTracker<T extends HTMLElement> {
  /** Stable ref callback: pass it to the element that should be measured. */
  ref: (instance: T | null) => void
  /** Size of the element. `0 x 0` until it has been rendered and measured. */
  size: ElementSize
}

/**
 * Tracks the size of an element with a resize observer. The size is `0 x 0`
 * until the element has been measured, which is also the case in tests
 * without a layout.
 */
export function useElementSize<T extends HTMLElement>(): ElementSizeTracker<T> {
  const [element, setElement] = useState<T | null>(null)
  const [size, setSize] = useState<ElementSize>({ width: 0, height: 0 })

  useEffect(() => {
    if (!element) return
    const update = () => {
      const { width, height } = element.getBoundingClientRect()
      setSize((previous) => (previous.width === width && previous.height === height ? previous : { width, height }))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])

  return { ref: setElement, size }
}
