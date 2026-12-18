import type { ReactNode } from 'react'
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import { buildHash, type RouteId, ROUTES } from '../app/router'
import { createServices, type AppServices } from '../app/services'
import { ServicesProvider } from '../app/ServicesProvider'
import { AppShell } from '../components/layout/AppShell'
import { useCanvasOptions } from '../features/topology/useCanvasOptions'
import { createMemoryStorage, createSafeStorage } from '../lib/storage'
import { STORAGE_KEYS } from '../lib/storageKeys'

function renderApp(services: AppServices = createServices(createSafeStorage(createMemoryStorage))) {
  const view = render(
    <ServicesProvider services={services}>
      <AppShell />
    </ServicesProvider>,
  )
  return { ...view, services }
}

/** Changes the location hash the way a link or the browser history would. */
function goTo(id: RouteId): void {
  window.location.hash = buildHash(id)
  fireEvent(window, new HashChangeEvent('hashchange'))
}

function sectionLinks(): HTMLElement[] {
  const navigation = screen.getByRole('navigation', { name: 'Sections' })
  return within(navigation).getAllByRole('link')
}

function main(): HTMLElement {
  const element = screen.getByRole('main')
  return element
}

describe('application frame', () => {
  it('renders the eight sections in the sidebar and marks the current one', () => {
    renderApp()
    const links = sectionLinks()
    expect(links.map((link) => link.textContent)).toEqual([
      'Dashboard',
      'Network WorkspacePhase 2',
      'DevicesPhase 2',
      'Packet SimulatorPhase 4',
      'FirewallPhase 5',
      'Network MonitoringPhase 7',
      'CCNA LabsPhase 8',
      'Settings',
    ])
    expect(links.map((link) => link.getAttribute('href'))).toEqual(ROUTES.map((route) => buildHash(route.id)))

    const current = screen.getAllByRole('link', { current: 'page' })
    expect(current).toHaveLength(1)
    expect(current[0]).toHaveTextContent('Dashboard')
    expect(current[0]).toHaveAccessibleName('Dashboard')
  })

  it('moves the skip focus to the main content', () => {
    renderApp()
    fireEvent.click(screen.getByRole('button', { name: 'Skip to main content' }))
    expect(document.activeElement).toBe(main())
  })

  it('navigates through the sidebar and updates the page and the document title', async () => {
    renderApp()
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: /^Network Workspace/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Network Workspace' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Dashboard' })).not.toBeInTheDocument()
    expect(document.title).toBe('Network Workspace · NETSIM')
    expect(window.location.hash).toBe('#/workspace')
    expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent('Network Workspace')

    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    expect(document.title).toBe('Settings · NETSIM')
  })

  it('opens the route named by the address bar and replaces an unknown hash', () => {
    window.location.hash = '#/devices'
    renderApp()
    expect(screen.getByRole('heading', { level: 1, name: 'Device Catalog' })).toBeInTheDocument()

    window.location.hash = '#/does-not-exist'
    fireEvent(window, new HashChangeEvent('hashchange'))
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#/dashboard')
  })

  it('closes the navigation drawer when a section is chosen', async () => {
    renderApp()
    const drawer = screen.getByRole('complementary', { name: 'Main navigation' })
    expect(drawer.className).toContain('-translate-x-full')

    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(drawer.className).toContain('translate-x-0')
    expect(drawer.className).not.toContain('-translate-x-full')

    fireEvent.click(screen.getByRole('button', { name: 'Close menu' }))
    expect(drawer.className).toContain('-translate-x-full')

    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    fireEvent.click(screen.getByRole('link', { name: /^Devices/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Device Catalog' })).toBeInTheDocument()
    expect(drawer.className).toContain('-translate-x-full')
  })

  it('closes the drawer with the Escape key', () => {
    renderApp()
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    const drawer = screen.getByRole('complementary', { name: 'Main navigation' })
    expect(document.body.style.overflow).toBe('hidden')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(drawer.className).toContain('-translate-x-full')
    expect(document.body.style.overflow).toBe('')
  })

  it('renders with the services of the real browser storage', () => {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify({ version: 1, value: { theme: 'light' } }))
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument()
    expect(document.documentElement).not.toHaveClass('dark')
  })
})

describe('dashboard', () => {
  it('shows statistics computed from the sample workspace and labels the illustrative ones', () => {
    renderApp()
    const statistics = screen.getByRole('region', { name: 'Workspace statistics' })
    const card = (label: string) => within(statistics).getByText(label).parentElement!.parentElement!

    expect(within(card('Devices')).getByText('6')).toBeInTheDocument()
    expect(card('Devices')).toHaveTextContent('6 online, from the sample workspace')
    expect(within(card('Connections')).getByText('5')).toBeInTheDocument()
    expect(card('Connections')).toHaveTextContent('5 links up, from the sample workspace')
    expect(within(card('Packets transmitted')).getByText('1,284')).toBeInTheDocument()
    expect(within(card('Packets transmitted')).getByText('Sample')).toBeInTheDocument()
    expect(within(card('Packets dropped')).getByText('17')).toBeInTheDocument()
    expect(within(card('Packets dropped')).getByText('Sample')).toBeInTheDocument()
    expect(card('Packets dropped')).toHaveTextContent('1.3% of transmitted packets. Illustrative value.')
    // Two markers on the packet cards and one in the explanatory footnote.
    expect(within(statistics).getAllByText('Sample')).toHaveLength(3)
    expect(statistics).toHaveTextContent('Values marked Sample are illustrative')
  })

  it('draws the sample network on the canvas', () => {
    renderApp()
    const canvas = screen.getByRole('application', { name: 'Preview of the sample network' })
    const nodes = canvas.querySelectorAll('[data-device-id]')
    expect(Array.from(nodes).map((node) => node.getAttribute('data-device-id'))).toEqual([
      'pc-1',
      'pc-2',
      'pc-3',
      'switch-1',
      'router-1',
      'server-1',
    ])
    // Links are drawn by React Flow once it has measured the nodes, which needs a real layout engine.
    // Their construction is covered by the toFlowElements unit test.
    expect(canvas.querySelectorAll('.react-flow__background')).toHaveLength(1)
    expect(canvas.querySelectorAll('.react-flow__minimap')).toHaveLength(1)
    expect(canvas.querySelector('[aria-label="Legend"]')).not.toBeNull()
  })

  it('lists recorded activity and switches to the sample events', () => {
    const { services } = renderApp()
    act(() => {
      services.logs.append({ channel: 'activity', level: 'info', source: 'test', message: 'Exported 3 log entries.' })
    })
    const activity = screen.getByRole('region', { name: 'Activity' })
    expect(within(activity).getByText('NETSIM 0.1.0 started.')).toBeInTheDocument()
    expect(within(activity).getByText('Exported 3 log entries.')).toBeInTheDocument()
    expect(within(activity).queryByText('PC-1 sends an ARP request')).not.toBeInTheDocument()

    fireEvent.click(within(activity).getByRole('radio', { name: 'Sample' }))
    expect(within(activity).getByText('PC-1 sends an ARP request')).toBeInTheDocument()
    expect(within(activity).queryByText('NETSIM 0.1.0 started.')).not.toBeInTheDocument()
    expect(within(activity).getAllByRole('listitem')).toHaveLength(8)
  })

  it('shows the application status', () => {
    renderApp()
    const status = screen.getByRole('region', { name: 'Application status' })
    expect(status).toHaveTextContent('NETSIM 0.1.0')
    expect(status).toHaveTextContent('Development')
    expect(status).toHaveTextContent('Phase 1 of 8')
    expect(status).toHaveTextContent('Not available yet')
    expect(status).toHaveTextContent('packet simulation arrives in Phase 4.')
  })
})

describe('network workspace', () => {
  it('opens as an editable, empty workspace with its toolbox, canvas, inspector and activity panel', async () => {
    renderApp()
    fireEvent.click(screen.getByRole('link', { name: /^Network Workspace/ }))
    await screen.findByRole('heading', { level: 1, name: 'Network Workspace' })

    expect(screen.getByRole('toolbar', { name: 'Workspace toolbar' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Devices' })).toBeInTheDocument()
    expect(screen.getByRole('application', { name: 'Network topology editor' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Inspector' })).toHaveTextContent('Nothing selected')
    expect(screen.getByRole('region', { name: 'Activity' })).toBeInTheDocument()
    expect(screen.getByText('Empty workspace')).toBeInTheDocument()
  })
})

describe('device catalog', () => {
  it('lists every device with its ports', () => {
    renderApp()
    goTo('devices')
    const headings = within(main()).getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
    expect(headings).toEqual([
      'PC',
      'Laptop',
      'Server',
      'Printer',
      'Router',
      'Layer 2 Switch',
      'Layer 3 Switch',
      'Firewall',
      'Wireless Access Point',
    ])
    expect(main()).toHaveTextContent('FastEthernet0/1–0/8 · 100 Mb/s')
    expect(main()).toHaveTextContent('GigabitEthernet0/0')
    expect(main()).toHaveTextContent('Wireless0')
  })

  it('filters by category and by search text', () => {
    renderApp()
    goTo('devices')
    fireEvent.click(screen.getByRole('radio', { name: 'End devices' }))
    expect(within(main()).getAllByRole('heading', { level: 2 })).toHaveLength(4)
    expect(screen.queryByRole('heading', { level: 2, name: 'Router' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Network devices' }))
    expect(within(main()).getAllByRole('heading', { level: 2 })).toHaveLength(5)

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search devices' }), { target: { value: 'wireless' } })
    expect(within(main()).getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Wireless Access Point',
    ])

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search devices' }), { target: { value: 'zzz' } })
    expect(screen.getByText('No device matches your filters')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(within(main()).getAllByRole('heading', { level: 2 })).toHaveLength(9)
    expect(screen.getByRole('searchbox', { name: 'Search devices' })).toHaveValue('')
  })
})

describe('network monitoring', () => {
  function seed(services: AppServices): void {
    services.logs.append({ channel: 'activity', level: 'info', source: 'theme', message: 'Theme changed to Light.' })
    services.logs.append({ channel: 'system', level: 'warning', source: 'storage', message: 'Local storage is unavailable.' })
  }

  it('lists the logs newest first with channel, level, source and message', () => {
    const services = createServices(createSafeStorage(createMemoryStorage))
    seed(services)
    renderApp(services)
    goTo('monitoring')

    const rows = within(main()).getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
      [expect.stringMatching(/^\w{3} \d{1,2}, \d{4} \d{2}:\d{2}:\d{2}$/), 'System', 'warning', 'storage', 'Local storage is unavailable.'],
      [expect.stringMatching(/^\w{3} \d{1,2}, \d{4} \d{2}:\d{2}:\d{2}$/), 'Activity', 'info', 'theme', 'Theme changed to Light.'],
      [expect.stringMatching(/^\w{3} \d{1,2}, \d{4} \d{2}:\d{2}:\d{2}$/), 'System', 'info', 'app', 'NETSIM 0.1.0 started.development build, local storage available.'],
    ])
    expect(screen.getByRole('radio', { name: 'All (3)' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Activity (1)' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'System (2)' })).toBeInTheDocument()
  })

  it('filters by channel, by level and by search text', () => {
    const services = createServices(createSafeStorage(createMemoryStorage))
    seed(services)
    renderApp(services)
    goTo('monitoring')

    fireEvent.click(screen.getByRole('radio', { name: 'System (2)' }))
    expect(within(main()).getAllByRole('row')).toHaveLength(3)
    expect(screen.queryByText('Theme changed to Light.')).not.toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Log level' }), { target: { value: 'warning' } })
    expect(within(main()).getAllByRole('row')).toHaveLength(2)
    expect(screen.getByText('Local storage is unavailable.')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Log level' }), { target: { value: 'all' } })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search logs' }), { target: { value: 'started' } })
    expect(within(main()).getAllByRole('row')).toHaveLength(2)
    expect(screen.getByText('NETSIM 0.1.0 started.')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search logs' }), { target: { value: 'no such entry' } })
    expect(screen.getByText('No log entries match the filters')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export JSON' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
    expect(within(main()).getAllByRole('row')).toHaveLength(4)
  })

  it('clears the logs after a confirmation', () => {
    renderApp()
    goTo('monitoring')
    expect(screen.getByText('NETSIM 0.1.0 started.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear logs' }))
    const dialog = screen.getByRole('dialog', { name: 'Clear logs?' })
    expect(dialog).toHaveTextContent('This cannot be undone.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('NETSIM 0.1.0 started.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear logs' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear logs' }))
    expect(screen.queryByText('NETSIM 0.1.0 started.')).not.toBeInTheDocument()
    expect(screen.getByText('Cleared the activity and the system log.')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'All (1)' })).toBeInTheDocument()
  })

  it('exports the filtered entries as JSON and records the export', async () => {
    const createObjectURL = vi.fn(() => 'blob:netsim-test')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: createObjectURL })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: revokeObjectURL })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const { services } = renderApp()
    goTo('monitoring')

    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }))
    const [blob] = createObjectURL.mock.calls[0] as unknown as [Blob]
    const document = JSON.parse(await blob.text()) as { count: number; entries: { message: string }[] }
    expect(document.count).toBe(1)
    expect(document.entries[0]?.message).toBe('NETSIM 0.1.0 started.')
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:netsim-test')

    expect(services.logs.getEntries({ channel: 'activity' })[0]?.message).toBe('Exported 1 log entries as JSON.')
    expect(screen.getByRole('button', { name: 'Export CSV' })).not.toBeDisabled()
  })
})

describe('settings', () => {
  it('switches the theme and persists the choice', () => {
    const { services } = renderApp()
    expect(document.documentElement).toHaveClass('dark')

    fireEvent.click(screen.getByRole('button', { name: 'Switch to the light theme' }))
    expect(document.documentElement).not.toHaveClass('dark')
    expect(services.settings.getState().theme).toBe('light')
    expect(services.storage.get(STORAGE_KEYS.settings, null, (raw) => raw)).toMatchObject({
      version: 1,
      value: { theme: 'light' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Switch to the dark theme' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(services.settings.getState().theme).toBe('dark')
  })

  it('follows the operating system while the theme is set to system', () => {
    const listeners = new Set<(event: { matches: boolean }) => void>()
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: (_: string, listener: (event: { matches: boolean }) => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: (event: { matches: boolean }) => void) => listeners.delete(listener),
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia

    renderApp()
    goTo('settings')
    fireEvent.click(screen.getByRole('radio', { name: 'System' }))
    expect(document.documentElement).not.toHaveClass('dark')

    listeners.forEach((listener) => listener({ matches: true }))
    expect(document.documentElement).toHaveClass('dark')
  })

  it('changes the workspace options and the reduced-motion preference', () => {
    const { services } = renderApp()
    goTo('settings')

    fireEvent.click(screen.getByRole('switch', { name: 'Show grid' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Animate connections' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Reduce motion' }))
    expect(services.settings.getState()).toMatchObject({ showGrid: false, animateConnections: false, reduceMotion: true })
    expect(document.documentElement).toHaveAttribute('data-reduce-motion', 'true')
    expect(screen.getByRole('switch', { name: 'Show grid' })).toHaveAttribute('aria-checked', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Switch to the light theme' }))
    goTo('workspace')
    const canvas = screen.getByRole('application', { name: 'Network topology editor' })
    expect(canvas.querySelectorAll('.react-flow__background')).toHaveLength(0)
  })

  it('derives the canvas options from the settings', () => {
    const services = createServices(createSafeStorage(createMemoryStorage))
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ServicesProvider services={services}>{children}</ServicesProvider>
    )
    const { result } = renderHook(() => useCanvasOptions(), { wrapper })
    expect(result.current).toEqual({ showGrid: true, showMiniMap: true, animate: true })

    act(() => services.settings.update({ animateConnections: false }))
    expect(result.current).toEqual({ showGrid: true, showMiniMap: true, animate: false })

    act(() => services.settings.update({ animateConnections: true, reduceMotion: true, showGrid: false, showMiniMap: false }))
    expect(result.current).toEqual({ showGrid: false, showMiniMap: false, animate: false })
  })

  it('changes the log retention and shows the stored entry counts', () => {
    const { services } = renderApp()
    goTo('settings')

    fireEvent.change(screen.getByRole('combobox', { name: 'Entries kept per log' }), { target: { value: '500' } })
    expect(services.settings.getState().logRetention).toBe(500)
    expect(services.logs.getState().retention).toBe(500)
    expect(screen.getByRole('region', { name: 'Logs' })).toHaveTextContent('0 in the activity log and 1 in the system log')
    expect(screen.getByRole('button', { name: 'Clear system log' })).not.toBeDisabled()
    expect(screen.getByRole('button', { name: 'Clear activity log' })).toBeDisabled()
  })

  it('clears one log after a confirmation', () => {
    const { services } = renderApp()
    goTo('settings')

    fireEvent.click(screen.getByRole('button', { name: 'Clear system log' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear log' }))
    expect(services.logs.getEntries().map((entry) => entry.message)).toEqual(['Cleared the system log.'])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('resets the settings to the defaults and keeps the logs', () => {
    const { services } = renderApp()
    goTo('settings')
    fireEvent.click(screen.getByRole('switch', { name: 'Show mini-map' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Light' }))
    expect(services.settings.getState()).toMatchObject({ showMiniMap: false, theme: 'light' })

    fireEvent.click(screen.getByRole('button', { name: 'Reset settings' }))
    const dialog = screen.getByRole('dialog', { name: 'Reset all settings?' })
    expect(dialog).toHaveTextContent('The log entries are not removed.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset settings' }))

    expect(services.settings.getState()).toMatchObject({ showMiniMap: true, theme: 'dark' })
    expect(services.logs.getEntries({ channel: 'system' }).map((entry) => entry.message)).toContain(
      'Settings were reset to the defaults.',
    )
  })
})

describe('sections of later phases', () => {
  it.each([
    ['simulator', 'Packet Simulator', 4],
    ['firewall', 'Firewall', 5],
    ['labs', 'CCNA Labs', 8],
  ] as const)('describes %s as planned for Phase %i without any control', (id, title, phase) => {
    renderApp()
    goTo(id)
    const page = main()
    expect(within(page).getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(within(page).getByText(`Planned, Phase ${phase}`)).toBeInTheDocument()
    expect(within(page).getByText('This section is not available yet')).toBeInTheDocument()
    expect(within(page).queryByRole('button')).not.toBeInTheDocument()
    expect(within(page).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(within(page).getByRole('heading', { level: 2, name: 'Planned capabilities' })).toBeInTheDocument()
    expect(within(page).getByRole('heading', { level: 2, name: 'Available now' })).toBeInTheDocument()
  })

  it('lists the eleven planned labs', () => {
    renderApp()
    goTo('labs')
    const rows = within(main()).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(11)
    expect(rows[0]).toHaveTextContent('Basic LAN setup')
    expect(rows[10]).toHaveTextContent('Troubleshooting network connectivity')
  })

  it('links from a planned page to a working section', async () => {
    renderApp()
    goTo('simulator')
    fireEvent.click(within(main()).getByRole('link', { name: /Device Catalog/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Device Catalog' })).toBeInTheDocument()
  })
})

describe('persistence across sessions', () => {
  it('restores the settings and the logs after a reload', async () => {
    const backing = createMemoryStorage()
    const storage = createSafeStorage(() => backing)
    const first = renderApp(createServices(storage))
    goTo('settings')
    fireEvent.click(screen.getByRole('radio', { name: 'Light' }))
    first.unmount()

    const second = renderApp(createServices(storage))
    await waitFor(() => expect(second.services.settings.getState().theme).toBe('light'))
    expect(document.documentElement).not.toHaveClass('dark')
    goTo('monitoring')
    expect(screen.getByText('Theme changed to Light.')).toBeInTheDocument()
    expect(screen.getAllByText('NETSIM 0.1.0 started.')).toHaveLength(2)
    second.unmount()
  })
})
