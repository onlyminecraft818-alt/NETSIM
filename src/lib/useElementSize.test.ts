import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi, type Mock } from 'vitest'
import { useElementSize } from './useElementSize'

type ResizeCallback = () => void

/** Resize observer stub that hands its callback to the test. */
let observeElement: HTMLElement | null = null
let resize: ResizeCallback = () => undefined
const observers: { disconnect: Mock }[] = []

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      disconnect = vi.fn()
      constructor(callback: ResizeCallback) {
        resize = callback
        observers.push(this)
      }
      observe(element: HTMLElement) {
        observeElement = element
      }
    },
  )
})

afterEach(() => {
  vi.restoreAllMocks()
})

function mockSize(element: HTMLElement, width: number, height: number) {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({ width, height } as DOMRect)
}

describe('useElementSize', () => {
  it('reports no size until an element is attached', () => {
    const { result } = renderHook(() => useElementSize<HTMLDivElement>())
    expect(result.current.size).toEqual({ width: 0, height: 0 })
    expect(typeof result.current.ref).toBe('function')
  })

  it('measures the element once it is attached and follows its resize', () => {
    const element = document.createElement('div')
    mockSize(element, 640, 480)
    const { result } = renderHook(() => useElementSize<HTMLDivElement>())

    act(() => {
      result.current.ref(element)
    })
    expect(observeElement).toBe(element)
    expect(result.current.size).toEqual({ width: 640, height: 480 })

    mockSize(element, 300, 200)
    act(() => {
      resize()
    })
    expect(result.current.size).toEqual({ width: 300, height: 200 })
  })

  it('keeps the same state object when the size did not change and stops observing on unmount', () => {
    const element = document.createElement('div')
    mockSize(element, 640, 480)
    const { result, unmount } = renderHook(() => useElementSize<HTMLDivElement>())
    act(() => {
      result.current.ref(element)
    })
    const size = result.current.size

    act(() => {
      resize()
    })
    expect(result.current.size).toBe(size)

    const last = observers.at(-1)
    unmount()
    expect(last?.disconnect).toHaveBeenCalledTimes(1)
  })
})
