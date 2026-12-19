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

  it('configures IPv4, subnet mask, and gateway on a PC and rejects invalid input', () => {
    const store = setup()
    let pcId = ''
    act(() => {
      const pc = store.addDevice('pc', { x: 0, y: 0 })
      store.selectDevice(pc.id)
      pcId = pc.id
    })

    const form = screen.getByRole('form', { name: 'Ethernet0 configuration' })
    const ipInput = within(form).getByLabelText('IPv4 address')
    const maskInput = within(form).getByLabelText('Subnet mask')
    const gwInput = within(form).getByLabelText('Default gateway')

    // Invalid IPv4 is rejected with an inline error.
    fireEvent.change(ipInput, { target: { value: '192.168.1.999' } })
    fireEvent.change(maskInput, { target: { value: '255.255.255.0' } })
    fireEvent.click(within(form).getByRole('button', { name: /Save/ }))
    expect(within(form).getByRole('alert')).toHaveTextContent(/out of range/i)
    expect(store.topology.devices.find((d) => d.id === pcId)?.config.interfaces.eth0).toBeUndefined()

    // Valid configuration saves and shows feedback.
    fireEvent.change(ipInput, { target: { value: '192.168.1.10' } })
    fireEvent.change(gwInput, { target: { value: '192.168.1.1' } })
    fireEvent.click(within(form).getByRole('button', { name: /Save/ }))
    expect(store.topology.devices.find((d) => d.id === pcId)?.config.interfaces.eth0).toEqual({
      ipv4Address: '192.168.1.10',
      subnetMask: '255.255.255.0',
      defaultGateway: '192.168.1.1',
    })
    expect(screen.getByText(/Valid · 1 IPv4 address configured/)).toBeInTheDocument()
  })

  it('disables and enables an interface and updates the attached link status', () => {
    const store = setup()
    act(() => {
      const pc = store.addDevice('pc', { x: 0, y: 0 })
      const sw = store.addDevice('switch-l2', { x: 200, y: 0 })
      store.connect(pc.id, sw.id)
      store.selectDevice(pc.id)
    })

    expect(store.topology.connections[0]?.status).toBe('up')
    fireEvent.click(screen.getByRole('button', { name: 'Disable Ethernet0' }))
    expect(store.topology.devices[0]?.interfaces[0]?.status).toBe('disabled')
    expect(store.topology.connections[0]?.status).toBe('down')

    fireEvent.click(screen.getByRole('button', { name: 'Enable Ethernet0' }))
    expect(store.topology.devices[0]?.interfaces[0]?.status).toBe('up')
    expect(store.topology.connections[0]?.status).toBe('up')
  })

  it('exposes management IPv4 configuration on a Layer 2 switch', () => {
    const store = setup()
    let swId = ''
    act(() => {
      const sw = store.addDevice('switch-l2', { x: 0, y: 0 })
      store.selectDevice(sw.id)
      swId = sw.id
    })

    const form = screen.getByRole('form', { name: 'Management configuration' })
    fireEvent.change(within(form).getByLabelText('IPv4 address'), { target: { value: '192.168.10.2' } })
    fireEvent.change(within(form).getByLabelText('Subnet mask'), { target: { value: '255.255.255.0' } })
    fireEvent.click(within(form).getByRole('button', { name: /Save/ }))
    expect(store.topology.devices.find((d) => d.id === swId)?.config.management).toEqual({
      ipv4Address: '192.168.10.2',
      subnetMask: '255.255.255.0',
    })
  })
})
