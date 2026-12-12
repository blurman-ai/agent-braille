// Managed by agent-braille: update with `braille install`.
import { stalkerExtensions } from "../app/registry";
import { busyOf, dataOf } from "./busy";
import { startErrorsLog } from "./errorsLog";
import { actOn, findInfos, implInfoOf, layoutOf, pageInfoOf, screenInfoOf, textOf } from "./inspect";
import { STALKER_TOOLS } from "./tools";
import type { ActAction, StalkerApi, StalkerToolDescriptor, ElementQuery } from "./types";

declare global {
  interface Window {
    stalker?: StalkerApi;
    /** The name before v2; points to the same object until consumers move to `window.stalker`. */
    __agent?: StalkerApi;
  }
}

type ModelContext = {
  registerTool?: (tool: {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
    execute: (input: Record<string, unknown>) => Promise<unknown>;
  }) => void;
};

/** Builds the object without touching `window`: this is how tests check it. */
export function createStalker(win: Window & typeof globalThis): StalkerApi & { dispose: () => void } {
  const doc = win.document;
  const log = startErrorsLog(win);
  return {
    version: "agent-braille.v4",
    screen: () => screenInfoOf(doc),
    busy: () => busyOf(doc),
    data: () => dataOf(win),
    find: (query: ElementQuery) => findInfos(doc, query ?? {}),
    impl: () => implInfoOf(doc),
    layout: (a, b) => layoutOf(doc, a, b),
    text: on => textOf(doc, on),
    page: () => {
      const viewportWidth = stalkerExtensions(win).viewportWidth;
      if (viewportWidth === undefined) throw new Error("viewportWidth is missing: pass the browser context width to injectStalker");
      return pageInfoOf(doc, viewportWidth);
    },
    errors: options => log.read(options),
    act: (target: string | ElementQuery, action: ActAction, value?: string) => actOn(doc, target, action, value),
    off: [...(stalkerExtensions(win).off ?? [])],
    tools: STALKER_TOOLS,
    dispose: log.dispose,
  };
}

function callTool(api: StalkerApi, name: StalkerToolDescriptor["name"], input: Record<string, unknown>): unknown {
  switch (name) {
    case "screen":
      return api.screen();
    case "busy":
      return api.busy();
    case "find":
      return api.find(input as ElementQuery);
    case "impl":
      return api.impl();
    case "layout":
      return api.layout(String(input.a), String(input.b));
    case "text":
      return api.text(input.on as string | ElementQuery | undefined);
    case "page":
      return api.page();
    case "errors":
      return api.errors(input as { clear?: boolean });
    case "act":
      return api.act(input.target as string | ElementQuery, input.action as ActAction, input.value as string | undefined);
  }
}

/** Installs `window.stalker`. Called only from the injected script (`runtime/inject.ts`), never from the application bundle. */
export function installStalker(win: Window & typeof globalThis = window): void {
  if (win.stalker) return;
  const { dispose, ...api } = createStalker(win);
  void dispose;
  win.stalker = api;
  win.__agent = api;

  // When the browser provides navigator.modelContext (WebMCP draft), the same
  // functions are registered as page tools.
  const modelContext = (win.navigator as Navigator & { modelContext?: ModelContext }).modelContext;
  for (const tool of modelContext?.registerTool ? STALKER_TOOLS : []) {
    modelContext?.registerTool?.({
      ...tool,
      execute: async input => ({
        content: [{ type: "text", text: JSON.stringify(callTool(api, tool.name, input)) }],
      }),
    });
  }
}
