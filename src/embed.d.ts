/**
 * Types for `vite-plugin-nora/embed`.
 *
 * Written by hand rather than emitted: the embed's source imports the whole
 * client, and emitting from it would ship declarations for every internal
 * module, several of which reference Vite-only modules a consumer cannot
 * resolve. This is the whole public surface. Keep it in step with embed.jsx.
 */
import type { ComponentType, ReactElement, ReactNode } from "react";

export interface NoraProps {
  /** What to preview, keyed by the name to list it under. */
  components: Record<string, ComponentType<any>>;
  /**
   * What to render around every previewed component: providers, a router, a
   * theme. Anything above `<Nora>` in your tree reaches it too.
   */
  wrapper?: ComponentType<{ children?: ReactNode }>;
  /**
   * Open the bar on load. Otherwise nora starts as a small button in the
   * corner; ⌘K or a click opens it.
   */
  defaultOpen?: boolean;
}

/**
 * nora, rendered by your app: the bar, picker, viewports, Sweep, Copy findings
 * and light/dark toggle, over your own page, for the components you pass.
 *
 * Renders nothing on the server or during hydration. Render it only in
 * development.
 */
export declare function Nora(props: NoraProps): ReactElement | null;

/** The query parameter the selection is kept in: `?nora=Card`. */
export declare const NORA_PARAM: "nora";
