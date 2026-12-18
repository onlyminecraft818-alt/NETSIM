import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createMemoryStorage, createSafeStorage } from '../../lib/storage'
import { TopologyStore } from '../../features/topology/topologyStore'
import { useStoreState } from '../../lib/useStore'
import { DeviceInspector } from './DeviceInspector'

function Harness({ store }: { store: TopologyStore }) {
  const state = useStoreState(store)
  return <DeviceInspector store={store} state={state} />
}

function setup() {
  const store = new TopologyStore(createSafeStorage(createMemoryStorage))
  render(<Harness store={store} />)
  return store
}

describe('DeviceInspector', () => {
  it('says nothing is selected on an empty selection', () => {
    setup()
    expect(screen.getByText('Nothing selected')).toBeInTheDocument()
  })

  it('shows the details, interfaces and connections of the selected device', () => {
    const store = setup()
    let pcId = ''
    act(() => {
      const pc = store.addDevice('pc', { x: 0, y: 0 })
      const sw = store.addDevice('switch-l2', { x: 200, y: 0 })
      store.connect(pc.id, sw.id)
      store.selectDevice(pc.id)
      pcId = pc.id
    })
    const inspector = screen.getByRole('region', { name: 'Device inspector' })
    expect(within(inspector).getByRole('heading', { level: 2, name: 'PC-1' })).toBeInTheDocument()
    expect(within(inspector).getByText('Online')).toBeInTheDocument()
    expect(within(inspector).getByText(pcId)).toBeInTheDocument()
    expect(within(inspector).getByText('Created by you')).toBeInTheDocument()
    expect(within(inspector).getByText(/Connected to L2Switch-1/)).toBeInTheDocument()
    expect(within(inspector).getByText('Connections (1)')).toBeInTheDocument()
  })

  it('renames the device and rejects a duplicate name with a message', () => {
    const store = setup()
    act(() => {
      store.addDevice('pc', { x: 0, y: 0 })
      const second = store.addDevice('pc', { x: 100, y: 0 })
      store.selectDevice(second.id)
    })
    const input = screen.getByLabelText('Device name')
    fireEvent.change(input, { target: { value: 'PC-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(store.topology.devices.map((d) => d.name)).toEqual(['PC-1', 'PC-2'])

    fireEvent.change(screen.getByLabelText('Device name'), { target: { value: 'Reception' } })
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
    expect(store.topology.devices.map((d) => d.name)).toEqual(['PC-1', 'Reception'])
    expect(screen.getByRole('heading', { level: 2, name: 'Reception' })).toBeInTheDocument()
  })

  it('toggles the device between online and offline', () => {
    const store = setup()
    act(() => {
      store.selectDevice(store.addDevice('server', { x: 0, y: 0 }).id)
    })
    fireEvent.click(screen.getByRole('button', { name: /Set offline/ }))
    expect(store.topology.devices[0]?.status).toBe('offline')
    expect(screen.getByText('Offline')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Set online/ }))
    expect(store.topology.devices[0]?.status).toBe('online')
  })

  it('disconnects a link and deletes the device', () => {
    const store = setup()
    act(() => {
      const pc = store.addDevice('pc', { x: 0, y: 0 })
      const sw = store.addDevice('switch-l2', { x: 200, y: 0 })
      store.connect(pc.id, sw.id)
      store.selectDevice(pc.id)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect from L2Switch-1' }))
    expect(store.topology.connections).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: /Delete device/ }))
    expect(store.topology.devices.map((d) => d.name)).toEqual(['L2Switch-1'])
    expect(screen.getByText('Nothing selected')).toBeInTheDocument()
  })

  it('shows and deletes a selected connection', () => {
    const store = setup()
    act(() => {
      const pc = store.addDevice('pc', { x: 0, y: 0 })
      const sw = store.addDevice('switch-l2', { x: 200, y: 0 })
      store.connect(pc.id, sw.id)
    })
    const inspector = screen.getByRole('region', { name: 'Connection inspector' })
    expect(within(inspector).getByText('Link up')).toBeInTheDocument()
    fireEvent.click(within(inspector).getByRole('button', { name: /Delete connection/ }))
    expect(store.topology.connections).toEqual([])
  })
})
