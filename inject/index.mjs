/**
 * Puts window.stalker into every page of a Playwright browser context, before the application loads.
 * The one way the runtime reaches a page: the application bundle never carries it (`braille check-build <dist> disabled`).
 * Any Playwright/CDP tool of an agent uses this helper; it needs nothing but this directory.
 *
 *   import { injectStalker } from "<agent-braille>/inject/index.mjs";
 *   await injectStalker(context, { off: ["onboarding"], viewportWidth: 1440 });
 */
import fs from "node:fs";

export const STALKER_SCRIPT = new URL("./stalker.js", import.meta.url).pathname;

/** The init script: the switches and the viewport width first, then the runtime; all only in the top window. */
export function stalkerInitScript({ off = [], viewportWidth } = {}) {
  if (!Array.isArray(off) || off.some((name) => typeof name !== "string")) throw new Error("off is a list of names");
  if (viewportWidth === undefined) throw new Error("viewportWidth is required: the width given to browser.newContext");
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) throw new Error("viewportWidth is a positive number");
  const width = ` x.viewportWidth = ${JSON.stringify(viewportWidth)};`;
  const switches = `(() => { if (window.top !== window) return; const x = (window.__stalkerExtensions ??= { busy: {}, data: {} }); x.off = ${JSON.stringify(off)};${width} })();`;
  return `${switches}
${fs.readFileSync(STALKER_SCRIPT, "utf8")}`;
}

/** context: a Playwright BrowserContext (or anything with addInitScript). off: names the application turns off, see app/switches.ts. viewportWidth: the width given to browser.newContext; in mobile emulation document clientWidth can be wider. */
export async function injectStalker(context, options = {}) {
  await context.addInitScript({ content: stalkerInitScript(options) });
}
