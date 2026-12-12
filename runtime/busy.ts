// Managed by agent-braille: update with `braille install`.
/**
 * What on the page has not finished yet and what its data layer knows. Sources are declared by the application
 * through `app/registry.ts` into `window.__stalkerExtensions`; this module only reads them.
 */
import { stalkerExtensions } from "../app/registry";

/** Unfinished items per source; an empty object means the page is at rest. */
export function busyOf(doc: Document): Record<string, number> {
  const busy: Record<string, number> = {};
  const win = doc.defaultView ?? window;
  for (const [name, source] of Object.entries(stalkerExtensions(win).busy)) {
    const count = source();
    if (count > 0) busy[name] = count;
  }
  const animations = doc.getAnimations?.().filter(a => a.playState === "running" && isFinite(endOf(a))).length ?? 0;
  if (animations > 0) busy.animations = animations;
  return busy;
}

/** An infinite animation (spinner) is not unfinished work, it is how the element looks. */
function endOf(animation: Animation): number {
  const end = animation.effect?.getComputedTiming().endTime;
  return typeof end === "number" ? end : Number.POSITIVE_INFINITY;
}

/** Each data source's snapshot at the moment of the call. */
export function dataOf(win: Window = window): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const [name, source] of Object.entries(stalkerExtensions(win).data)) data[name] = source();
  return data;
}
