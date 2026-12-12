/**
 * Puts window.stalker into every page of a Playwright browser context, before the application loads.
 * The one way the runtime reaches a page: the application bundle never carries it (`braille check-build <dist> disabled`).
 * Any Playwright/CDP tool of an agent uses this helper; it needs nothing but this directory.
 *
 *   import { injectStalker } from "<agent-braille>/inject/index.mjs";
 *   await injectStalker(context, { off: ["onboarding"] });
 */
import fs from "node:fs";

export const STALKER_SCRIPT = new URL("./stalker.js", import.meta.url).pathname;

/** The init script: the switches first, then the runtime; both only in the top window. */
export function stalkerInitScript({ off = [] } = {}) {
  if (!Array.isArray(off) || off.some((name) => typeof name !== "string")) throw new Error("off is a list of names");
  const switches = `(() => { if (window.top !== window) return; const x = (window.__stalkerExtensions ??= { busy: {}, data: {} }); x.off = ${JSON.stringify(off)}; })();`;
  return `${switches}
${fs.readFileSync(STALKER_SCRIPT, "utf8")}`;
}

/** context: a Playwright BrowserContext (or anything with addInitScript). off: names the application turns off, see app/switches.ts. */
export async function injectStalker(context, options = {}) {
  await context.addInitScript({ content: stalkerInitScript(options) });
}
