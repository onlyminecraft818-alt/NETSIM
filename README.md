# NETSIM — Network Infrastructure & Packet Simulator

NETSIM is a browser-based educational network simulator in the spirit of Cisco Packet Tracer. It is built as eight phases. This repository contains **Phase 1: the foundation** — the application frame, the dashboard, a read-only preview of the topology canvas, the logs, the settings and the engine modules that later phases build on.

There is no backend. Everything runs in the browser, and the settings and the logs are kept in the local storage of the browser.

## Status

| Phase | Section | State in this build |
| --- | --- | --- |
| 1 | Dashboard, Settings, application frame | Available |
| 2 | Network Workspace, Devices | Preview: the sample network can be panned, zoomed and fitted; devices cannot be moved or connected yet |
| 3 | Device configuration | Not started |
| 4 | Packet Simulator | Not started (planned page) |
| 5 | Firewall | Not started (planned page) |
| 6 | Switching and routing features (VLANs, trunk ports, static routes) | Not started |
| 7 | Network Monitoring | Logs are available; packet statistics arrive in Phase 7 |
| 8 | CCNA Labs | Not started (planned page) |

The table names the phase in which each section is completed, as the sidebar of the application shows it. The Device Catalog also names the phase that adds each device capability, for example IPv4 addresses in Phase 3 and VLANs with inter-VLAN routing in Phase 6.

### What works in Phase 1

- **Navigation** between the eight sections, with the current section marked, a menu drawer on phones and a skip link for the keyboard.
- **Dashboard** with the device and connection counts of the sample network, two packet counters that are clearly marked as sample values, a preview of the sample network, the latest activity and facts about the installation.
- **Network Workspace** with the sample network on a canvas: pan, zoom, fit to view and a mini-map on large canvases. The canvas is read-only until Phase 2.
- **Devices** with the device catalog: search and category filter, ports and the options later phases add.
- **Network Monitoring** with the activity and system logs: search, filters, export as JSON or CSV, clearing with a confirmation.
- **Settings** for the theme (dark, light or system), reduced motion, the grid, the mini-map, animated connections and the number of log entries kept. Settings can be reset.
- **Logs** record the actions of the application, such as a theme change, an export or clearing the logs, and survive a reload.
- **Theme**: a dark theme by default, a light theme, and a reduced-motion mode that also follows the system setting.

### What does not work yet

- Devices cannot be added, moved, deleted or connected. The workspace shows the sample network only.
- There is no simulation engine: no packets, no device configuration, no firewall, no labs. The pages of these phases explain what is planned.
- The packet counters on the dashboard are sample values, not measurements.

## Requirements

- Node.js `^20.19.0` or `>=22.12.0` (the requirement of Vite 8) with npm
- Developed and tested with Node.js 24.23.0 and npm 11.21.3

## Run

```bash
npm install
npm run dev        # development server, http://localhost:5173
```

```bash
npm run build      # type-checks and builds the production files into dist/
npm run preview    # serves the production build, http://localhost:4173
```

```bash
npm test           # runs the test suite once
npm run test:watch # runs the tests when a file changes
npm run lint       # oxlint
```

`npm ci` installs exactly the versions in `package-lock.json`.

## Technology

| Package | Version | Use |
| --- | --- | --- |
| React, React DOM | 19.3 | User interface |
| TypeScript | 7.1 | Static types, strict mode |
| Vite | 8.4 | Development server and production build |
| Tailwind CSS | 4.3 | Styling with design tokens |
| Lucide React | 1.94 | Icons |
| @xyflow/react (React Flow) | 13.1 | Topology canvas |
| Vitest, Testing Library, jsdom | 5.1 | Tests |
| oxlint | 1.98 | Linter |

There is no state-management library, no router library and no HTTP client: the state layer, the routing and the storage are small modules of the project (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)).

## Project structure

```
netsim/
├── index.html
├── package.json
├── vite.config.ts
├── src/
│   ├── main.tsx, App.tsx          Start of the application
│   ├── index.css                  Design tokens, themes, base styles
│   ├── engine/                    Model and rules, independent of React
│   │   ├── types/                 Device, interface, connection, topology, log
│   │   ├── catalog/               Device catalog (types, ports, capabilities)
│   │   └── topology/              Sample network, selectors, validation
│   ├── features/                  State and logic of one area each
│   │   ├── settings/              Settings store, theme
│   │   ├── logs/                  Log store, logger, export, sample events
│   │   ├── topology/              Canvas adapter, fit rules, canvas options
│   │   ├── stats/                 Sample traffic values
│   │   └── labs/                  Catalog of the planned labs
│   ├── app/                       Composition: routes, services, pages
│   ├── components/                Reusable interface parts
│   │   ├── ui/                    Button, Card, Badge, Toggle, Select, ...
│   │   ├── layout/                Sidebar, top bar, application shell
│   │   ├── topology/              Canvas and device node
│   │   ├── logs/, devices/, app/  Log list, device icon, application status
│   │   └── pages/                 Page templates
│   ├── lib/                       Store, storage, formatting, ids
│   ├── pages/                     The eight pages
│   └── test/                      Test setup
└── docs/
    └── ARCHITECTURE.md
```

## Data kept in the browser

| Key | Content |
| --- | --- |
| `netsim.settings.v1` | Theme, reduced motion, grid, mini-map, animated connections, log retention |
| `netsim.logs.v1` | Activity log and system log |

Both values are stored with a version number. Unknown or damaged values are discarded and replaced by the defaults. If the browser blocks local storage (private mode, a restricted policy), NETSIM keeps the settings and the logs for the session only and shows this in the top bar. "Reset settings" on the Settings page restores the defaults and keeps the logs.

## Tests

The test suite has 160 tests in 12 files:

- `src/engine/` — device catalog, topology rules and validation
- `src/features/` — settings store, log store and export, canvas adapter and fit rules
- `src/lib/` — store, storage, formatting
- `src/app/` — routes, services
- `src/__tests__/app.test.tsx` — the application frame and the pages, rendered with Testing Library
- `src/__tests__/themeBootstrap.test.ts` — the inline script of `index.html` that applies the saved theme, executed against the local storage

```bash
npm test
```

## Design

The interface uses a dark navy and charcoal palette with restrained cyan and blue accents. Colours, spacing and typography come from the design tokens in `src/index.css` (`--ns-*`), and the light theme replaces the same tokens. Text reaches a contrast of at least 4.5:1 on its background in both themes. The layout adapts to phones, tablets and desktops; the sidebar becomes a drawer below 1024 px.

## Known limitations

- On a phone the canvas is about 300 px wide, so the fitted devices are small. Pinch or the zoom buttons enlarge them.
- The mini-map is shown only on canvases of at least 560 × 600 px, which is the Network Workspace on a desktop. The dashboard preview and phone canvases show the diagram only.
- Links are straight lines between the devices. Routing of links around devices arrives with the editor in Phase 2.
- The production build prints a notice from the bundler about the `use no memo` directive of `react-compiler-runtime`, a package that React Flow depends on. The notice does not affect the build or the application.

## Roadmap

NETSIM is built in eight phases, and this build completes Phase 1. The phases below are described with the capabilities the application itself names for them.

1. **Foundation** — application frame, dashboard, settings, logs and the engine model *(this build)*
2. **Network Workspace and Devices** — drag and drop, connections, undo and redo, saving of topologies; wireless connections
3. **Device configuration** — IPv4 addresses, subnet mask and default gateway, interface status, routing table
4. **Packet Simulator** — simulated traffic between two devices, followed hop by hop with every address and decision explained
5. **Firewall** — allow and block rules with a priority, evaluated for every simulated packet
6. **Switching and routing features** — VLANs, access and trunk ports, inter-VLAN routing, static routes
7. **Network Monitoring** — packet statistics, traffic history and firewall logs
8. **CCNA Labs** — guided labs from basic LAN setup to troubleshooting
