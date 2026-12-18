# Architecture of NETSIM

This document describes how the Phase 1 code base is organised, which module may depend on which, and why the main decisions were made. It is meant for the developer who continues with Phase 2.

## Goals

- **The simulation engine is independent of React.** Everything that models networks lives in `src/engine/` as plain TypeScript without imports from React. Later phases can therefore test the engine with plain unit tests and reuse it outside the canvas.
- **State lives outside the components.** Settings and logs are held in small observable stores. Components subscribe to them with one hook, and the engine of later phases can read the same state without going through a component.
- **No backend, no hidden services.** The application is a set of static files. The only persistence is the local storage of the browser.
- **Few dependencies.** Routing, state and storage are small modules of the project (about 370 lines together) instead of external packages.
- **Nothing pretends to work.** A control either does what it says or it is not rendered. Sections of later phases explain what is planned and contain no controls.

## Layers

Dependencies point downwards only. A lower layer never imports from a higher one.

```
pages/, components/        React components: the interface
        │
app/                       Composition: routes, services, page registry, hooks that tie the interface to the state
        │
features/                  State and logic of one area each: settings, logs, topology canvas, labs, statistics
        │
engine/                    Model and rules of the network: types, device catalog, topology, validation
        │
lib/                       Building blocks without a domain: store, storage, formatting, ids
```

| Folder | Contents | May import from |
| --- | --- | --- |
| `src/lib` | `createStore`, `useStoreState`, `createSafeStorage`, formatting, ids, `cx` | nothing in `src` |
| `src/engine` | types (`Device`, `DeviceInterface`, `Connection`, `Topology`, `LogEntry`), the device catalog, the sample network, selectors, `validateTopology` | `src/lib`, its own modules |
| `src/features` | `SettingsStore`, `LogStore`, logger and export, canvas adapter and fit rules, lab catalog, sample statistics | `src/lib`, `src/engine` |
| `src/app` | route table and hash routing, `createServices`, `ServicesProvider`, page registry, document title | all of the above |
| `src/components` | reusable interface parts; `components/ui` has no domain knowledge | all of the above |
| `src/pages` | the eight pages | all of the above |

The engine does not import React Flow. The canvas receives a `Topology` and converts it into nodes and edges in `src/features/topology/flowAdapter.ts`; the engine stays unaware of how it is drawn.

## Engine (`src/engine`)

- **`types/`** defines the model. A `Device` has a type, a position on the canvas, a status, its network interfaces and a configuration. A `Connection` joins two interfaces of two devices. A `Topology` is a list of devices and a list of connections.
- **`catalog/deviceCatalog.ts`** describes every device type NETSIM can place: its category (end device or network device), a summary, its role, its capabilities and a template of its interfaces. `createDeviceInterfaces` builds the interfaces of a concrete device from the template.
- **`topology/sampleTopology.ts`** builds the sample network (three PCs, one Layer 2 switch, one router, one server). `createSampleTopology()` returns a fresh copy on every call, so no page can change the copy of another page.
- **`topology/selectors.ts`** answers questions about a topology without changing it: find a device or an interface, count devices by status, list the connections of a device, describe an endpoint.
- **`topology/validateTopology.ts`** reports issues of a topology, for example an interface that is used twice. It is ready for the editor of Phase 2.

## State (`src/features`)

### Observable store (`src/lib/store.ts`)

`createStore<T>(initial)` keeps a value and a list of listeners. `getState()` reads the value, `subscribe(listener)` registers a listener and returns a function that removes it, `setState(next)` replaces the value and notifies the listeners when the value changed. `ReadableStore<T>` exposes only `getState` and `subscribe`, so a component can be given read access without the right to write.

`useStoreState(store)` (in `src/lib/useStore.ts`) connects a store to React with `useSyncExternalStore`: the component re-renders when the value of the store changes.

### Services (`src/app/services.ts`)

`createServices(storage)` creates the long-lived objects of the application once:

| Service | Type | Purpose |
| --- | --- | --- |
| `storage` | `SafeStorage` | Access to the local storage that never throws |
| `settings` | `SettingsStore` | Theme, motion and canvas options, log retention |
| `logs` | `LogStore` | Activity log and system log |

`createServices` also connects the services to each other: a change of the log retention is passed to the log store, and a change of the theme is written to the activity log. It records the start of the application in the system log and a warning when the local storage is unavailable.

`ServicesProvider` provides the services through a React context; `useServices()` returns them. Tests create their own services with an in-memory storage and pass them to the provider, so no test depends on the local storage of the machine that runs it.

### Settings (`src/features/settings/settingsStore.ts`)

`SettingsStore` keeps an `AppSettings` object: `theme` (`dark`, `light` or `system`), `reduceMotion`, `showGrid`, `showMiniMap`, `animateConnections` and `logRetention`. `update(patch)` changes some values, `reset()` restores the defaults. Every change is validated with `sanitizeSettings` and written to the local storage key `netsim.settings.v1` in the form `{ version: 1, value }`. A stored value with another version, or a value that does not pass the validation, is replaced by the defaults.

`theme.ts` resolves the `system` preference with `matchMedia`, watches the operating system for changes and applies the result as a `dark` class on the `<html>` element. All colours are design tokens in `src/index.css`; the `.dark` rule replaces their values, so components never contain a theme condition. A small inline script in `index.html` reads the settings key and sets the class before the application loads, so the page does not flash in the wrong theme. The key is therefore written in two places (`src/lib/storageKeys.ts` and `index.html`) and must be changed in both.

### Logs (`src/features/logs`)

`LogStore` keeps the entries of both channels (`activity` and `system`). `append(input)` adds an entry with an id, a sequence number and a timestamp, then removes the oldest entries beyond the retention. `getEntries(filter)` returns the entries that match a filter (channel, level, text), `clear(channel)` removes the entries of one channel or of both, `setRetention(n)` changes how many entries are kept. The entries are stored under `netsim.logs.v1` in the form `{ version: 1, entries }`.

`logger.ts` holds the two helpers `logActivity` and `logSystem` that components call. `logExport.ts` serialises entries to JSON or CSV and starts the download. `sampleEvents.ts` contains the illustrative packet events that the dashboard shows under "Sample".

## Routing (`src/app/router.ts`)

Routes are identified by a hash (`#/dashboard`, `#/workspace`, ...). Hashes work on every static host without rewrite rules and keep the back and forward buttons of the browser working. `ROUTES` is the single source of the sidebar: every entry carries the path, the label, the title for the top bar, the roadmap phase and a status (`available`, `partial` or `planned`). An unknown or empty hash leads to the dashboard, and the address bar is replaced with the canonical hash.

`useHashRoute()` listens for `hashchange` and returns the current route and a `navigate` function. Links are ordinary `<a href="#/...">` elements, so they work without JavaScript handlers and are reachable with the keyboard.

## Canvas

The canvas renders a topology with React Flow and is read-only in Phase 1.

1. `toFlowElements(topology, animate)` in `src/features/topology/flowAdapter.ts` converts the devices into nodes and the connections into straight edges. An edge is drawn from the device that comes first on the canvas to the other one, from the handle that faces the other device (right to left for a link within a row, bottom to top for a link within a column).
2. `DeviceNode` draws a device: icon, name, the type name and a status dot. A node is 196 px wide; its four handles are invisible anchors for the links.
3. `TopologyCanvas` measures its wrapper before React Flow mounts. React Flow fits the devices once, as soon as they are measured, and this first fit has to know how much space the canvas controls need.
4. `canvasLayout.ts` holds the fit rules, free of React and unit tested:
   - `FIT_PADDING` is the space in pixels that the fitted devices keep away from the edges of the canvas: 56 px at the top for the legend, 112 px at the bottom for the zoom controls, 48 px at the left and 24 px at the right. React Flow reads a numeric padding as pixels; a plain fraction such as `0.2` becomes 0 px.
   - `isMiniMapShown` allows the mini-map only on a canvas of at least 560 × 600 px. On a smaller canvas it would cover a large part of the diagram.
   - `canvasFitViewOptions(miniMapShown)` returns the padding and the zoom range for the fit. When the mini-map is shown, it reserves 84 px more at the bottom for it (`MINI_MAP_SPACE`).
   - `needsFit(previous, next)` decides whether the devices must be fitted again: when the canvas changed size or when the mini-map appeared or disappeared.

React Flow centres the diagram in the canvas and moves it only where a side would have less space than the padding asks for. The audit of the layout confirms on every page and viewport that no device is covered by the legend, the zoom controls or the mini-map.

## Interface

- **Design tokens** (`src/index.css`): colours (`--ns-*`), the width of the sidebar, shadows. Tailwind utilities refer to them through theme variables (`bg-surface`, `text-ink-muted`, ...), so a component names the role of a colour, never a value.
- **Themes**: dark by default, with a light theme and a `system` preference. Text reaches a contrast of at least 4.5:1 on its background in both themes, including text on the tinted background of badges.
- **Layout**: the sidebar is permanent from 1024 px and a drawer below that. Pages use a single column on phones and grids with `minmax(0, ...` columns on wider screens, so long content wraps instead of widening the page.
- **Components** (`src/components/ui`): `Button`, `Card`, `Badge`, `Toggle`, `Select`, `TextInput`, `SegmentedControl`, `Notice`, `EmptyState`, `ConfirmDialog`, `PageHeader`, `StatCard`. They are the only place where the appearance of a control is defined.
- **Accessibility**: every control has an accessible name, the canvas is an `application` region named after the network it shows (React Flow sets the role, the page passes the label), every link of the diagram has a text alternative, the current section is marked with `aria-current="page"`, and a skip link moves the focus to the main content. Reduced motion is driven by a `data-reduce-motion` attribute on the document and by the `prefers-reduced-motion` setting of the operating system; it switches off transitions and the animated links.

## Build and quality

- **Vite** builds the production files into `dist/`. Third-party code is split into two chunks (`vendor-react`, `vendor-flow`) that the browser caches separately from the application code. The base path is relative, so the build also runs from a sub-folder.
- **TypeScript** runs in strict mode with `noUncheckedIndexedAccess` and unused checks. `npm run build` type-checks before it builds.
- **oxlint** checks the sources (`npm run lint`).
- **Vitest** with jsdom and Testing Library runs the tests (`npm test`). Tests live next to the code they test. `src/test/setup.ts` installs stand-ins for `ResizeObserver`, `matchMedia` and `scrollTo`, and gives the canvas wrapper a size because jsdom has no layout engine.

## Adding a section or a device type

- **A page**: add an entry to `ROUTES` (label, title, phase, status), register the page component in `src/app/pages.tsx`, and write the page in `src/pages/`. The sidebar, the top bar and the document title follow from the route table.
- **A device type**: add an entry to `DEVICE_CATALOG` in `src/engine/catalog/deviceCatalog.ts` and to the `DeviceType` union in `src/engine/types/device.ts`. The Device Catalog page lists it automatically.
- **A setting**: add the field to `AppSettings`, its default and its validation in `settingsStore.ts`, then the control on the Settings page.

## Decisions for later phases

- The **topology editor** of Phase 2 should keep the engine free of React: a command changes a `Topology`, `validateTopology` reports issues, and the canvas re-renders from the result. Undo and redo then become a list of previous topologies.
- The **simulation engine** should follow the same pattern: a pure module that receives a topology and emits events, with the log store as the sink for what it observes. The canvas only displays the state it is given.
- **Persistence** of topologies should use `SafeStorage` with a versioned value, as the settings and the logs do.
