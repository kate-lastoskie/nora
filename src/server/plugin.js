import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { normalizePath } from "vite";
import { clientEntry, scanDirectory, listDirectories, listFiles } from "./scan.js";
import { safeResolve, isInside, isLoopbackHost } from "./safe-path.js";
import { detectApp, guessDefaultDir, rewriteRenderImports } from "./detect.js";

const VIRTUAL_ID = "virtual:nora/registry";
const RESOLVED_ID = "\0" + VIRTUAL_ID;

const APP_ID = "virtual:nora/app";
const RESOLVED_APP_ID = "\0" + APP_ID;

/** The stand-in react-dom an app's entry file is pointed at. */
const CAPTURE_FILE = normalizePath(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../client/capture.js"),
);

/** Where a fallback MemoryRouter can come from, in order of preference. */
const ROUTER_PACKAGES = ["react-router-dom", "react-router"];

/**
 * A bare package specifier: "react", "@scope/pkg/sub". Not relative, not
 * absolute, not virtual, and not a `node:` or `virtual:` style id.
 *
 * @param {string} id
 */
export const isBareImport = (id) => /^[^./\0]/.test(id) && !id.includes(":");

/**
 * The folders outside the project root that nora may serve: at most the one
 * `--dir` names, and only when it really is outside.
 *
 * @param {string} root
 * @param {string|null} dir
 * @returns {string[]}
 */
export function outsideRoots(root, dir) {
  if (!dir) return [];
  const abs = path.resolve(root, dir);
  return isInside(root, abs) ? [] : [abs];
}

/** Most files one search will list. Past this the picker says so. */
const FIND_LIMIT = 5000;

const CONFIG_NAMES = ["nora.config.tsx", "nora.config.ts", "nora.config.jsx", "nora.config.js"];

/** @param {string} root */
function findConfigFile(root) {
  for (const name of CONFIG_NAMES) {
    const full = path.join(root, name);
    if (fs.existsSync(full)) return full;
  }
  return null;
}

/** Read a JSON request body without pulling in a body-parser. */
function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) reject(new Error("Body too large"));
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

/**
 * The Vite plugin: owns the virtual registry module and the /__nora/* control
 * endpoints the toolbar talks to.
 *
 * @param {object} opts
 * @param {string} opts.root       absolute project root
 * @param {string} [opts.initialDir] relative dir to open on boot
 * @param {boolean} [opts.readApp] read styles and providers from the app's
 *   entry file (default true; `--no-app-entry` turns it off)
 */
export function nora({ root, initialDir = null, readApp = true }) {
  /** @type {string|null} relative path of the folder currently being previewed */
  /**
   * The folder being previewed. Server-wide, not per client, and that is a
   * property rather than an oversight: the registry is a single Vite virtual
   * module, and the module graph is keyed by id for the whole server, so there
   * is no version of this that two clients could hold differently.
   *
   * What follows from it is that every open tab must agree. When this changes,
   * every client's registry is stale at once, so the scan endpoint below tells
   * all of them to reload rather than letting whoever reloads last win.
   */
  let currentDir = initialDir;
  /**
   * @type {{
   *   include?: string[],
   *   exclude?: string[],
   *   defaultDir?: string,
   *   entry?: Record<string, string>,
   *   recursive?: boolean,
   *   wrapper?: unknown,
   *   appEntry?: string | false,
   * }}
   */
  let userConfig = {};

  /** Where `currentDir` came from, for the startup banner. */
  let dirSource = initialDir ? "flag" : null;

  /** Settles once nora.config has loaded (or there was none). */
  let configReady = Promise.resolve();

  /**
   * What the app's entry file says, read once nora.config is in, since
   * `appEntry` there can point somewhere else or turn this off.
   *
   * @type {Promise<Awaited<ReturnType<typeof detectApp>>> | null}
   */
  let appInfo = null;
  const getApp = () => {
    appInfo ??= configReady.then(() =>
      readApp && userConfig.appEntry !== false
        ? detectApp(root, { appEntry: userConfig.appEntry })
        : { entry: null, entryUrl: null, styles: [], renders: false },
    );
    return appInfo;
  };

  /** Whether the frame should capture the entry's tree for its providers. */
  const capturing = async () => {
    const app = await getApp();
    return Boolean(app.entry && app.renders && !userConfig.wrapper);
  };

  const configFile = findConfigFile(root);
  const extraRoots = outsideRoots(root, initialDir);
  const rootImporter = path.join(root, "index.html");

  /**
   * Scan one folder with the project's settings applied.
   *
   * @param {string} rel folder relative to the root
   */
  const scan = (rel) =>
    scanDirectory({
      root,
      dir: path.resolve(root, rel),
      include: userConfig.include,
      exclude: userConfig.exclude,
      entry: userConfig.entry?.[rel],
      recursive: Boolean(userConfig.recursive),
    });

  /**
   * `virtual:nora/app`: the app's global stylesheets as side-effect imports,
   * then a way to load its entry file and a router to stand in for one nora has
   * to remove. Only the frame imports it.
   *
   * @param {{ resolve: (id: string, importer?: string, options?: object) => Promise<unknown> }} ctx
   */
  const loadApp = async (ctx) => {
    const app = await getApp();
    const lines = app.styles.map((spec) => `import ${JSON.stringify(spec)};`);

    if (!(await capturing())) {
      lines.push("export const load = null;", "export const Router = null;");
      return lines.join("\n");
    }

    lines.push(`export const load = () => import(${JSON.stringify(app.entryUrl)});`);

    // Resolved from the project, so it is the same react-router instance the
    // app's own components import, and the same router context.
    let router = null;
    for (const pkg of ROUTER_PACKAGES) {
      if (await ctx.resolve(pkg, rootImporter, { skipSelf: true })) {
        router = pkg;
        break;
      }
    }
    lines.push(
      router
        ? `export { MemoryRouter as Router } from ${JSON.stringify(router)};`
        : "export const Router = null;",
    );
    return lines.join("\n");
  };

  return {
    name: "nora",

    api: {
      /** What nora worked out on its own, for the CLI to print. */
      async describe() {
        await configReady;
        const app = await getApp();
        return {
          entry: app.entry ? path.relative(root, app.entry).split(path.sep).join("/") : null,
          styles: app.styles,
          providers: await capturing(),
          wrapper: Boolean(userConfig.wrapper),
          dir: currentDir,
          dirSource,
        };
      },
    },

    async resolveId(id, importer, options) {
      if (id === VIRTUAL_ID) return RESOLVED_ID;
      if (id === APP_ID) return RESOLVED_APP_ID;

      // Vite looks for packages by walking up from the importing file. A
      // component in a folder outside the project, with no node_modules of its
      // own, finds nothing, even though the project has the package installed.
      // Vite's own resolver runs before this hook, so reaching here means it
      // already failed: try once more as if the import came from the root.
      if (importer && path.isAbsolute(importer) && isBareImport(id) && !isInside(root, importer)) {
        return this.resolve(id, rootImporter, { ...options, skipSelf: true });
      }
      return null;
    },

    async load(id) {
      if (id === RESOLVED_APP_ID) return loadApp(/** @type {any} */ (this));
      if (id !== RESOLVED_ID) return null;
      await configReady;

      const configImport = configFile
        ? `import __userConfig from ${JSON.stringify(
            "/" + path.relative(root, configFile).split(path.sep).join("/"),
          )};`
        : "const __userConfig = {};";

      if (!currentDir) {
        return [
          configImport,
          "export const entries = [];",
          "export const currentDir = null;",
          "export const entryId = null;",
          "export const designId = null;",
          "export const config = __userConfig;",
        ].join("\n");
      }

      const { entries, entryId, designId } = await scan(currentDir);

      // One explicit dynamic import per entry. A bare import.meta.glob here
      // would only give us file paths — generating the imports ourselves is
      // what lets the palette list every export by name before anything loads.
      const body = entries
        .map((e) => {
          const meta = JSON.stringify(clientEntry(e));
          return `  { ...${meta}, load: () => import(${JSON.stringify(e.url)}) },`;
        })
        .join("\n");

      return [
        configImport,
        "export const entries = [",
        body,
        "];",
        `export const currentDir = ${JSON.stringify(currentDir)};`,
        `export const entryId = ${JSON.stringify(entryId)};`,
        `export const designId = ${JSON.stringify(designId)};`,
        "export const config = __userConfig;",
      ].join("\n");
    },

    /**
     * The app's entry file gets capture.js in place of react-dom, so running it
     * records the tree it renders instead of mounting it. Only that one file:
     * nothing else in the project is touched. Nora serves its own index.html,
     * so on this server the entry is only ever imported by the frame.
     */
    async transform(code, id, options) {
      // nora.config itself is loaded through ssrLoadModule, and reading the app
      // waits on that config, so an SSR transform waiting here would wait on
      // itself. The entry is only ever imported by the browser anyway.
      if (options?.ssr) return null;
      if (!(await capturing())) return null;
      const app = await getApp();
      if (normalizePath(id.split("?")[0]) !== normalizePath(app.entry)) return null;
      const out = await rewriteRenderImports(code, CAPTURE_FILE);
      return out == null ? null : { code: out, map: null };
    },

    configureServer(server) {
      // Load the user config in Node too, so include/exclude/defaultDir can
      // shape the scan. The client imports the same file separately for the
      // `wrapper` component, which only exists in the browser.
      const loadUserConfig = async () => {
        if (configFile) {
          try {
            const mod = await server.ssrLoadModule(configFile);
            userConfig = mod.default ?? {};
            if (!currentDir && userConfig.defaultDir) {
              currentDir = userConfig.defaultDir;
              dirSource = "config";
            }
          } catch (err) {
            server.config.logger.warn(
              `[nora] could not load ${path.basename(configFile)}: ${err.message}`,
            );
          }
        }
        // Nobody said where to open, so open where components usually live
        // rather than on an empty canvas.
        if (!currentDir) {
          currentDir = await guessDefaultDir(root);
          if (currentDir) dirSource = "guessed";
        }
      };
      configReady = loadUserConfig();
      // Anything read before now read it without the config, so read again.
      appInfo = null;

      const guard = (handler) => async (req, res, next) => {
        if (!isLoopbackHost(req)) {
          return sendJson(res, 403, { error: "Non-loopback Host header refused" });
        }
        try {
          await configReady;
          await handler(req, res, next);
        } catch (err) {
          sendJson(res, 400, { error: String(err.message ?? err) });
        }
      };

      // Browse folders. `path` is untrusted and goes through safeResolve.
      server.middlewares.use(
        "/__nora/dirs",
        guard(async (req, res) => {
          const url = new URL(req.url ?? "/", "http://localhost");
          const rel = url.searchParams.get("path") ?? "";
          const abs = safeResolve(root, rel, extraRoots);
          const dirs = await listDirectories(abs);
          const relNorm = path.relative(root, abs).split(path.sep).join("/");
          // An outside folder is as far up as the picker can go. Saying so
          // lets it hide its up row instead of offering a step that is refused.
          const top = extraRoots.some((dir) => path.relative(dir, abs) === "");

          // The folder's own components, so browsing into a folder shows what
          // is in it before anything is opened. Parsed, not imported: the
          // registry is still the only thing that loads component code.
          let entries = [];
          let designId = null;
          if (url.searchParams.get("components") === "1") {
            const scanned = await scan(relNorm);
            entries = scanned.entries.map(clientEntry);
            designId = scanned.designId;
          }
          // No `parent`: the picker needs it synchronously to draw its up row,
          // and derives it from the path it already holds with exactly this
          // logic. Sending it only made the endpoint wider.
          sendJson(res, 200, { path: relNorm, dirs, top, entries, designId });
        }),
      );

      // Every candidate file below a folder, for searching past the level
      // you are looking at. Paths only; nothing is parsed.
      server.middlewares.use(
        "/__nora/find",
        guard(async (req, res) => {
          const url = new URL(req.url ?? "/", "http://localhost");
          const abs = safeResolve(root, url.searchParams.get("path") ?? "", extraRoots);
          const all = await listFiles({
            dir: abs,
            include: userConfig.include,
            exclude: userConfig.exclude,
          });
          const files = all
            .slice(0, FIND_LIMIT)
            .map((file) => path.relative(root, file).split(path.sep).join("/"));
          sendJson(res, 200, { files, truncated: all.length > FIND_LIMIT });
        }),
      );

      // Point the previewer at a folder: re-scan, invalidate, reload.
      server.middlewares.use(
        "/__nora/scan",
        guard(async (req, res) => {
          const body = await readJson(req);
          const abs = safeResolve(root, body.path ?? "", extraRoots);
          currentDir = path.relative(root, abs).split(path.sep).join("/");

          const mod = server.moduleGraph.getModuleById(RESOLVED_ID);
          if (mod) server.moduleGraph.invalidateModule(mod);

          // Invalidating drops the cached module; it does not tell anyone. The
          // client that asked for this is about to reload itself, but every
          // other open tab is now listing components from a folder this server
          // has stopped serving, and would go on doing so until something else
          // reloaded it. `server.hot` on Vite 6+, `server.ws` before it.
          (server.hot ?? server.ws)?.send?.({ type: "full-reload", path: "*" });

          sendJson(res, 200, { currentDir });
        }),
      );
    },
  };
}

export { VIRTUAL_ID, RESOLVED_ID, APP_ID, RESOLVED_APP_ID };
