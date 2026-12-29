#!/usr/bin/env bash
# Checks the whole project: control cases, runtime tests, and a real React app in a real browser.
set -u
cd "$(dirname "$0")"
ROOT=$PWD; EX=examples/react-mantine; PORT=${PORT:-4310}; BASE=http://127.0.0.1:$PORT; T=$(mktemp -d); FAILS=0; SERVER=
BR="node $ROOT/bin/braille.mjs"
ok()   { echo "ok   $1"; }
fail() { echo "FAIL $1"; FAILS=$((FAILS + 1)); }
stop() { if [ -n "$SERVER" ]; then kill "$SERVER" 2>/dev/null; wait "$SERVER" 2>/dev/null; fi; SERVER=; }
serve() { stop; (cd "$EX" && exec node server.mjs "$PORT" "$1") & SERVER=$!; sleep 0.5; }
trap stop EXIT
green() { if "${@:2}" >"$T/o" 2>&1; then ok "$1"; else fail "$1"; cat "$T/o"; fi; }
red()   { # red <title> <required text> <command…>; the text must come from the failure, not from the scenario's name or steps
  local title=$1 wanted=$2; shift 2
  rm -rf "$T/runs"
  if "$@" >"$T/o" 2>&1; then fail "$title: went green"; cat "$T/o"; return; fi
  sed -E 's/^RED +[^ ]+//; s/ :: [^ ]*$//' "$T/o" > "$T/why"
  find "$T/runs" -name report.json -exec cat {} + >> "$T/why" 2>/dev/null
  if grep -q -- "$wanted" "$T/why"; then ok "$title"; else fail "$title: no «$wanted»"; cat "$T/o"; fi; }

browser_starts() { node --input-type=module -e 'import { chromium } from "playwright-core"; import { chromeOption } from "./lib/browser.mjs"; const b = await chromium.launch({ ...chromeOption(process.env), args: ["--no-sandbox"] }); await b.close();' >/dev/null 2>&1; }
if ! browser_starts; then echo "No browser: run npx playwright-core install chromium, or set BRAILLE_CHROME=/path/to/chrome"; exit 2; fi

green "executor and CLI control cases" $BR selftest
green "runtime tests" npx vitest run
green "scenario form" $BR check $EX/scenarios
printf '{"name":"x","why":"y","verifies":["z"],"steps":[{"goto":"/"},{"wait":"t"}]}' > "$T/x.json"
red "control: bad scenario refused" "needs after" $BR run "$T/x.json" --base "$BASE"

[ -d $EX/node_modules ] || (cd $EX && npm install --no-audit --no-fund --silent)
green "install application files" $BR install $EX
echo "// drift" >> $EX/src/shared/stalker/registry.ts
red "control: drifted copy reported" "differs" $BR check-runtime $EX
green "install restores it" $BR install $EX
mkdir -p $EX/src/shared/agent && cp $EX/src/shared/stalker/registry.ts $EX/src/shared/agent/registry.ts
red "control: copy from before window.stalker reported" "old copy" $BR check-runtime $EX
green "install removes the old copy" $BR install $EX
[ ! -e $EX/src/shared/agent ] || fail "install left src/shared/agent"
printf '// Managed by agent-braille: update with braille install.\nexport {};\n' > $EX/src/shared/stalker/bootstrap.ts
red "control: a file of the retired in-bundle runtime is reported" "no longer belongs" $BR check-runtime $EX
green "install removes it" $BR install $EX
red "control: the retired vite adapter is refused" "retired" $BR install $EX --adapter vite
green "inject/stalker.js matches runtime/" $BR build-inject --check
cp inject/stalker.js "$T/stalker.js.bak"; echo "// drift" >> inject/stalker.js
red "control: a drifted injected script is reported" "differs from a build" $BR build-inject --check
cp "$T/stalker.js.bak" inject/stalker.js
cat > "$T/mobile-overflow.mjs" <<'EOF'
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const root = process.argv[2];
const require = createRequire(path.join(root, "package.json"));
const { chromium } = require("playwright-core");
const { injectStalker } = await import(pathToFileURL(path.join(root, "inject/index.mjs")));
const { chromeOption, domQuiet, performStep } = await import(pathToFileURL(path.join(root, "lib/browser.mjs")));

const browser = await chromium.launch({ ...chromeOption(process.env), args: ["--no-sandbox"] });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await injectStalker(context, { viewportWidth: 390 });
  const page = await context.newPage();
  const wide = '<meta name="viewport" content="width=561,initial-scale=1"><style>html,body{margin:0;width:561px;overflow-x:hidden}</style><div data-testid="screen.wide" data-state="ready"><div style="width:561px;height:20px">x</div></div>';
  await page.goto("data:text/html," + encodeURIComponent(wide));
  await domQuiet(page, 100, 1000);
  const info = await page.evaluate(() => window.stalker.page());
  if (!(info.clientWidth > 390 && info.scrollWidth === info.clientWidth)) throw new Error(`control did not reproduce hidden mobile overflow: ${JSON.stringify(info)}`);
  if (!info.overflowX) throw new Error(`overflowX is false on a 561px page in a 390px viewport: ${JSON.stringify(info)}`);
  const geometryError = await performStep(page, "data:", { kind: "geometry", target: true }).then(() => null, (error) => error.message);
  if (!geometryError?.includes("horizontal overflow 561 > 390")) throw new Error(`geometry did not name the mobile overflow: ${geometryError}`);
  await context.close();

  const changingContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await injectStalker(changingContext, { viewportWidth: 390 });
  const changingPage = await changingContext.newPage();
  const changing = '<meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0}</style><div id="x" style="width:360px;height:20px">x</div><script>window.addEventListener("load", () => { for (const [index, width] of [460, 561].entries()) setTimeout(() => { document.getElementById("x").style.width = `${width}px`; }, 150 * (index + 1)); });</scr' + 'ipt>';
  await changingPage.goto("data:text/html," + encodeURIComponent(changing));
  const started = Date.now();
  await domQuiet(changingPage, 150, 2000);
  const quietMs = Date.now() - started;
  const after = await changingPage.evaluate(() => window.stalker.page());
  if (quietMs < 250) throw new Error(`domQuiet returned before the mutations finished after ${quietMs} ms`);
  if (!(after.scrollWidth > 500 && after.overflowX)) throw new Error(`the measurement did not wait for the final layout: ${JSON.stringify(after)}`);
  await changingContext.close();
} finally {
  await browser.close();
}
EOF
green "mobile emulation: overflowX measured against the configured viewport after the layout settles" node "$T/mobile-overflow.mjs" "$ROOT"
cat > "$T/svg-scheme.mjs" <<'EOF'
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const root = process.argv[2];
const require = createRequire(path.join(root, "package.json"));
const { chromium } = require("playwright-core");
const { injectStalker } = await import(pathToFileURL(path.join(root, "inject/index.mjs")));
const { chromeOption } = await import(pathToFileURL(path.join(root, "lib/browser.mjs")));

// The scheme of agent-braille#14: a round, a diagonal, a <use> and a nested-<svg> symbol, a neighbouring figure
// over the corner of each box, HTML in a foreignObject, and a dialog to put over a symbol.
const scheme = `<style>html,body{margin:0}</style>
<svg xmlns="http://www.w3.org/2000/svg" width="560" height="300" viewBox="0 0 560 300">
  <rect width="560" height="300" fill="#eee"/>
  <defs><g id="fan-symbol"><circle r="20"/><circle r="7" fill="#fff"/></g></defs>
  <g data-testid="pump" role="button" aria-label="Pump" tabindex="0"><title>Pump</title><circle cx="80" cy="100" r="40"/></g>
  <rect data-testid="pipe" x="100" y="134" width="100" height="10"/>
  <g data-testid="valve" role="button" aria-label="Valve" transform="rotate(45 250 100)"><rect x="215" y="85" width="70" height="30"/></g>
  <rect data-testid="hose" x="270" y="128" width="130" height="12"/>
  <g data-testid="fan" role="button" aria-label="Fan"><use href="#fan-symbol" x="450" y="100"/></g>
  <rect data-testid="duct" x="440" y="110" width="100" height="10"/>
  <svg x="280" y="160" width="200" height="100" viewBox="0 0 400 200"><g data-testid="lamp" role="button" aria-label="Lamp"><circle cx="100" cy="100" r="60"/></g><rect data-testid="cable" x="130" y="150" width="200" height="20"/></svg>
  <foreignObject x="10" y="10" width="120" height="30"><button data-testid="html" xmlns="http://www.w3.org/1999/xhtml">HTML</button></foreignObject>
</svg>
<div data-testid="dialog" role="dialog" aria-label="Equipment" style="display:none;position:absolute;background:#ccc"></div>`;
/** A symbol and the neighbouring figure that lies over the corner of its box. */
const SYMBOLS = [["pump", "pipe"], ["valve", "hose"], ["fan", "duct"], ["lamp", "cable"]];
const CHAIN = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"];
const chainOf = (testid) => CHAIN.map((type) => `${testid}:${type}`);
const DIALOG = [{ testid: "dialog", role: "dialog", name: "Equipment", tag: "div" }];
const COVERED = { ok: false, error: "occluded", occludedBy: DIALOG };

const browser = await chromium.launch({ ...chromeOption(process.env), args: ["--no-sandbox"] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await injectStalker(context, { viewportWidth: 1440 });
  const page = await context.newPage();
  await page.goto("data:text/html," + encodeURIComponent(scheme));
  await page.evaluate((types) => {
    window.__events = [];
    for (const el of document.querySelectorAll("[data-testid]")) {
      for (const type of types) el.addEventListener(type, (event) => window.__events.push(`${el.getAttribute("data-testid")}:${event.type}`));
    }
  }, CHAIN);
  const probe = await page.evaluate((symbols) => {
    // what lies at the center and at the bottom-right corner of a symbol's box: the symbol itself, or who is on top
    const top = (testid, where) => {
      const el = document.querySelector(`[data-testid="${testid}"]`);
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(where === "center" ? r.x + r.width / 2 : r.right - 1, where === "center" ? r.y + r.height / 2 : r.bottom - 1);
      return hit.closest(`[data-testid="${testid}"]`) === el ? testid : hit.getAttribute("data-testid") ?? hit.tagName.toLowerCase();
    };
    return symbols.map(([testid, figure]) => ({ testid, figure, center: top(testid, "center"), corner: top(testid, "corner"), covers: window.stalker.find({ testid })[0].occludedBy }));
  }, SYMBOLS);
  // the control reproduces the issue: the center is the symbol's own, a neighbouring figure of the same scheme lies over the corner
  const geometry = probe.every(({ testid, figure, center, corner }) => center === testid && corner === figure);
  if (!geometry) throw new Error(`control did not reproduce the scheme: ${JSON.stringify(probe)}`);
  const covered = probe.filter((one) => one.covers.length);
  if (covered.length) throw new Error(`a neighbouring figure over the corner is reported as a cover: ${JSON.stringify(covered)}`);
  const acted = await page.evaluate((symbols) => ({
    results: [window.stalker.act("html", "click"), ...symbols.map(([testid]) => window.stalker.act(testid, "click"))],
    events: window.__events,
  }), SYMBOLS);
  if (JSON.stringify(acted.results) !== JSON.stringify(acted.results.map(() => ({ ok: true })))) throw new Error(`act on a symbol of the scheme: ${JSON.stringify(acted.results)}`);
  if (JSON.stringify(acted.events) !== JSON.stringify([chainOf("html"), ...SYMBOLS.map(([testid]) => chainOf(testid))].flat())) throw new Error(`the page did not get the user's path: ${JSON.stringify(acted.events)}`);
  const dialog = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="dialog"]');
    const place = (x, y, w, h) => Object.assign(el.style, { display: "block", left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    const judge = () => ({ by: window.stalker.find({ testid: "pump" })[0].occludedBy, act: window.stalker.act("pump", "click") });
    window.__events = [];
    place(60, 90, 40, 20); // over the center of the pump
    const center = judge();
    place(100, 120, 20, 20); // over the bottom-right corner of its box only
    const corner = judge();
    el.style.display = "none";
    return { center, corner, gone: window.stalker.act("pump", "click"), events: window.__events };
  });
  if (JSON.stringify(dialog.center) !== JSON.stringify({ by: DIALOG, act: COVERED })) throw new Error(`a dialog over the center: ${JSON.stringify(dialog.center)}`);
  if (JSON.stringify(dialog.corner) !== JSON.stringify({ by: DIALOG, act: COVERED })) throw new Error(`a dialog over a corner: ${JSON.stringify(dialog.corner)}`);
  if (JSON.stringify([dialog.gone, dialog.events]) !== JSON.stringify([{ ok: true }, chainOf("pump")])) throw new Error(`after the dialog is gone: ${JSON.stringify(dialog)}`);
  await context.close();
} finally {
  await browser.close();
}
EOF
green "SVG scheme: a symbol is clicked, a neighbour over the corner of its box is no cover, a dialog over it is" node "$T/svg-scheme.mjs" "$ROOT"
(cd $EX && npx vite build --outDir dist --emptyOutDir --logLevel error) >/dev/null 2>&1
green "the one build: API not in it" $BR check-build $EX/dist disabled
red "control: enabled is never expected" "never carries" $BR check-build $EX/dist enabled
rm -rf $EX/dist-on; cp -r $EX/dist $EX/dist-on; cp inject/stalker.js $EX/dist-on/assets/stalker.js
red "control: a build that carries the runtime" "present" $BR check-build $EX/dist-on disabled
red "control: no build proves nothing" "no build" $BR check-build "$T/none" disabled

RUN="$BR run --base $BASE --out $T/runs"
serve dist
green "people-add, live backend, API recorded" $RUN $EX/scenarios/people-add.json --record-api "$T/api"
serve dist
green "navigation, hidden duplicate testid" $RUN $EX/scenarios/people-navigation.json
serve dist
red "control: server refusal named" "name_rejected" $RUN $EX/scenarios/_control-api-refusal.json
started=$SECONDS
red "control: a failed request ends the wait, named" "name_rejected" $RUN $EX/scenarios/_control-api-wait.json
if [ $((SECONDS - started)) -lt 15 ]; then ok "control: the wait ended within 15 s"; else fail "control: the wait took $((SECONDS - started)) s"; fi
started=$SECONDS
red "control: a request failed a step earlier ends the wait, named" "name_rejected" $RUN $EX/scenarios/_control-api-earlier.json
if [ $((SECONDS - started)) -lt 15 ]; then ok "control: that wait ended within 15 s"; else fail "control: that wait took $((SECONDS - started)) s"; fi
red "control: browser missing is named" "the browser did not start" env BRAILLE_CHROME=/nonexistent $RUN $EX/scenarios/_control-label-required.json
red "control: required label differs" "Current" $RUN $EX/scenarios/_control-label-required.json

serve dist
red "control: covered button, real browser, cover named" "is covered: .*open dialog: \"New person\"" $RUN $EX/scenarios/_control-covered-button.json

# Replay: the server's memory is empty and a POST would change it; green must come from the file alone.
serve dist
green "replay from the recording" $RUN $EX/scenarios/people-add.json --replay-api "$T/api"
mkdir -p "$T/api-cut"
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('$T/api/people-add.json'));d.calls=d.calls.filter(c=>c.method==='GET');fs.writeFileSync('$T/api-cut/people-add.json',JSON.stringify(d))"
red "control: request missing from the recording" "POST /api/people" $RUN $EX/scenarios/people-add.json --replay-api "$T/api-cut"

serve dist
$BR mutate $EX/scenarios/people-add.json --base "$BASE" --replay-api "$T/api" --out "$T/mutate" > "$T/m" 2>&1
if grep -q '^caught     500 POST /api/people' "$T/m"; then ok "mutate: a broken save is caught"; else fail "mutate: save"; cat "$T/m"; fi
mkdir -p "$T/weak-dir"; python3 -c "
import json;d=json.load(open('$EX/scenarios/people-add.json'));d['name']='weak';d['steps']=d['steps'][:1]+[{'wait':'People'}]
json.dump(d,open('$T/weak.json','w'))
r=json.load(open('$T/api/people-add.json'));r['scenario']='weak';json.dump(r,open('$T/weak-dir/weak.json','w'))"
serve dist
if $BR mutate "$T/weak.json" --base "$BASE" --replay-api "$T/weak-dir" --out "$T/mutate2" --strict > "$T/m2" 2>&1; then fail "mutate: a weak scenario passed strict"; cat "$T/m2"; elif grep -q 'NOT CAUGHT 500 POST /api/people' "$T/m2"; then ok "control: mutate reports a scenario that never saves"; else fail "control: mutate"; cat "$T/m2"; fi

# The data layer: a refusal the page tells about is not a sensor finding; the same refusal with the alert gone is.
serve dist
$RUN $EX/scenarios/_control-api-refusal.json --sensors > "$T/o" 2>&1
if grep -q "said nothing" "$T/o" $(find "$T/runs" -name report.json 2>/dev/null); then fail "sensors: a told refusal reported as silent"; cat "$T/o"; else ok "sensors: a told refusal is not a finding"; fi
green "sensors: people-add stays green" $RUN $EX/scenarios/people-add.json --sensors
rm -rf $EX/dist-silent; cp -r $EX/dist $EX/dist-silent
sed -i 's/role:"alert"/role:"note"/g' $EX/dist-silent/assets/*.js
if grep -q 'role:"note"' $EX/dist-silent/assets/*.js; then ok "alert really removed"; else fail "alert not removed"; fi
serve dist-silent
red "control: sensors name a silent refused save" "POST /api/people -> 422) and the page said nothing" $RUN $EX/scenarios/_control-api-refusal.json --sensors

# A renamed label the requirement does not quote stays green.
rm -f $EX/dist-renamed/assets/* 2>/dev/null
mkdir -p $EX/dist-renamed; cp -r $EX/dist/. $EX/dist-renamed/
sed -i 's/"Archive"/"Stored"/g' $EX/dist-renamed/assets/*.js
serve dist-renamed
if grep -q '"Stored"' $EX/dist-renamed/assets/*.js; then ok "label really renamed"; else fail "label not renamed"; fi
green "control: renamed label, scenario stays green" $RUN $EX/scenarios/people-navigation.json

serve dist
cd "$T"
green "session: start" $BR start --base "$BASE"
$BR step '{"goto": "/"}' > s1
if grep -q '"people.add"' s1; then ok "session: observed names the button"; else fail "observed"; cat s1; fi
if grep -q 'GET /api/people 200' s1; then ok "session: the answer names the step's requests"; else fail "no api in the answer"; cat s1; fi
if grep -q '"text"' s1 && grep -q 'People' s1; then ok "session: the answer holds the visible text"; else fail "no text in the answer"; cat s1; fi
if grep -q '"after"' s1; then ok "session: after taken from what was seen"; else fail "after not recorded"; fi
red "session: no such button" "people.nope" $BR step '{"click": {"testid": "people.nope"}, "after": {"state": "ready"}}'
green "session: a click that did not land keeps the session" $BR step '{"click": {"testid": "people.add", "item": "Add person"}}'
red "session: after that did not come true, only goto" "goto" sh -c "$BR step '{\"press\": \"Escape\", \"after\": {\"shown\": [\"people.nope\"], \"within\": 1}}'; $BR step '{\"press\": \"Escape\"}'"
green "session: goto lifts it" $BR step '{"goto": "/"}'
$BR step '{"goto": "/"}' >/dev/null; $BR step '{"click": {"testid": "people.add", "item": "Add person"}}' >/dev/null; $BR step '{"fill": {"label": "Name"}, "value": "boom"}' >/dev/null; $BR step '{"click": {"testid": "people.role"}}' >/dev/null; $BR step '{"click": {"role": "option", "name": "Designer"}}' >/dev/null
$BR step '{"click": {"testid": "people.save"}}' > s2
if grep -q '"notices"' s2 && grep -q 'Not saved' s2; then ok "session: an alert is in notices"; else fail "no notices"; cat s2; fi
if grep -q '"contradictions"' s2 && grep -q 'POST /api/people 422' s2; then ok "session: ready with a failed request is a contradiction"; else fail "no contradiction"; cat s2; fi
$BR step '{"goto": "/"}' >/dev/null; $BR step '{"click": {"testid": "people.add", "item": "Add person"}}' >/dev/null
started=$SECONDS; $BR step '{"fill": "Role", "value": "Engineer"}' > s3
if grep -q 'is a list' s3 && [ $((SECONDS - started)) -lt 5 ]; then ok "session: a list refuses typing at once"; else fail "a list"; cat s3; fi
green "session: close" $BR close
cd "$ROOT"
echo; if [ "$FAILS" = 0 ]; then echo "ALL GREEN"; else echo "RED: $FAILS"; fi
exit "$FAILS"
