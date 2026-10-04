# nora

A floating bar that switches your app between components.

Point it at a folder and every component inside is one keystroke away. No story
files, no config, nothing to add to your app.

## Install

```bash
npm i -D vite-plugin-nora
```

## Usage

```bash
npx vite-plugin-nora                                # current directory
npx vite-plugin-nora ./apps/web --dir src/ui --open
```

Invoke it as `vite-plugin-nora`. The binary it installs is called `nora`, but the
bare name `nora` on npm belongs to an unrelated package, so `npx nora` only
reaches this one from inside a project that already has it installed.

```
--dir <path>    folder to open on boot, relative to the project
--port <n>      port to listen on (default 5199)
--open          open the browser on boot
--no-app-entry  don't read styles and providers from your app's entry file
```

It boots a Vite dev server using your project's own config, so aliases,
Tailwind, PostCSS and tsconfig paths all work.

## Features

- **Walk your project like a filesystem.** Each folder lists its own components,
  then its subfolders. Nested folders stay in their folders instead of piling
  into one long list.
- **Lands on the design.** The file that pulls the rest of the folder together
  (including parts kept in a subfolder like `components/`) is listed first,
  marked **Design**, and opens first
- **⌘K** opens the picker. Typing searches this folder's components, and every
  file below it by name
- **Viewport presets** 375 / 768 / 1280 / 1440, or fit to the canvas
- **Sweep** drives the frame 320→1600 and flags overflow and real breakpoints
- **Copy findings** as text built for pasting into an AI agent
- **Light/dark toggle** on the canvas
- **Drag the bar** anywhere; it remembers where you left it
- **Selection lives in the URL**, so reload and HMR keep your place

## Your app's setup, without a config

Most components need something from the app around them: its global
stylesheet, a `QueryClientProvider`, a router, a theme. You've already written
all of that once, in your app's entry file, so nora reads it from there:

- **The entry** is the module script your `index.html` loads, or `src/main.*`
  / `src/index.*` when there is no `index.html`.
- **Global styles** are the entry's bare `import "./index.css"` lines. They're
  loaded into the preview and nowhere else.
- **Providers** are whatever the entry renders around `<App />`, plus any
  providers at the very top of `<App />` itself. nora runs the entry with a
  stand-in `react-dom` that records the tree instead of mounting it, then
  renders that same tree with your component where `<App />` was. The
  `QueryClient`, store and theme are the ones your entry created.
- **Routers** that render the whole app, like `<RouterProvider>`, can't stay,
  because their routes _are_ the app. nora swaps one for a `MemoryRouter`
  from your own react-router, so `Link` and `useNavigate` still work.
- **The folder** nora opens is the first of `src/components`, `components`,
  `src/ui` and a few others that has components in it.

The startup banner says what it found:

```
  app      src/main.tsx
  styles   src/index.css
  wrapper  your app's providers, read from src/main.tsx
  folder   src/components
```

Running the entry runs its other side effects too (MSW, analytics init),
same as opening the real app. If you'd rather it didn't, pass `--no-app-entry`
or set `appEntry: false`.

## Configuration

Optional, and only for when the guesses above are wrong. Drop a
`nora.config.jsx` in your project root. It loads through Vite, so JSX, your
aliases and CSS imports all work inside it.

```jsx
import "./src/index.css";
import { Providers } from "./src/app/providers";

export default {
  defaultDir: "src/components",
  wrapper: ({ children }) => <Providers>{children}</Providers>,
  exclude: ["**/*.test.*", "**/legacy/**"],
};
```

| Option            | What it does                                                                |
| ----------------- | --------------------------------------------------------------------------- |
| `wrapper`         | Wraps every previewed component. Replaces the providers read from the entry |
| `appEntry`        | Path to your app's entry file, or `false` to not read one                   |
| `defaultDir`      | Folder to open on boot                                                      |
| `defaultViewport` | `fit`, `375`, `768`, `1280`, or `1440`                                      |
| `include`         | Glob patterns to scan (default `**/*.{tsx,jsx}`)                            |
| `exclude`         | Glob patterns to skip, added to the defaults                                |
| `entry`           | Per-folder override for which component _is_ that folder's design           |
| `recursive`       | `true` lists every component under a folder in one list, as 0.1 did         |

## Keyboard

|                 |                                             |
| --------------- | ------------------------------------------- |
| `⌘K` / `Ctrl K` | open the picker                             |
| `⌘O` / `Ctrl O` | open the picker                             |
| `→` / `←`       | in the picker: look inside / go up          |
| `Enter`         | in the picker: open the folder or component |
| `⌥↑` / `⌥↓`     | step to the previous / next component       |
| `Esc`           | close a panel, then clear the selection     |

These work even when focus is inside the preview.

## Requirements

- Node 20.19+
- A project Vite can serve. Webpack and Next.js projects often work, but custom
  loaders and Webpack aliases will not.
- Desktop browsers.

nora runs inside a host project rather than standing on its own. It boots a Vite
dev server rooted in the project you point it at and borrows that project's
`vite`, `react`, `react-dom` and JSX plugin, which is what lets your aliases and
config work unchanged. Pointed at a folder with no Vite project around it, the
server starts but nothing renders: the toolbar is itself React.

So the target needs `vite`, `react`, `react-dom` and `@vitejs/plugin-react`
installed. Any app created by `npm create vite@latest` already has all four. If
you only have a folder of components, the smallest host is:

```bash
mkdir preview && cd preview
npm init -y && npm pkg set type=module
npm i vite @vitejs/plugin-react react react-dom vite-plugin-nora
npx vite-plugin-nora . --dir ../path/to/components
```

The components folder doesn't need a package.json of its own. Install whatever
its files import (`clsx`, `@radix-ui/*`, …) into the host, and nora resolves
those imports from there. The picker can browse inside that folder but not
above it.

Making nora self-contained, so it runs against any folder with no host at all,
is planned for 0.2.0.

## Known gaps

- Components with required props render as an error. The fix is a controls
  panel, which does not exist yet.
- No viewport height presets.
- Sweep only checks width. No hover or focus states, and it cannot sweep a
  component that needs props.
- No file watching. A new component needs a refresh to appear.
- Switching folders does a full reload.
- React Server Components are detected and marked unsupported, not rendered.
- Providers are only read from an entry that calls `createRoot().render()` (or
  `ReactDOM.render`) itself. Next.js has no such entry, so it still needs a
  `wrapper`.

## Development

```bash
npm install
npm run demo     # runs the CLI against fixtures/demo-app
npm test
npm run check    # lint, format, types, tests. What CI runs.
```

`fixtures/demo-app` is a small React project with its own Vite alias and a
`Counter` that calls `useState`. If `Counter` throws "invalid hook call", two
copies of React are loaded.

`fixtures/app-shell` has no nora.config at all. Its entry sets up React Query,
its `<App />` sets up a theme and a `RouterProvider`, and both of its components
throw without all three. `node src/cli.js fixtures/app-shell` should show them
rendering.

## Notes

[NOTES.md](NOTES.md) covers how the bar is drawn, why the preview lives in an
iframe, how the sweep avoids false positives, and how components are found
without executing them.

## License

MIT. See [NOTICE](NOTICE) for the bundled Geist and Lucide licenses.
