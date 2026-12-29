// Managed by agent-braille: update with `braille install`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  actOn,
  ariaStateOf,
  computeLayout,
  describeElement,
  findInfos,
  implInfoOf,
  nameOf,
  occludedByOf,
  pageInfoOf,
  roleOf,
  screenInfoOf,
  textOf,
} from "./inspect";

/** jsdom does not compute geometry: boxes are set by hand. */
function stubRect(el: Element, x: number, y: number, w: number, h: number) {
  el.getBoundingClientRect = () =>
    ({ x, y, width: w, height: h, left: x, top: y, right: x + w, bottom: y + h, toJSON: () => ({}) }) as DOMRect;
}

/** What lies on top of a point: substituted for `elementFromPoint`. */
function stubTopmost(pick: (x: number, y: number) => Element | null) {
  document.elementFromPoint = vi.fn(pick);
}

beforeEach(() => {
  document.body.innerHTML = "";
  Object.defineProperty(window, "innerWidth", { value: 1000, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
});

afterEach(() => {
  // @ts-expect-error jsdom does not define elementFromPoint; remove the stub
  delete document.elementFromPoint;
});

describe("role, name and ARIA state", () => {
  it("role: explicit, implicit by tag, a link without href has no role", () => {
    document.body.innerHTML = `<button id="b"></button><a id="a1" href="/x"></a><a id="a2"></a><div id="d" role="tab"></div><input id="i" type="checkbox"><textarea id="t"></textarea>`;
    const role = (id: string) => roleOf(document.getElementById(id)!);
    expect(role("b")).toBe("button");
    expect(role("a1")).toBe("link");
    expect(role("a2")).toBeNull();
    expect(role("d")).toBe("tab");
    expect(role("i")).toBe("checkbox");
    expect(role("t")).toBe("textbox");
  });

  it("name: aria-label wins over text, label[for] names the field", () => {
    document.body.innerHTML = `<button id="b" aria-label="Attach files">+</button><label for="f">Item topic</label><input id="f"><button id="c">  Create   item </button>`;
    expect(nameOf(document.getElementById("b")!)).toBe("Attach files");
    expect(nameOf(document.getElementById("f")!)).toBe("Item topic");
    expect(nameOf(document.getElementById("c")!)).toBe("Create item");
  });

  it("name: aria-hidden parts are left out, so a required field is named without its asterisk", () => {
    document.body.innerHTML = `<label for="g">Group <span aria-hidden="true">*</span></label><input id="g"><span id="l">Role<i aria-hidden="true"> *</i></span><button id="r" aria-labelledby="l"></button>`;
    expect(nameOf(document.getElementById("g")!)).toBe("Group");
    expect(nameOf(document.getElementById("r")!)).toBe("Role");
  });

  it("ARIA: disabled from the native attribute and aria-disabled, selected, expanded, busy, invalid", () => {
    document.body.innerHTML = `<button id="n" disabled></button><button id="a" aria-disabled="true"></button><button id="s" aria-selected="false" aria-expanded="true" aria-busy="true" aria-invalid="true"></button><button id="p"></button>`;
    expect(ariaStateOf(document.getElementById("n")!).disabled).toBe(true);
    expect(ariaStateOf(document.getElementById("a")!).disabled).toBe(true);
    expect(ariaStateOf(document.getElementById("s")!)).toEqual({
      disabled: false,
      selected: false,
      expanded: true,
      busy: true,
      invalid: true,
    });
    expect(ariaStateOf(document.getElementById("p")!)).toEqual({ disabled: false });
  });
});

describe("overlap", () => {
  function setup() {
    document.body.innerHTML = `<button id="target" data-testid="editor.save">Create</button><div id="cover" data-testid="cookie.banner" role="dialog" aria-label="Cookies"></div>`;
    const target = document.getElementById("target")!;
    const cover = document.getElementById("cover")!;
    stubRect(target, 100, 100, 80, 40);
    stubRect(cover, 0, 110, 1000, 100);
    return { target, cover };
  }

  it("control case: a button under a banner reports who covers it", () => {
    const { target, cover } = setup();
    // the banner lies over the bottom half of the button: the bottom corners and the center fall into it
    stubTopmost((_x, y) => (y >= 110 ? cover : target));
    const info = describeElement(target);
    expect(info.occludedBy).toHaveLength(1);
    expect(info.occludedBy[0]).toMatchObject({ testid: "cookie.banner", role: "dialog", name: "Cookies" });
  });

  it("an uncovered button gives an empty list", () => {
    const { target } = setup();
    stubTopmost(() => target);
    expect(occludedByOf(target)).toEqual([]);
  });

  it("an ancestor on top is clipping, not overlap", () => {
    const { target } = setup();
    stubTopmost(() => document.body);
    expect(occludedByOf(target)).toEqual([]);
  });

  it("outside the window elementFromPoint gives null and there is no overlap", () => {
    const { target } = setup();
    stubTopmost(() => null);
    expect(occludedByOf(target)).toEqual([]);
  });
});

describe("overlap on an SVG scheme", () => {
  /** A round symbol and figures that may lie over the corner of its box. jsdom has no layout: what lies on top is set by hand. */
  function setup() {
    document.body.innerHTML = `
      <svg>
        <g data-testid="pump" role="button" aria-label="Pump"><circle cx="80" cy="100" r="40"/></g>
        <rect data-testid="pipe" x="100" y="134" width="300" height="10"/>
        <svg><rect data-testid="hose" width="300" height="10"/></svg>
        <g role="menu"><rect data-testid="command" width="300" height="10"/></g>
      </svg>
      <svg><rect data-testid="icon" width="20" height="20"/></svg>
      <div data-testid="dialog" role="dialog" aria-label="Equipment"></div>
      <button data-testid="html">OK</button>`;
    const byTestid = (testid: string) => document.querySelector(`[data-testid="${testid}"]`)!;
    const pump = byTestid("pump");
    const html = byTestid("html");
    stubRect(pump, 40, 60, 80, 80);
    stubRect(html, 0, 0, 80, 20);
    return { pump, circle: pump.querySelector("circle")!, html, pipe: byTestid("pipe"), hose: byTestid("hose"), command: byTestid("command"), icon: byTestid("icon"), dialog: byTestid("dialog") };
  }

  /** One figure over the bottom-right corner of the pump's box; the rest of the box is the pump's own circle. */
  function overCorner(cover: Element, circle: Element) {
    stubTopmost((x, y) => (x >= 100 && y >= 130 ? cover : circle));
  }

  it("a neighbouring figure of the same scheme over the corner of a round symbol is not a cover, and the symbol is clicked", () => {
    const { pump, circle, pipe } = setup();
    overCorner(pipe, circle);
    expect(describeElement(pump).occludedBy).toEqual([]);
    const onClick = vi.fn();
    pump.addEventListener("click", onClick);
    expect(actOn(document, "pump", "click")).toEqual({ ok: true });
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("a figure in a nested <svg> belongs to the same scheme", () => {
    const { pump, circle, hose } = setup();
    overCorner(hose, circle);
    expect(occludedByOf(pump)).toEqual([]);
  });

  it("control case: the center under a neighbouring figure is a cover, in the same scheme too", () => {
    const { pump, circle, pipe } = setup();
    stubTopmost((x, y) => (x === 80 && y === 100 ? pipe : circle));
    expect(occludedByOf(pump)).toEqual([{ testid: "pipe", role: null, name: "", tag: "rect" }]);
  });

  it("control case: a corner under a foreign layer (a dialog, a menu) is a cover", () => {
    const { pump, circle, dialog, command } = setup();
    overCorner(dialog, circle);
    expect(occludedByOf(pump)).toEqual([{ testid: "dialog", role: "dialog", name: "Equipment", tag: "div" }]);
    // a menu drawn inside the scheme itself is a layer too
    overCorner(command, circle);
    expect(occludedByOf(pump)).toEqual([{ testid: "command", role: null, name: "", tag: "rect" }]);
  });

  it("control case: a figure of another scheme over the corner is a cover", () => {
    const { pump, circle, icon } = setup();
    overCorner(icon, circle);
    expect(occludedByOf(pump)).toEqual([{ testid: "icon", role: null, name: "", tag: "rect" }]);
  });

  it("control case: an HTML element with a corner under a figure of a scheme is covered", () => {
    const { html, icon } = setup();
    stubTopmost(x => (x >= 40 ? icon : html));
    expect(occludedByOf(html)).toEqual([{ testid: "icon", role: null, name: "", tag: "rect" }]);
  });
});

describe("box, viewport, clipping", () => {
  it("inViewport: true inside the window, false below it, false for a zero box", () => {
    document.body.innerHTML = `<i id="in"></i><i id="below"></i><i id="zero"></i>`;
    stubTopmost(() => null);
    const [inEl, below, zero] = ["in", "below", "zero"].map(id => document.getElementById(id)!);
    stubRect(inEl, 10, 10, 50, 20);
    stubRect(below, 10, 900, 50, 20);
    stubRect(zero, 10, 10, 0, 0);
    expect(describeElement(inEl).inViewport).toBe(true);
    expect(describeElement(below).inViewport).toBe(false);
    expect(describeElement(zero).inViewport).toBe(false);
  });

  it("a zero-size field with a caption (chip component) uses the caption box, and the caption is not an overlap", () => {
    document.body.innerHTML = `<input id="c" type="checkbox" data-testid="filters.assigned-only"><label id="l" for="c">Assigned only</label><input id="bare" type="checkbox">`;
    const [input, label, bare] = ["c", "l", "bare"].map(id => document.getElementById(id)!);
    stubRect(input, 0, 0, 0, 0);
    stubRect(label, 10, 10, 120, 30);
    stubRect(bare, 0, 0, 0, 0);
    stubTopmost(() => label);
    const info = describeElement(input);
    expect(info.rect).toEqual({ x: 10, y: 10, w: 120, h: 30 });
    expect(info.inViewport).toBe(true);
    expect(info.occludedBy).toEqual([]);
    // control case: without a caption the field stays invisible
    expect(describeElement(bare).inViewport).toBe(false);
  });

  it("clipped: an overflow ancestor cuts part of the element away", () => {
    document.body.innerHTML = `<div id="box" style="overflow: hidden"><span id="t">a very long caption</span></div>`;
    stubTopmost(() => null);
    const box = document.getElementById("box")!;
    const el = document.getElementById("t")!;
    stubRect(box, 0, 0, 40, 10);
    stubRect(el, 20, 0, 40, 10);
    expect(describeElement(el).clipped).toBe(true);
    // control case: inside the same ancestor the element is not clipped
    stubRect(el, 0, 0, 40, 10);
    expect(describeElement(el).clipped).toBe(false);
  });
});

describe("computeLayout", () => {
  it("a above b with a gap", () => {
    const l = computeLayout({ x: 0, y: 0, w: 100, h: 20 }, { x: 0, y: 50, w: 100, h: 20 });
    expect(l).toMatchObject({ aAbove: true, aBelow: false, gapY: 30, gapX: 0, distance: 30, overlaps: false, overlapArea: 0 });
  });

  it("an intersection gives an area and zero gaps", () => {
    const l = computeLayout({ x: 0, y: 0, w: 100, h: 100 }, { x: 50, y: 50, w: 100, h: 100 });
    expect(l).toMatchObject({ overlaps: true, overlapArea: 2500, gapX: 0, gapY: 0, aAbove: false, aLeftOf: false });
  });

  it("a left of b diagonally", () => {
    const l = computeLayout({ x: 0, y: 0, w: 10, h: 10 }, { x: 40, y: 30, w: 10, h: 10 });
    expect(l).toMatchObject({ aLeftOf: true, aAbove: true, gapX: 30, gapY: 20, distance: 36.1 });
  });
});

describe("screenInfoOf and find", () => {
  it("screen root, state, alert and elements", () => {
    document.body.innerHTML = `
      <div data-testid="screen.editor" data-state="error">
        <div role="alert">Failed to load</div>
        <button data-testid="editor.submit" disabled>Create</button>
        <span data-testid="editor.hidden" style="display:none">hidden</span>
      </div>`;
    stubTopmost(() => null);
    const screen = screenInfoOf(document)!;
    expect(screen.testid).toBe("screen.editor");
    expect(screen.name).toBe("editor");
    expect(screen.state).toBe("error");
    expect(screen.alerts).toEqual(["Failed to load"]);
    const submit = screen.elements.find(e => e.testid === "editor.submit")!;
    expect(submit).toMatchObject({ role: "button", name: "Create", aria: { disabled: true } });
    expect(screen.elements.find(e => e.testid === "editor.hidden")).toBeUndefined();
  });

  it("a notification in a portal outside the screen root ends up in alerts", () => {
    document.body.innerHTML = `
      <div data-testid="screen.editor" data-state="ready"><button>Build</button></div>
      <div class="notifications-root">
        <div role="alert">Choose a category first</div>
      </div>`;
    stubTopmost(() => null);
    expect(screenInfoOf(document)!.alerts).toEqual(["Choose a category first"]);
  });

  it("nested screens: the innermost is taken, the outer one is named in outerScreens", () => {
    document.body.innerHTML = `
      <div data-testid="screen.editor" data-state="ready">
        <div data-testid="screen.nested" data-state="loading">
          <button data-testid="nested.start">Start</button>
        </div>
      </div>`;
    stubTopmost(() => null);
    const screen = screenInfoOf(document)!;
    expect(screen.testid).toBe("screen.nested");
    expect(screen.state).toBe("loading");
    expect(screen.outerScreens).toEqual([{ testid: "screen.editor", state: "ready" }]);
    expect(screen.elements.map(e => e.testid)).toEqual(["nested.start"]);
  });

  it("find by text sees non-interactive elements too, keeping the deepest", () => {
    document.body.innerHTML = `<main><p id="p">Office <b id="b">closed</b> until Monday</p><button>Create</button></main>`;
    stubTopmost(() => null);
    const hits = findInfos(document, { text: "until Monday" });
    expect(hits).toHaveLength(1);
    expect(hits[0].text).toContain("Office closed");
    expect(findInfos(document, { text: "no such text" })).toEqual([]);
    const [a, b] = [findInfos(document, { text: "Office" })[0], findInfos(document, { text: "Create" })[0]];
    expect(a.domIndex).toBeLessThan(b.domIndex);
  });

  it("the field value and data-disabled end up in the description", () => {
    document.body.innerHTML = `<textarea data-testid="f">summary</textarea><button data-testid="b" data-disabled="true">x</button>`;
    stubTopmost(() => null);
    expect(findInfos(document, { testid: "f" })[0]).toMatchObject({ value: "summary", tag: "textarea", state: null });
    expect(findInfos(document, { testid: "b" })[0].aria.disabled).toBe(true);
  });

  it("control case: a password or secret-named field never exposes its value", () => {
    document.body.innerHTML = `
      <input data-testid="auth.password" type="password" value="p4ss">
      <input data-testid="auth.token" value="tok">
      <input data-testid="auth.login" value="ada">`;
    stubTopmost(() => null);
    expect(findInfos(document, { testid: "auth.password" })[0].value).toBeUndefined();
    expect(findInfos(document, { testid: "auth.token" })[0].value).toBeUndefined();
    expect(findInfos(document, { testid: "auth.login" })[0].value).toBe("ada");
  });

  it("no root - null", () => {
    document.body.innerHTML = `<button>x</button>`;
    expect(screenInfoOf(document)).toBeNull();
  });

  it("find: exact name by default, substring only with contains, by testid prefix", () => {
    document.body.innerHTML = `<button data-testid="row.1" aria-label="Open document">a</button><button data-testid="row.2">b</button><a href="/x" data-testid="nav.x">c</a>`;
    stubTopmost(() => null);
    expect(findInfos(document, { testid: "row.*" })).toHaveLength(2);
    expect(findInfos(document, { role: "button", name: "Open document" })).toHaveLength(1);
    expect(findInfos(document, { role: "button", name: "document" })).toEqual([]);
    expect(findInfos(document, { role: "button", name: "document", contains: true })).toHaveLength(1);
    expect(findInfos(document, { role: "link" })[0].testid).toBe("nav.x");
    expect(findInfos(document, { testid: "row.9" })).toEqual([]);
  });

  it("textOf: the screen and portal text, hidden pieces left out; a target element or ambiguity", () => {
    document.body.innerHTML = `
      <div data-testid="screen.people" data-state="ready">People <button data-testid="people.add">Add</button><span hidden>secret</span></div>
      <div role="dialog">Open dialog</div>`;
    stubTopmost(() => null);
    expect(textOf(document)).toEqual({ ok: true, text: "People Add Open dialog" });
    expect(textOf(document, "people.add")).toEqual({ ok: true, text: "Add" });
    expect(textOf(document, "people.nope")).toEqual({ ok: false, error: "not_found" });
  });

  it("implInfoOf counts data-impl marks and names unmarked controls", () => {
    document.body.innerHTML = `
      <div data-testid="screen.people" data-state="ready">
        <button data-testid="people.save" data-impl="live">Save</button>
        <button data-testid="people.search" data-impl="mock">Search</button>
        <button data-testid="people.export">Export</button>
      </div>`;
    stubTopmost(() => null);
    expect(implInfoOf(document)).toMatchObject({ live: 1, mock: 1, stub: 0, unmarked: ["people.export"] });
  });

  it("pageInfoOf reports document size and horizontal overflow", () => {
    Object.defineProperty(document.documentElement, "scrollWidth", { value: 1200, configurable: true });
    Object.defineProperty(document.documentElement, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(document.documentElement, "scrollHeight", { value: 900, configurable: true });
    Object.defineProperty(document.documentElement, "clientHeight", { value: 800, configurable: true });
    expect(pageInfoOf(document, 1000)).toEqual({ scrollWidth: 1200, clientWidth: 1000, scrollHeight: 900, clientHeight: 800, overflowX: true });
  });

  it("pageInfoOf measures overflow against the viewport width given by the runner", () => {
    Object.defineProperty(document.documentElement, "scrollWidth", { value: 561, configurable: true });
    Object.defineProperty(document.documentElement, "clientWidth", { value: 561, configurable: true });
    Object.defineProperty(document.documentElement, "scrollHeight", { value: 900, configurable: true });
    Object.defineProperty(document.documentElement, "clientHeight", { value: 800, configurable: true });
    expect(pageInfoOf(document, 600).overflowX).toBe(false);
    expect(pageInfoOf(document, 390).overflowX).toBe(true);
    expect(() => pageInfoOf(document, 0)).toThrow("viewportWidth is a positive number");
  });
});

describe("actOn", () => {
  it("click on a free button calls the handler", () => {
    document.body.innerHTML = `<button data-testid="b">OK</button>`;
    stubTopmost(() => null);
    const onClick = vi.fn();
    document.querySelector("button")!.addEventListener("click", onClick);
    expect(actOn(document, "b", "click")).toEqual({ ok: true });
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("an SVG symbol (<g role=\"button\">) is clicked: the listener gets the chain and click, the answer is ok", () => {
    document.body.innerHTML = `<svg><g data-testid="pump" role="button" aria-label="Pump"><circle cx="80" cy="100" r="40"/></g></svg>`;
    const pump = document.querySelector("g")!;
    stubTopmost(() => pump.firstElementChild!);
    const seen: Event[] = [];
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      pump.addEventListener(type, event => seen.push(event));
    }
    expect(actOn(document, "pump", "click")).toEqual({ ok: true });
    expect(seen.map(event => event.type)).toEqual(["pointerdown", "mousedown", "pointerup", "mouseup", "click"]);
    const click = seen[4] as MouseEvent;
    expect(click).toBeInstanceOf(MouseEvent);
    expect([click.bubbles, click.cancelable]).toEqual([true, true]);
  });

  it("control case: click on a covered button is rejected with the name of the covering element", () => {
    document.body.innerHTML = `<button id="t" data-testid="b">OK</button><div id="c" data-testid="overlay" aria-label="Window"></div>`;
    const target = document.getElementById("t")!;
    const cover = document.getElementById("c")!;
    stubRect(target, 0, 0, 50, 20);
    stubTopmost(() => cover);
    const onClick = vi.fn();
    target.addEventListener("click", onClick);
    const result = actOn(document, "b", "click");
    expect(result).toMatchObject({ ok: false, error: "occluded" });
    expect(result.ok === false && result.occludedBy?.[0].name).toBe("Window");
    expect(onClick).not.toHaveBeenCalled();
  });

  function sameNameTwice() {
    document.body.innerHTML = `<button id="page">Archive</button><div id="overlay"></div><div role="dialog"><button id="dialog">Archive</button></div>`;
    const beneath = document.getElementById("page")!;
    const inDialog = document.getElementById("dialog")!;
    stubRect(beneath, 0, 0, 80, 20);
    stubRect(inDialog, 200, 200, 80, 20);
    const clicked: string[] = [];
    for (const el of [beneath, inDialog]) el.addEventListener("click", () => clicked.push(el.id));
    return { beneath, inDialog, clicked };
  }

  it("the same button in a dialog and beneath its overlay: the reachable one is clicked", () => {
    const { inDialog, clicked } = sameNameTwice();
    const overlay = document.getElementById("overlay")!;
    stubTopmost((x) => (x >= 200 ? inDialog : overlay));
    expect(actOn(document, { role: "button", name: "Archive" }, "click")).toEqual({ ok: true });
    expect(clicked).toEqual(["dialog"]);
  });

  it("control case: two reachable matches stay ambiguous", () => {
    const { beneath, inDialog, clicked } = sameNameTwice();
    stubTopmost((x) => (x >= 200 ? inDialog : beneath));
    expect(actOn(document, { role: "button", name: "Archive" }, "click")).toEqual({ ok: false, error: "ambiguous" });
    expect(clicked).toEqual([]);
  });

  it("control case: a match below the fold is not covered and stays ambiguous", () => {
    const { beneath, inDialog, clicked } = sameNameTwice();
    stubRect(beneath, 0, 5000, 80, 20);
    stubTopmost((_x, y) => (y > 768 ? null : inDialog));
    expect(actOn(document, { role: "button", name: "Archive" }, "click")).toEqual({ ok: false, error: "ambiguous" });
    expect(clicked).toEqual([]);
  });

  it("a disabled button and an unknown testid", () => {
    document.body.innerHTML = `<button data-testid="b" disabled>OK</button>`;
    expect(actOn(document, "b", "click")).toEqual({ ok: false, error: "disabled" });
    expect(actOn(document, "nope", "click")).toEqual({ ok: false, error: "not_found" });
  });

  it("act by role and exact name; a substring query needs contains", () => {
    document.body.innerHTML = `<button data-testid="save">Save</button><button data-testid="draft">Save draft</button>`;
    stubTopmost(() => null);
    const onClick = vi.fn();
    document.querySelector('[data-testid="save"]')!.addEventListener("click", onClick);
    expect(actOn(document, { role: "button", name: "Save" }, "click")).toEqual({ ok: true });
    expect(onClick).toHaveBeenCalledOnce();
    expect(actOn(document, { role: "button", name: "Save", contains: true }, "click")).toEqual({ ok: false, error: "ambiguous" });
  });

  it("control case: two elements matching one target reject the action as ambiguous", () => {
    document.body.innerHTML = `<button data-testid="row.save">Save</button><button data-testid="row.save">Save</button>`;
    stubTopmost(() => null);
    expect(actOn(document, "row.save", "click")).toEqual({ ok: false, error: "ambiguous" });
  });

  it("type sets the value and sends input; clear empties it", () => {
    document.body.innerHTML = `<textarea data-testid="f"></textarea>`;
    const field = document.querySelector("textarea")!;
    const onInput = vi.fn();
    field.addEventListener("input", onInput);
    expect(actOn(document, "f", "type", "topic")).toEqual({ ok: true });
    expect(field.value).toBe("topic");
    expect(actOn(document, "f", "clear")).toEqual({ ok: true });
    expect(field.value).toBe("");
    expect(onInput).toHaveBeenCalledTimes(2);
  });

  it("control case: type and clear on a read-only field are unsupported and keep the value", () => {
    document.body.innerHTML = `<input data-testid="f" readonly value="Admin">`;
    const field = document.querySelector("input")!;
    expect(actOn(document, "f", "type", "Editor")).toEqual({ ok: false, error: "unsupported" });
    expect(actOn(document, "f", "clear")).toEqual({ ok: false, error: "unsupported" });
    expect(field.value).toBe("Admin");
  });

  it("select sets the value on a select and sends change", () => {
    document.body.innerHTML = `<select data-testid="s"><option value="a">A</option><option value="b">B</option></select>`;
    const select = document.querySelector("select")!;
    const onChange = vi.fn();
    select.addEventListener("change", onChange);
    expect(actOn(document, "s", "select", "b")).toEqual({ ok: true });
    expect(select.value).toBe("b");
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("type on a button is not supported", () => {
    document.body.innerHTML = `<button data-testid="b">x</button>`;
    expect(actOn(document, "b", "type", "x")).toEqual({ ok: false, error: "unsupported" });
  });
});

describe("screen layers and facts", () => {
  it("an open list and a dialog are in overlays; a zero-size list is not", () => {
    document.body.innerHTML = `
      <div data-testid="screen.people" data-state="ready"><button>Assign</button></div>
      <div role="listbox" aria-label="People" id="open"></div>
      <div role="listbox" aria-label="Hidden" id="closed"></div>
      <div role="dialog" data-testid="assign.dialog"><h2>Assignment</h2></div>`;
    stubRect(document.getElementById("open")!, 0, 0, 300, 200);
    stubRect(document.querySelector('[role="dialog"]')!, 0, 0, 600, 400);
    const overlays = screenInfoOf(document)!.overlays;
    expect(overlays).toEqual([
      { role: "listbox", name: "People", testid: null },
      { role: "dialog", name: "Assignment", testid: "assign.dialog" },
    ]);
  });

  it("screen facts by data-fact; without them - an empty object", () => {
    document.body.innerHTML = `<div data-testid="screen.viewer" data-state="ready"></div>`;
    expect(screenInfoOf(document)!.facts).toEqual({});
    document.body.innerHTML = `
      <div data-testid="screen.viewer" data-state="ready">
        <div data-fact="mode" data-fact-value="preview"><div data-fact="step" data-fact-value="4"></div></div>
      </div>`;
    expect(screenInfoOf(document)!.facts).toEqual({ mode: "preview", step: "4" });
  });
});
