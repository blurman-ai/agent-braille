// Managed by agent-braille: update with `braille install`.
/**
 * Entry of the injected script (`inject/stalker.js`, built by `braille build-inject`). The scenario runner adds it
 * with Playwright `addInitScript` before the application loads, so fetch/XHR are watched from the first request.
 * The application bundle never contains this code: one clean build serves production and scenarios alike.
 * Only the top window gets it: frames and about:blank pages are not the application.
 */
import { installStalker } from "./install";

if (window.top === window && location.protocol !== "about:") installStalker(window);
