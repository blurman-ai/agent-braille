/** Copy the application files, build the injected runtime and verify builds. Single owner of these checks. */
import fs from "node:fs";
import path from "node:path";

const ROOT = new URL("../", import.meta.url).pathname;
const APP = path.join(ROOT, "app");
const HEADER = "// Managed by agent-braille:";
const TARGET = "src/shared/stalker";
/** Where the copy lived before v2, while the bridge was window.__agent. */
const RETIRED = "src/shared/agent";
export const INJECT_SCRIPT = path.join(ROOT, "inject/stalker.js");
export const MARKER = fs.readFileSync(path.join(ROOT, "runtime/install.ts"), "utf8").match(/version: "([^"]+)"/)[1];

/**
 * DECISION 2026-12-12 (dgtls/dgtlu_workspace#1337): the runtime reaches a page only through the runner
 * (`injectStalker`); the build flag VITE_STALKER and the vite/next adapters are retired. The application keeps
 * only `app/`: the registry, the switches and the screen-state vocabulary - no instrumentation.
 */
export const ADAPTERS = ["inject"];
export const RETIRED_ADAPTERS = { vite: "the VITE_STALKER build flag is retired", next: "the next adapter is retired" };

/** Files the application keeps: tests stay in agent-braille. */
export function appFiles() {
  return fs.readdirSync(APP).filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"));
}

/** Differences between app/ and the application's copy; with install, managed files are updated and retired ones removed. */
export function syncRuntime(frontend, { install = false } = {}) {
  const problems = retireOldCopy(frontend, { install });
  const wanted = appFiles();
  const target = path.join(frontend, TARGET);
  if (fs.existsSync(target)) {
    for (const name of fs.readdirSync(target).filter((file) => file.endsWith(".ts") && !wanted.includes(file))) {
      const stale = path.join(target, name);
      if (!fs.readFileSync(stale, "utf8").startsWith(HEADER)) continue;
      if (install) fs.rmSync(stale);
      else problems.push(`${stale}: no longer belongs to the application (the runtime is injected by the runner); braille install removes it`);
    }
  }
  for (const name of wanted) {
    const source = fs.readFileSync(path.join(APP, name));
    const dest = path.join(target, name);
    const exists = fs.existsSync(dest);
    if (exists && fs.readFileSync(dest).equals(source)) continue;
    if (install && (!exists || fs.readFileSync(dest, "utf8").startsWith(HEADER))) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, source);
    } else {
      problems.push(`${dest}: ${exists ? "differs from agent-braille" : "missing"}`);
    }
  }
  return problems;
}

/** The injected script from runtime/: one IIFE file, its first line names the version. */
export async function buildInject() {
  const { build } = await import("esbuild");
  const out = await build({ entryPoints: [path.join(ROOT, "runtime/inject.ts")], absWorkingDir: ROOT, bundle: true, format: "iife", target: "es2020", write: false, legalComments: "none", charset: "utf8", logLevel: "silent" });
  return `// Built by agent-braille (braille build-inject) from runtime/, ${MARKER}. Do not edit: rebuild.
${out.outputFiles[0].text}`;
}

/** Writes inject/stalker.js, or with check reports that the committed file drifted from runtime/. */
export async function syncInject({ check = false, file = INJECT_SCRIPT } = {}) {
  const fresh = await buildInject();
  const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  if (current === fresh) return [];
  if (check) return [`${file}: ${current === null ? "missing" : "differs from a build of runtime/"}; run braille build-inject`];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, fresh);
  return [];
}

/** Why the build does not match expectation; an absent build proves nothing. The runtime is never in a build. */
export function checkBuild(dist, expected = "disabled") {
  if (expected !== "disabled") return [`${dist}: a build never carries window.stalker - the runner injects it; only "disabled" is checked`];
  const scripts = fs.existsSync(dist) ? fs.readdirSync(dist, { recursive: true }).filter((file) => String(file).endsWith(".js")) : [];
  if (!scripts.length) return [`${dist}: no build output`];
  const carriers = scripts.filter((file) => /agent-braille\.v\d+|baseline\.stalker\.v\d+/.test(fs.readFileSync(path.join(dist, file), "utf8")));
  if (!carriers.length) return [];
  return [`${dist}: window.stalker present though expected disabled (${carriers.slice(0, 3).join(", ")})`];
}

/** Managed files left in the pre-v2 directory: install removes them, a check names them. */
function retireOldCopy(frontend, { install }) {
  const dir = path.join(frontend, RETIRED);
  if (!fs.existsSync(dir)) return [];
  const problems = [];
  for (const name of fs.readdirSync(dir).filter((file) => file.endsWith(".ts"))) {
    const old = path.join(dir, name);
    if (!fs.readFileSync(old, "utf8").startsWith(HEADER)) continue;
    if (install) fs.rmSync(old);
    else problems.push(`${old}: old copy from before window.stalker; braille install removes it, import from ${TARGET}`);
  }
  if (install && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
  return problems;
}
