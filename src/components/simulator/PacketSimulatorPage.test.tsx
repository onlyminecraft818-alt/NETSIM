import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ReactFlowProvider } from '@xyflow/react'
import { ServicesProvider } from '../../app/ServicesProvider'
import { createServices, type AppServices } from '../../app/services'
import { createMemoryStorage, createSafeStorage } from '../../lib/storage'
import { PacketSimulatorPage } from '../../pages/PacketSimulatorPage'

function renderPage(services: AppServices = createServices(createSafeStorage(createMemoryStorage), { recordStartup: false })) {
  const view = render(
    <ServicesProvider services={services}>
      <ReactFlowProvider>
        <PacketSimulatorPage />
      </ReactFlowProvider>
    </ServicesProvider>,
  )
  return { ...view, services }
}

function controls(): HTMLElement {
  return screen.getByRole('region', { name: 'Controls' })
}

/** The page shows the load-scenario action in the header and in the empty state; the first match wins. */
function loadScenarioButton(): HTMLElement {
  return screen.getAllByRole('button', { name: /Load demo scenario/ })[0] as HTMLElement
}

function timeline(): HTMLElement {
  return screen.getByRole('radiogroup', { name: 'Simulation timeline' })
}

function press(label: string): void {
  fireEvent.click(within(controls()).getByRole('button', { name: label }))
}

function choose(selectLabel: string, optionLabel: string): void {
  fireEvent.change(within(controls()).getByRole('combobox', { name: selectLabel }), { target: { value: optionValue(selectLabel, optionLabel) } })
}

function optionValue(selectLabel: string, optionLabel: string): string {
  const select = within(controls()).getByRole('combobox', { name: selectLabel }) as HTMLSelectElement
  const option = Array.from(select.options).find((candidate) => candidate.textContent === optionLabel)
  if (!option) throw new Error(`Option "${optionLabel}" not found in "${selectLabel}"`)
  return option.value
}

/** Steps the simulation through the UI until the run finishes (bounded). */
function stepUntilFinished(max = 60): void {
  for (let index = 0; index < max; index += 1) {
    const text = screen.getByRole('region', { name: 'Packet inspector' }).textContent ?? ''
    if (text.includes('Delivered') || text.includes('Dropped')) return
    const step = within(controls()).queryByRole('button', { name: 'Step' })
    if (!step || step.hasAttribute('disabled')) return
    act(() => fireEvent.click(step))
  }
}

describe('PacketSimulatorPage', () => {
  it('explains that an unconfigured network cannot send packets and offers the scenario', () => {
    const { services } = renderPage()
    expect(screen.getByText('This network cannot send packets yet')).toBeInTheDocument()
    fireEvent.click(loadScenarioButton())
    expect(services.topology.topology.devices).toHaveLength(6)
    expect(screen.getByRole('region', { name: 'Controls' })).toBeInTheDocument()
    expect(screen.getByRole('application', { name: 'Packet simulation canvas' })).toBeInTheDocument()
  })

  it('replaces an existing workspace only after a confirmation', () => {
    const { services } = renderPage()
    act(() => services.topology.loadDemo())
    fireEvent.click(loadScenarioButton())
    const dialog = screen.getByRole('dialog', { name: 'Replace the workspace with the configured demo network?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(services.topology.topology.devices[0]?.id).toBe('pc-1')

    fireEvent.click(loadScenarioButton())
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Load demo scenario' }))
    expect(services.topology.topology.devices.map((device) => device.config.interfaces.eth0?.ipv4Address)).toContain('192.168.1.10')
  })

  it('generates a packet from the selection and shows it in the inspector', () => {
    const { services } = renderPage()
    act(() => services.topology.loadPacketScenario())

    choose('Source device', 'PC-1 · 192.168.1.10')
    choose('Destination device', 'Server-1 · 192.168.2.10')
    expect(within(controls()).getByRole('button', { name: 'Start' })).toBeDisabled()
    expect(within(controls()).getByRole('button', { name: 'Step' })).toBeDisabled()
    expect(within(controls()).getByRole('button', { name: 'Clear' })).toBeDisabled()

    fireEvent.click(within(controls()).getByRole('button', { name: /Generate packet/ }))

    const inspector = screen.getByRole('region', { name: 'Packet inspector' })
    expect(within(inspector).getByText(/192\.168\.1\.10/)).toBeInTheDocument()
    expect(within(inspector).getByText(/192\.168\.2\.10/)).toBeInTheDocument()
    expect(within(inspector).getByText('64 of 64')).toBeInTheDocument()
    expect(within(inspector).getAllByText(/pending ARP/).length).toBeGreaterThan(0)
    expect(within(controls()).getByRole('button', { name: 'Start' })).toBeEnabled()
    expect(within(controls()).getByRole('button', { name: 'Step' })).toBeEnabled()
    expect(within(controls()).getByRole('button', { name: 'Clear' })).toBeEnabled()
  })

  it('walks the journey step by step through the timeline', () => {
    const { services } = renderPage()
    act(() => services.topology.loadPacketScenario())
    choose('Source device', 'PC-1 · 192.168.1.10')
    choose('Destination device', 'Server-1 · 192.168.2.10')
    fireEvent.click(within(controls()).getByRole('button', { name: /Generate packet/ }))

    press('Step')
    expect(within(timeline()).getAllByRole('radio')).toHaveLength(1)
    expect(within(timeline()).getByText('Packet created')).toBeInTheDocument()
    // The run is paused after a manual step, so it can be resumed.
    expect(within(controls()).getByRole('button', { name: 'Resume' })).toBeEnabled()

    press('Step')
    press('Step')
    press('Step')
    expect(within(timeline()).getAllByRole('radio').length).toBeGreaterThanOrEqual(4)
    expect(within(timeline()).getByText('Default gateway selected')).toBeInTheDocument()

    // The timeline selection follows the newest event and the OSI view marks its layer.
    fireEvent.click(within(timeline()).getAllByRole('radio')[0] as HTMLElement)
    expect(within(timeline()).getByRole('radio', { checked: true })).toHaveTextContent('Packet created')
    press('Step')
    expect(within(timeline()).getByRole('radio', { checked: true })).toHaveTextContent('Packet created')
    expect(screen.getByText('This step')).toBeInTheDocument()
  })

  it('delivers the packet and shows the real ARP and MAC tables', async () => {
    const { services } = renderPage()
    act(() => services.topology.loadPacketScenario())
    choose('Source device', 'PC-1 · 192.168.1.10')
    choose('Destination device', 'Server-1 · 192.168.2.10')
    fireEvent.click(within(controls()).getByRole('button', { name: /Generate packet/ }))
    press('Step')

    stepUntilFinished()

    const inspector = screen.getByRole('region', { name: 'Packet inspector' })
    await waitFor(() => expect(within(inspector).getByText('Delivered')).toBeInTheDocument())
    expect(screen.getByText('The packet was delivered.')).toBeInTheDocument()
    expect(within(inspector).getByText('63 of 64')).toBeInTheDocument()

    const tables = screen.getByRole('region', { name: 'Simulated tables' })
    // The server learned its gateway from the sender fields of the router's ARP request.
    expect(within(tables).getByText('192.168.2.1')).toBeInTheDocument()
    expect(within(tables).getByText('192.168.2.10')).toBeInTheDocument()
    expect(within(tables).getAllByText('ARP reply').length).toBeGreaterThan(0)
    expect(within(tables).getAllByText('MAC address tables').length).toBeGreaterThan(0)
    // The switch learned PC-1's port during the ARP request and the router's uplink during the reply.
    expect(tables.textContent).toContain('FastEthernet0/1')
    expect(tables.textContent).toContain('GigabitEthernet0/1')
  })

  it('reports a dropped packet with its reason when the route disappears', () => {
    const { services } = renderPage()
    act(() => services.topology.loadPacketScenario())
    act(() => services.topology.disconnect('con-router-1-gi0-1-server-1-eth0'))

    choose('Source device', 'PC-1 · 192.168.1.10')
    choose('Destination device', 'Server-1 · 192.168.2.10')
    fireEvent.click(within(controls()).getByRole('button', { name: /Generate packet/ }))
    press('Step')
    stepUntilFinished()

    expect(screen.getByText(/The packet was dropped/)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Packet inspector' })).toHaveTextContent('Dropped')
    expect(screen.getByRole('region', { name: 'Simulated tables' }).textContent).toContain('192.168.1.1')
  })

  it('pauses and restarts a running simulation', () => {
    const { services } = renderPage()
    act(() => services.topology.loadPacketScenario())
    choose('Source device', 'PC-1 · 192.168.1.10')
    choose('Destination device', 'Server-1 · 192.168.2.10')
    fireEvent.click(within(controls()).getByRole('button', { name: /Generate packet/ }))
    press('Start')
    expect(within(controls()).getByRole('button', { name: 'Pause' })).toBeEnabled()
    press('Pause')
    expect(within(controls()).getByRole('button', { name: 'Resume' })).toBeEnabled()

    // A paused run accepts manual steps and the timeline fills.
    press('Step')
    expect(timeline().querySelectorAll('li')).toHaveLength(1)

    // Restart starts a fresh run: the timeline empties until the packet moves again.
    press('Restart')
    expect(within(controls()).getByRole('button', { name: 'Pause' })).toBeEnabled()
    expect(screen.getByText('No simulation events yet')).toBeInTheDocument()
    press('Pause')
    press('Step')
    expect(timeline().querySelectorAll('li')).toHaveLength(1)
  })

  it('changes the playback speed', () => {
    const { services } = renderPage()
    act(() => services.topology.loadPacketScenario())
    fireEvent.click(within(controls()).getByRole('radio', { name: /Fast/ }))
    expect(services.simulator.getState().speed).toBe('fast')
    fireEvent.click(within(controls()).getByRole('radio', { name: /Slow/ }))
    expect(services.simulator.getState().speed).toBe('slow')
  })
})

describe('PacketSimulatorPage: firewall verdicts (Phase 5)', () => {
  it('delivers a permitted ping through the firewall and records the verdict', () => {
    const { services } = renderPage()
    act(() => services.topology.loadFirewallScenario())
    choose('Source device', 'PC-1 · 192.168.10.10')
    choose('Destination device', 'Server-1 · 192.168.20.10')
    fireEvent.click(within(controls()).getByRole('button', { name: /Generate packet/ }))
    press('Step')
    stepUntilFinished()

    const timelineList = timeline()
    expect(within(timelineList).getByText('Firewall rules checked')).toBeInTheDocument()
    expect(within(timelineList).getByText('Packet allowed')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Packet inspector' })).getByText('Delivered')).toBeInTheDocument()
    expect(screen.getByText('The packet was delivered.')).toBeInTheDocument()
    const logged = services.logs.getState().entries.filter((entry) => entry.source === 'firewall')
    expect(logged.some((entry) => entry.message.includes('Firewall Firewall-1 allowed ICMP'))).toBe(true)
  })

  it('blocks TCP at the firewall and reports the deciding rule', () => {
    const { services } = renderPage()
    act(() => services.topology.loadFirewallScenario())
    choose('Source device', 'PC-1 · 192.168.10.10')
    choose('Destination device', 'Server-1 · 192.168.20.10')
    choose('Protocol', 'TCP')
    fireEvent.click(within(controls()).getByRole('button', { name: /Generate packet/ }))
    press('Step')
    stepUntilFinished()

    const timelineList = timeline()
    expect(within(timelineList).getByText('Packet blocked')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Packet inspector' })).getByText('Dropped')).toBeInTheDocument()
    const droppedMessages = screen.getAllByText(/Firewall-1 blocked the packet/)
    expect(droppedMessages[0]?.textContent).toContain('Block TCP into the server zone')
    // The packet never reached the routing table.
    expect(within(timelineList).queryByText('Routing table checked')).not.toBeInTheDocument()
    const logged = services.logs.getState().entries.filter((entry) => entry.source === 'firewall')
    expect(logged.some((entry) => entry.level === 'warning' && entry.message.includes('Firewall Firewall-1 blocked TCP'))).toBe(true)
  })
})
