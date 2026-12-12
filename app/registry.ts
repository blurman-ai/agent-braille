// Managed by agent-braille: update with `braille install`.
/**
 * Where the application declares what it knows about itself: unfinished work (`busy`) and data-layer
 * snapshots (`data`). The registry lives on `window`, not in this module: the runtime is injected into the
 * page by the scenario runner (`injectStalker`) and is a separate copy of the code, so a module-level map
 * would stay empty for it. Whoever loads first creates the object; without the runner it is one empty object.
 * The module has no dependencies and carries no instrumentation: it ships to production as is.
 * Without `window` (server-side prerender) registration is a no-op: there is no page and no runner.
 */
export type BusySource = () => number;
export type DataSource = () => unknown;
export type StalkerExtensions = { busy: Record<string, BusySource>; data: Record<string, DataSource>; off?: string[]; viewportWidth?: number };

declare global {
  interface Window {
    __stalkerExtensions?: StalkerExtensions;
  }
}

export function stalkerExtensions(win: Window = window): StalkerExtensions {
  win.__stalkerExtensions ??= { busy: {}, data: {} };
  win.__stalkerExtensions.busy ??= {};
  win.__stalkerExtensions.data ??= {};
  return win.__stalkerExtensions;
}

/** A source returns the number of unfinished items; 0 means idle. */
export function registerBusySource(name: string, source: BusySource): void {
  if (typeof window === "undefined") return;
  stalkerExtensions().busy[name] = source;
}

/**
 * The request client declares what it knows: `queries` (key, status, error, observers - does a screen show it),
 * `mutations` and `writes` (every non-GET call and its outcome). The executor compares them with what the screen says.
 */
export function registerDataSource(name: string, source: DataSource): void {
  if (typeof window === "undefined") return;
  stalkerExtensions().data[name] = source;
}
