# nora

A floating bar that switches your app between components.

Point it at a folder and every component inside is one keystroke away. No story
files, no config, nothing to add to your app.

## Two ways to use nora

**The CLI** scans a folder and serves it through a Vite dev server built from
your project's own config. It finds your components and reads your app's
providers by itself. This is the original nora; the sections from Install to
Keyboard describe it.

**The embed** is a React component your app renders. You pass it the
components and a `wrapper`, and the same bar appears on top of your own dev
server's page: picker, viewports, Sweep, Copy findings, light/dark. It works in
any React app and any bundler, including Next.js.

|                    | CLI                             | Embed                                             |
| ------------------ | ------------------------------- | ------------------------------------------------- |
| Setup              | none: `npx vite-plugin-nora`    | render `<Nora>` in your app                       |
| Which components   | found by scanning a folder      | the ones you pass in `components`                 |
| Providers, styles  | read from your app's entry file | your `wrapper`, plus your page's stylesheets      |
| Bundler            | Vite (it runs its own)          | whatever your app uses: Vite, Next.js, webpack…   |
| Browse folders     | yes                             | no: one flat list                                 |
| Where it runs      | its own page on port 5199       | over your app's page, opened from a corner button |
| Ships in your app? | no                              | only if you render it; guard it to development    |

Pick the CLI when you want to walk a codebase without touching it. Pick the
embed when the CLI can't build your app (Next.js, custom webpack config), or
when you want nora a keystroke away inside the app you're already running.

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

## Embed

```bash
npm i -D vite-plugin-nora
```

```jsx
"use client"; // Next.js App Router only

import { Nora } from "vite-plugin-nora/embed";
import { Card, Toast } from "./components";
import { Providers } from "./providers";

export function NoraDev() {
  if (process.env.NODE_ENV !== "development") return null;
  return <Nora components={{ Card, Toast }} wrapper={Providers} />;
}
```

Render `<NoraDev />` once, anywhere in your app: a layout, beside your router.
nora starts as a round button in the bottom-right corner. Click it or press
`⌘K` to open the bar; `Esc` gives the page back.

| Prop          | What it does                                                                             |
| ------------- | ---------------------------------------------------------------------------------------- |
| `components`  | What to preview, keyed by the name to list it under. Required                            |
| `wrapper`     | Rendered around every previewed component: providers, a router, a theme                  |
| `defaultOpen` | Open the bar when the page loads. Otherwise it opens when asked, or from a `?nora=` link |

How it behaves:

- **The preview is an iframe on your page.** Its width is the viewport you pick,
  so media queries, `vw` and Sweep measure the width you asked for, as in the
  CLI. Your page's stylesheets are copied into it and kept in step as your dev
  server reloads CSS.
- **Providers come from two places.** The component renders in your app's own
  React tree, through a portal, so anything above `<Nora>` reaches it.
  `wrapper` goes around it as well.
- **Shut, it stays out of the way.** Nothing is mounted but the button, your
  URL is untouched, and the only key it claims is `⌘K`. `Esc`, `⌥↑`/`⌥↓` and
  `⌘O` stay yours until the bar is open.
- **The selection is `?nora=Card`** in your URL, next to your own parameters,
  so a reload or a shared link reopens it.
- **It renders nothing on the server** or during hydration.

What it doesn't do, compared with the CLI:

- No folder scanning and no browsing: it lists what you pass.
- No reading of your app's entry file: providers come from `wrapper` and from
  whatever sits above `<Nora>` in your tree.
- Rules a CSS-in-JS library inserts through the CSSOM after the preview opens
  (emotion and styled-components do this in production mode) aren't copied. In
  development those libraries write ordinary style text, which is.
- The bar lives in your page's DOM, so global CSS aimed at bare elements could
  reach it. Resets of the kind Tailwind's preflight applies leave it intact
  (`fixtures/next-app` carries a set of them); unusual global rules might not.
- Installing the package also installs Vite, which the CLI needs and the embed
  never loads.

## Requirements

- Node 20.19+
- For the CLI, a project Vite can serve. Webpack and Next.js projects often
  work, but custom loaders and Webpack aliases will not. Use the
  [embed](#embed) for those.
- For the embed, React 18 or later, in any bundler.
- Desktop browsers.

The rest of this section is about the CLI. nora runs inside a host project
rather than standing on its own. It boots a Vite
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
  `ReactDOM.render`) itself. Next.js has no such entry, so with the CLI it still
  needs a `wrapper`, or use the [embed](#embed).

## Development

```bash
npm install
npm run demo        # runs the CLI against fixtures/demo-app
npm run demo:embed  # a Vite app rendering <Nora> from source, on port 5198
npm test
npm run check       # lint, format, types, tests. What CI runs.
npm run build:embed # builds dist/embed.js; npm pack and publish run it too
```

`fixtures/demo-app` is a small React project with its own Vite alias and a
`Counter` that calls `useState`. If `Counter` throws "invalid hook call", two
copies of React are loaded.

`fixtures/app-shell` has no nora.config at all. Its entry sets up React Query,
its `<App />` sets up a theme and a `RouterProvider`, and both of its components
throw without all three. `node src/cli.js fixtures/app-shell` should show them
rendering.

`fixtures/embed-app` is a Vite app that renders `<Nora>` itself. Its
`app.css` styles the page and the previewed components, and one component
throws without the provider passed as `wrapper`.

`fixtures/next-app` is a Next.js 14 App Router app that installs the packed
tarball, the way a user would get it. Its README has the steps.

## Notes

[NOTES.md](NOTES.md) covers how the bar is drawn, why the preview lives in an
iframe, how the sweep avoids false positives, how components are found without
executing them, and how the embed shares the CLI's shell.

## License

MIT. See [NOTICE](NOTICE) for the bundled Geist and Lucide licenses.
