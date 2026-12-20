import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FirewallPage } from './FirewallPage'
import { ServicesProvider } from '../app/ServicesProvider'
import { createServices, type AppServices } from '../app/services'
import { createMemoryStorage, createSafeStorage } from '../lib/storage'
import { filterEntries } from '../features/logs/logStore'

function renderPage(services: AppServices = createServices(createSafeStorage(createMemoryStorage), { recordStartup: false })) {
  const view = render(
    <ServicesProvider services={services}>
      <FirewallPage />
    </ServicesProvider>,
  )
  return { ...view, services }
}

function editor(): HTMLElement {
  return screen.getByRole('form', { name: 'Firewall rules of Firewall-1' })
}

describe('FirewallPage', () => {
  it('explains that a firewall-free network cannot filter and offers the scenario', () => {
    const { services } = renderPage()
    expect(screen.getByText('This network has no firewall yet')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /Load demo scenario/ })[0] as HTMLElement)
    expect(services.topology.topology.devices.map((device) => device.id)).toContain('firewall-1')
    expect(screen.getByRole('form', { name: 'Firewall rules of Firewall-1' })).toBeInTheDocument()
  })

  it('replaces an existing workspace only after a confirmation', () => {
    const { services } = renderPage()
    act(() => services.topology.loadDemo())
    fireEvent.click(screen.getAllByRole('button', { name: /Load demo scenario/ })[0] as HTMLElement)
    const dialog = screen.getByRole('dialog', { name: 'Replace the workspace with the firewall demo scenario?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(services.topology.topology.devices.some((device) => device.type === 'firewall')).toBe(false)

    fireEvent.click(screen.getAllByRole('button', { name: /Load demo scenario/ })[0] as HTMLElement)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Load demo scenario' }))
    expect(services.topology.topology.devices.some((device) => device.id === 'firewall-1')).toBe(true)
  })

  it('shows the scenario rules and their default policy', () => {
    const { services } = renderPage()
    act(() => services.topology.loadFirewallScenario())
    const rules = within(editor()).getByRole('list', { name: 'Ordered rule list' })
    expect(within(rules).getAllByRole('listitem')).toHaveLength(2)
    expect(within(rules).getByLabelText('Rule 1 description')).toHaveValue('Permit pings between the zones')
    expect(within(rules).getByLabelText('Rule 2 description')).toHaveValue('Block TCP into the server zone')
    expect(services.topology.topology.devices.find((device) => device.id === 'firewall-1')?.config.firewall?.defaultAction).toBe('allow')
  })

  it('adds a rule, saves the list and records the change in the log', () => {
    const { services } = renderPage()
    act(() => services.topology.loadFirewallScenario())
    fireEvent.click(within(editor()).getByRole('button', { name: /Add rule/ }))
    const rules = within(editor()).getByRole('list', { name: 'Ordered rule list' })
    expect(within(rules).getAllByRole('listitem')).toHaveLength(3)

    const third = within(rules).getAllByRole('listitem')[2] as HTMLElement
    fireEvent.change(within(third).getByLabelText('Rule 3 source network'), { target: { value: '192.168.10.0/24' } })
    fireEvent.change(within(third).getByLabelText('Rule 3 destination network'), { target: { value: '192.168.20.0/24' } })
    fireEvent.change(within(third).getByLabelText('Rule 3 description'), { target: { value: 'Keep the zones apart' } })

    fireEvent.click(within(editor()).getByRole('button', { name: /Save rules/ }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    const saved = services.topology.topology.devices.find((device) => device.id === 'firewall-1')?.config.firewall?.rules
    expect(saved).toHaveLength(3)
    expect(saved?.at(-1)).toMatchObject({ action: 'allow', sourceNetwork: '192.168.10.0/24', destinationNetwork: '192.168.20.0/24', description: 'Keep the zones apart' })
    expect(services.logs.getState().entries.at(-1)).toMatchObject({ level: 'success', message: 'Saved firewall rules for Firewall-1.', detail: expect.stringContaining('3 rules') })
  })

  it('rejects an invalid network with a message instead of saving', () => {
    const { services } = renderPage()
    act(() => services.topology.loadFirewallScenario())
    fireEvent.click(within(editor()).getByRole('button', { name: /Add rule/ }))
    const rules = within(editor()).getByRole('list', { name: 'Ordered rule list' })
    const third = within(rules).getAllByRole('listitem')[2] as HTMLElement
    fireEvent.change(within(third).getByLabelText('Rule 3 source network'), { target: { value: '192.168.1.999' } })
    fireEvent.click(within(editor()).getByRole('button', { name: /Save rules/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('not valid CIDR or IPv4')
    expect(services.topology.topology.devices.find((device) => device.id === 'firewall-1')?.config.firewall?.rules).toHaveLength(2)
  })

  it('reorders and disables rules before saving', () => {
    const { services } = renderPage()
    act(() => services.topology.loadFirewallScenario())
    const rules = within(editor()).getByRole('list', { name: 'Ordered rule list' })
    const second = within(rules).getAllByRole('listitem')[1] as HTMLElement
    fireEvent.click(within(second).getByRole('button', { name: 'Disable rule 2' }))
    fireEvent.click(within(second).getByRole('button', { name: 'Move rule 2 up' }))
    fireEvent.click(within(editor()).getByRole('button', { name: /Save rules/ }))
    const saved = services.topology.topology.devices.find((device) => device.id === 'firewall-1')?.config.firewall?.rules
    expect(saved?.[0]?.description).toBe('Block TCP into the server zone')
    expect(saved?.[0]?.enabled).toBe(false)
    expect(saved?.[1]?.description).toBe('Permit pings between the zones')
  })

  it('lists the firewall verdicts the simulator has recorded', () => {
    const { services } = renderPage()
    act(() => services.topology.loadFirewallScenario())
    expect(screen.getByText('No firewall decisions yet')).toBeInTheDocument()

    // Produce a real verdict by running a TCP packet through the firewall.
    const { simulator } = services
    act(() => simulator.generate(services.topology.topology, { sourceDeviceId: 'pc-1', destinationDeviceId: 'server-1', protocol: 'tcp' }))
    for (let index = 0; index < 60 && simulator.getState().status !== 'finished'; index += 1) {
      act(() => simulator.stepForward(services.topology.topology))
    }
    expect(simulator.getState().outcome).toMatchObject({ kind: 'dropped', reason: 'firewall-blocked' })

    const decisions = screen.getByRole('region', { name: 'Recent firewall decisions' })
    expect(within(decisions).getByText(/Firewall Firewall-1 blocked TCP 192\.168\.10\.10 → 192\.168\.20\.10\./)).toBeInTheDocument()
    const logged = filterEntries(services.logs.getState().entries, { source: 'firewall' })
    expect(logged.length).toBeGreaterThan(0)
    expect(logged.at(-1)?.detail).toContain('Block TCP into the server zone')
  })
})
