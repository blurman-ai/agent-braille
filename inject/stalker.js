// Built by agent-braille (braille build-inject) from runtime/, agent-braille.v4. Do not edit: rebuild.
(() => {
  // app/registry.ts
  function stalkerExtensions(win = window) {
    var _a, _b;
    win.__stalkerExtensions ?? (win.__stalkerExtensions = { busy: {}, data: {} });
    (_a = win.__stalkerExtensions).busy ?? (_a.busy = {});
    (_b = win.__stalkerExtensions).data ?? (_b.data = {});
    return win.__stalkerExtensions;
  }

  // runtime/busy.ts
  function busyOf(doc) {
    const busy = {};
    const win = doc.defaultView ?? window;
    for (const [name, source] of Object.entries(stalkerExtensions(win).busy)) {
      const count = source();
      if (count > 0) busy[name] = count;
    }
    const animations = doc.getAnimations?.().filter((a) => a.playState === "running" && isFinite(endOf(a))).length ?? 0;
    if (animations > 0) busy.animations = animations;
    return busy;
  }
  function endOf(animation) {
    const end = animation.effect?.getComputedTiming().endTime;
    return typeof end === "number" ? end : Number.POSITIVE_INFINITY;
  }
  function dataOf(win = window) {
    const data = {};
    for (const [name, source] of Object.entries(stalkerExtensions(win).data)) data[name] = source();
    return data;
  }

  // runtime/errorsLog.ts
  var MAX_ENTRIES = 200;
  function startErrorsLog(win) {
    let entries = [];
    const disposers = [];
    const push = (entry) => {
      entries.push({ ...entry, path: win.location.pathname, at: Date.now() });
      if (entries.length > MAX_ENTRIES) entries.shift();
    };
    const originalConsoleError = win.console.error;
    win.console.error = (...args) => {
      push({ kind: "console", message: args.map(stringify).join(" ").slice(0, 500) });
      originalConsoleError.apply(win.console, args);
    };
    disposers.push(() => {
      win.console.error = originalConsoleError;
    });
    const onError = (event) => push({ kind: "exception", message: String(event.message).slice(0, 500) });
    const onRejection = (event) => push({ kind: "rejection", message: stringify(event.reason).slice(0, 500) });
    win.addEventListener("error", onError);
    win.addEventListener("unhandledrejection", onRejection);
    disposers.push(() => {
      win.removeEventListener("error", onError);
      win.removeEventListener("unhandledrejection", onRejection);
    });
    if (typeof win.fetch === "function") {
      const originalFetch = win.fetch;
      win.fetch = async (...args) => {
        const method = (args[1]?.method ?? (args[0] instanceof Request ? args[0].method : "GET")).toUpperCase();
        const url = args[0] instanceof Request ? args[0].url : String(args[0]);
        try {
          const response = await originalFetch.apply(win, args);
          if (response.status >= 400) {
            const code = errorCodeOf(await response.clone().text().catch(() => ""));
            push({
              kind: "request",
              message: `${method} ${url} -> ${response.status}${code ? ` ${code}` : ""}`,
              method,
              url,
              status: response.status,
              ...code ? { code } : {}
            });
          }
          return response;
        } catch (error) {
          push({ kind: "request", message: `${method} ${url} -> ${stringify(error)}`, method, url, status: 0 });
          throw error;
        }
      };
      disposers.push(() => {
        win.fetch = originalFetch;
      });
    }
    const xhrProto = win.XMLHttpRequest?.prototype;
    if (xhrProto) {
      const originalOpen = xhrProto.open;
      const originalSend = xhrProto.send;
      xhrProto.open = function(method, url, ...rest) {
        this.__stalkerReq = { method: method.toUpperCase(), url: String(url) };
        return originalOpen.call(this, method, url, ...rest);
      };
      xhrProto.send = function(body) {
        this.addEventListener("loadend", () => {
          const req = this.__stalkerReq;
          if (!req || this.status > 0 && this.status < 400) return;
          const text = this.responseType === "" || this.responseType === "text" ? this.responseText : "";
          const code = errorCodeOf(text || (this.responseType === "json" ? stringify(this.response) : ""));
          push({
            kind: "request",
            message: `${req.method} ${req.url} -> ${this.status}${code ? ` ${code}` : ""}`,
            method: req.method,
            url: req.url,
            status: this.status,
            ...code ? { code } : {}
          });
        });
        return originalSend.call(this, body);
      };
      disposers.push(() => {
        xhrProto.open = originalOpen;
        xhrProto.send = originalSend;
      });
    }
    return {
      read: (options) => {
        const out = entries.slice();
        if (options?.clear) entries = [];
        return out;
      },
      dispose: () => disposers.reverse().forEach((d) => d())
    };
  }
  function errorCodeOf(text) {
    if (!text || text.length > 2e4) return void 0;
    try {
      const body = JSON.parse(text);
      const code = body?.detail?.code ?? body?.code;
      return typeof code === "string" && code ? code.slice(0, 80) : void 0;
    } catch {
      return void 0;
    }
  }
  function stringify(value) {
    if (value instanceof Error) return `${value.name}: ${value.message}`;
    if (typeof value === "string") return value;
    try {
      return JSON.stringify(value) ?? String(value);
    } catch {
      return String(value);
    }
  }

  // app/screenState.ts
  var SCREEN_TESTID_PREFIX = "screen.";
  var SCREEN_FACT_ATTR = "data-fact";
  var SCREEN_FACT_VALUE_ATTR = "data-fact-value";

  // runtime/inspect.ts
  var IMPLICIT_ROLES = {
    button: "button",
    select: "combobox",
    textarea: "textbox",
    a: "link",
    nav: "navigation",
    dialog: "dialog",
    li: "listitem",
    ul: "list",
    ol: "list",
    tr: "row",
    td: "cell",
    table: "table",
    main: "main",
    img: "img",
    progress: "progressbar",
    h1: "heading",
    h2: "heading",
    h3: "heading",
    h4: "heading",
    h5: "heading",
    h6: "heading"
  };
  var INPUT_ROLES = {
    checkbox: "checkbox",
    radio: "radio",
    range: "slider",
    button: "button",
    submit: "button",
    reset: "button",
    search: "searchbox"
  };
  function roleOf(el) {
    const explicit = el.getAttribute("role")?.trim().split(/\s+/)[0];
    if (explicit) return explicit;
    const tag = el.tagName.toLowerCase();
    if (tag === "a") return el.hasAttribute("href") ? "link" : null;
    if (tag === "input") {
      const type = (el.getAttribute("type") ?? "text").toLowerCase();
      return INPUT_ROLES[type] ?? "textbox";
    }
    return IMPLICIT_ROLES[tag] ?? null;
  }
  function squash(text) {
    return (text ?? "").replace(/\s+/g, " ").trim();
  }
  function visibleTextOf(el) {
    return squash(el.textContent);
  }
  function shownText(node) {
    if (!node) return "";
    if (node.nodeType === 3) return node.textContent ?? "";
    if (node instanceof Element && node.getAttribute("aria-hidden") === "true") return "";
    return Array.from(node.childNodes).map(shownText).join("");
  }
  function nameOf(el) {
    const doc = el.ownerDocument;
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      const joined = labelledBy.split(/\s+/).map((id2) => squash(shownText(doc.getElementById(id2)))).filter(Boolean).join(" ");
      if (joined) return joined;
    }
    const aria = squash(el.getAttribute("aria-label"));
    if (aria) return aria;
    const id = el.getAttribute("id");
    if (id) {
      const label = Array.from(doc.querySelectorAll("label")).find(
        (l) => l.getAttribute("for") === id
      );
      const text = squash(shownText(label));
      if (text) return text;
    }
    const wrapping = el.closest("label");
    if (wrapping && wrapping !== el) {
      const text = squash(shownText(wrapping));
      if (text) return text;
    }
    const alt = squash(el.getAttribute("alt"));
    if (alt) return alt;
    const tag = el.tagName.toLowerCase();
    const fromContent = tag === "input" || tag === "textarea" || tag === "select" ? "" : squash(shownText(el));
    if (fromContent) return fromContent;
    return squash(el.getAttribute("title")) || squash(el.getAttribute("placeholder"));
  }
  function boolAttr(el, name) {
    const raw = el.getAttribute(name);
    if (raw == null) return void 0;
    return raw === "true";
  }
  function ariaStateOf(el) {
    const state = {};
    const busy = boolAttr(el, "aria-busy");
    if (busy !== void 0) state.busy = busy;
    const invalid = el.getAttribute("aria-invalid");
    if (invalid != null) state.invalid = invalid !== "false";
    const supportsDisabled = "disabled" in el;
    const nativeDisabled = supportsDisabled && el.disabled === true;
    const ariaDisabled = boolAttr(el, "aria-disabled");
    if (supportsDisabled || ariaDisabled !== void 0) {
      state.disabled = nativeDisabled || ariaDisabled === true || el.hasAttribute("data-disabled");
    }
    const selected = boolAttr(el, "aria-selected");
    if (selected !== void 0) state.selected = selected;
    const current = el.getAttribute("aria-current");
    if (current != null && current !== "false") state.current = current;
    const expanded = boolAttr(el, "aria-expanded");
    if (expanded !== void 0) state.expanded = expanded;
    const checked = el.getAttribute("aria-checked");
    if (checked != null) state.checked = checked === "mixed" ? "mixed" : checked === "true";
    else if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
      state.checked = el.checked;
    }
    const pressed = el.getAttribute("aria-pressed");
    if (pressed != null) state.pressed = pressed === "mixed" ? "mixed" : pressed === "true";
    return state;
  }
  function rectOf(el) {
    const r = el.getBoundingClientRect();
    return { x: round(r.x), y: round(r.y), w: round(r.width), h: round(r.height) };
  }
  function exactRectOf(el) {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }
  function round(n) {
    return Math.round(n * 10) / 10;
  }
  function isInViewport(rect, win) {
    if (rect.w <= 0 || rect.h <= 0) return false;
    const vw = win?.innerWidth ?? 0;
    const vh = win?.innerHeight ?? 0;
    return rect.x < vw && rect.y < vh && rect.x + rect.w > 0 && rect.y + rect.h > 0;
  }
  function describeOccluder(el) {
    return {
      testid: el.getAttribute("data-testid"),
      role: roleOf(el),
      name: nameOf(el).slice(0, 80),
      tag: el.tagName.toLowerCase()
    };
  }
  function schemeOf(el) {
    let svg = el.closest("svg");
    while (svg?.parentElement?.closest("svg")) svg = svg.parentElement.closest("svg");
    return svg ?? null;
  }
  function occludedByOf(el, rect = exactRectOf(el)) {
    if (rect.w <= 0 || rect.h <= 0) return [];
    const doc = el.ownerDocument;
    const inset = Math.min(1, rect.w / 2, rect.h / 2);
    const center = [rect.x + rect.w / 2, rect.y + rect.h / 2];
    const corners = [
      [rect.x + inset, rect.y + inset],
      [rect.x + rect.w - inset, rect.y + inset],
      [rect.x + inset, rect.y + rect.h - inset],
      [rect.x + rect.w - inset, rect.y + rect.h - inset]
    ];
    const scheme = schemeOf(el);
    const found = /* @__PURE__ */ new Map();
    const add = (px, py, corner = false) => {
      const hit = doc.elementFromPoint(px, py);
      if (!hit || hit === el || el.contains(hit) || hit.contains(el)) return;
      if (corner && scheme && schemeOf(hit) === scheme) {
        const layer = hit.closest(OVERLAY_SELECTOR);
        if (!layer || layer.contains(el)) return;
      }
      if (!found.has(hit)) found.set(hit, describeOccluder(hit));
    };
    add(...center);
    for (const [px, py] of corners) add(px, py, true);
    return Array.from(found.values());
  }
  var SECRET_FIELD = /парол|pass(word|wd|code)?|secret|token|cookie|api[-_]?key/i;
  function namesSecret(el) {
    if (el instanceof HTMLInputElement && el.type === "password") return true;
    const marker = [
      el.getAttribute("name"),
      el.getAttribute("id"),
      el.getAttribute("data-testid"),
      el.getAttribute("aria-label"),
      el.getAttribute("placeholder"),
      nameOf(el)
    ].filter(Boolean).join(" ");
    return SECRET_FIELD.test(marker);
  }
  function valueOf(el) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) return void 0;
    return namesSecret(el) ? void 0 : el.value;
  }
  function visualBoxOf(el) {
    if (!(el instanceof HTMLInputElement)) return el;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
    const label = el.id && Array.from(el.ownerDocument.querySelectorAll("label")).find((l) => l.htmlFor === el.id) || el.closest("label");
    return label ?? el;
  }
  function clippedByAncestor(el, rect) {
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      const box = exactRectOf(parent);
      const clipping = (value) => ["hidden", "scroll", "auto", "clip"].includes(value);
      const clipsX = clipping(style.overflowX || style.overflow);
      const clipsY = clipping(style.overflowY || style.overflow);
      if (clipsX && (rect.x < box.x || rect.x + rect.w > box.x + box.w) || clipsY && (rect.y < box.y || rect.y + rect.h > box.y + box.h)) return true;
    }
    return false;
  }
  function describeElement(el) {
    const box = visualBoxOf(el);
    const rect = rectOf(box);
    const exact = exactRectOf(box);
    const value = valueOf(el);
    return {
      ...value === void 0 ? {} : { value },
      domIndex: Array.prototype.indexOf.call(el.ownerDocument.querySelectorAll("*"), el),
      testid: el.getAttribute("data-testid"),
      tag: el.tagName.toLowerCase(),
      state: el.getAttribute("data-state"),
      role: roleOf(el),
      name: nameOf(el),
      text: visibleTextOf(el).slice(0, 200),
      aria: ariaStateOf(el),
      rect,
      inViewport: isInViewport(rect, el.ownerDocument.defaultView),
      occludedBy: occludedByOf(box, exact),
      clipped: clippedByAncestor(el, exact),
      impl: el.getAttribute("data-impl")
    };
  }
  function matchesTestid(actual, wanted) {
    if (actual == null) return false;
    return wanted.endsWith("*") ? actual.startsWith(wanted.slice(0, -1)) : actual === wanted;
  }
  var norm = (s) => s.toLowerCase();
  function matchesQuery(el, query) {
    if (query.testid !== void 0 && !matchesTestid(el.getAttribute("data-testid"), query.testid)) {
      return false;
    }
    if (query.role !== void 0 && roleOf(el) !== query.role) return false;
    const name = nameOf(el);
    const nameMatches = query.contains === true ? norm(name).includes(norm(query.name ?? "")) : name === query.name;
    if (query.name !== void 0 && !nameMatches) return false;
    if (query.text !== void 0 && !norm(visibleTextOf(el)).includes(norm(query.text))) {
      return false;
    }
    return true;
  }
  function isRendered(el) {
    const win = el.ownerDocument.defaultView;
    if (!win) return true;
    const style = win.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  }
  var ELEMENT_SELECTOR = [
    "[data-testid]",
    "button",
    "a[href]",
    "input",
    "textarea",
    "select",
    '[role="button"]',
    '[role="tab"]',
    '[role="link"]',
    '[role="checkbox"]',
    '[role="menuitem"]',
    '[role="option"]',
    '[role="radio"]',
    '[role="radiogroup"]',
    '[role="switch"]',
    '[role="alert"]',
    "h1",
    "h2",
    "h3"
  ].join(",");
  function queryElements(root, query) {
    if (query?.text !== void 0) {
      const matched = Array.from(root.querySelectorAll("*")).filter((el) => matchesQuery(el, query));
      const deepest = matched.filter((el) => !matched.some((other) => other !== el && el.contains(other)));
      return deepest.filter(isRendered);
    }
    const all = Array.from(root.querySelectorAll(ELEMENT_SELECTOR)).filter(isRendered);
    return query ? all.filter((el) => matchesQuery(el, query)) : all;
  }
  function findInfos(doc, query) {
    return queryElements(doc, query).map(describeElement);
  }
  function visibleTextWithin(scope) {
    const doc = scope instanceof Document ? scope : scope.ownerDocument;
    if (!doc) return "";
    const walker = doc.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    const parts = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest('[aria-hidden="true"],[hidden]') || !isRendered(parent)) continue;
      const piece = squash(node.textContent);
      if (piece) parts.push(piece);
    }
    return squash(parts.join(" "));
  }
  function overlayScopes(doc, root) {
    return Array.from(doc.querySelectorAll(OVERLAY_SELECTOR)).filter((el) => el instanceof Element).filter((el) => isRendered(el) && !(root && root.contains(el)));
  }
  function textOf(doc, on) {
    if (on !== void 0) {
      const query = typeof on === "string" ? { testid: on } : on;
      const hits = queryElements(doc, query);
      if (hits.length > 1) return { ok: false, error: "ambiguous" };
      if (!hits[0]) return { ok: false, error: "not_found" };
      return { ok: true, text: visibleTextWithin(hits[0]) };
    }
    const root = screenRootOf(doc);
    const scopes = [root ?? doc.body, ...overlayScopes(doc, root)].filter((scope) => Boolean(scope));
    return { ok: true, text: squash(scopes.map(visibleTextWithin).join(" ")) };
  }
  function pageInfoOf(doc, viewportWidth) {
    if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) throw new Error("viewportWidth is a positive number");
    const root = doc.scrollingElement ?? doc.documentElement;
    const page = {
      scrollWidth: root.scrollWidth,
      clientWidth: root.clientWidth,
      scrollHeight: root.scrollHeight,
      clientHeight: root.clientHeight
    };
    return { ...page, overflowX: page.scrollWidth > viewportWidth };
  }
  function implInfoOf(doc) {
    const items = (screenInfoOf(doc)?.elements ?? []).filter((info) => info.testid !== null).map((info) => ({ testid: info.testid, impl: info.impl }));
    const count = (mode) => items.filter((info) => info.impl === mode).length;
    return {
      live: count("live"),
      mock: count("mock"),
      stub: count("stub"),
      unmarked: items.filter((info) => !info.impl).map((info) => info.testid),
      items
    };
  }
  function screenRootOf(doc) {
    const roots = Array.from(doc.querySelectorAll(`[data-testid^="${SCREEN_TESTID_PREFIX}"]`));
    return roots.find((root) => !roots.some((other) => other !== root && root.contains(other))) ?? null;
  }
  function screenInfoOf(doc) {
    const root = screenRootOf(doc);
    if (!root) return null;
    const scopes = [root, ...Array.from(doc.querySelectorAll('[role="dialog"]'))];
    const seen = /* @__PURE__ */ new Set();
    const elements = [];
    for (const scope of scopes) {
      for (const el of queryElements(scope)) {
        if (seen.has(el) || el === root) continue;
        seen.add(el);
        elements.push(describeElement(el));
      }
    }
    const alerts = Array.from(doc.querySelectorAll('[role="alert"]')).filter(isRendered).map(visibleTextOf).filter(Boolean);
    return {
      testid: root.getAttribute("data-testid") ?? "",
      name: (root.getAttribute("data-testid") ?? "").slice(SCREEN_TESTID_PREFIX.length),
      state: root.getAttribute("data-state"),
      url: doc.defaultView?.location.href ?? "",
      outerScreens: Array.from(doc.querySelectorAll(`[data-testid^="${SCREEN_TESTID_PREFIX}"]`)).filter((other) => other !== root && other.contains(root)).map((other) => ({
        testid: other.getAttribute("data-testid") ?? "",
        state: other.getAttribute("data-state")
      })),
      overlays: overlaysOf(doc),
      facts: factsOf(scopes),
      alerts,
      elements
    };
  }
  var OVERLAY_SELECTOR = '[role="dialog"],[role="alertdialog"],[role="listbox"],[role="menu"]';
  function overlaysOf(doc) {
    return Array.from(doc.querySelectorAll(OVERLAY_SELECTOR)).filter((el) => isRendered(el) && rectOf(el).w > 0 && rectOf(el).h > 0).map((el) => ({
      role: el.getAttribute("role") ?? "",
      name: (nameOf(el) || el.querySelector("h1,h2,h3,h4")?.textContent || "").trim().slice(0, 80),
      testid: el.getAttribute("data-testid")
    }));
  }
  function factsOf(scopes) {
    const facts = {};
    for (const scope of scopes) {
      for (const el of Array.from(scope.querySelectorAll(`[${SCREEN_FACT_ATTR}]`))) {
        if (!isRendered(el)) continue;
        facts[el.getAttribute(SCREEN_FACT_ATTR) ?? ""] = el.getAttribute(SCREEN_FACT_VALUE_ATTR) ?? "";
      }
    }
    return facts;
  }
  function computeLayout(a, b) {
    const gapX = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
    const gapY = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
    const overlapW = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const overlapH = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    const overlaps = overlapW > 0 && overlapH > 0;
    return {
      a,
      b,
      aAbove: a.y + a.h <= b.y,
      aBelow: a.y >= b.y + b.h,
      aLeftOf: a.x + a.w <= b.x,
      aRightOf: a.x >= b.x + b.w,
      gapX: round(gapX),
      gapY: round(gapY),
      distance: round(Math.hypot(gapX, gapY)),
      overlaps,
      overlapArea: overlaps ? round(overlapW * overlapH) : 0
    };
  }
  function layoutOf(doc, a, b) {
    const ea = queryElements(doc, { testid: a })[0];
    const eb = queryElements(doc, { testid: b })[0];
    if (!ea || !eb) return null;
    return computeLayout(rectOf(ea), rectOf(eb));
  }
  function setNativeValue(el, value) {
    const proto = Object.getPrototypeOf(el);
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) setter.call(el, value);
    else el.value = value;
  }
  function dispatchMouse(el, type) {
    const Ctor = el.ownerDocument.defaultView?.MouseEvent ?? MouseEvent;
    el.dispatchEvent(new Ctor(type, { bubbles: true, cancelable: true }));
  }
  function resolveTarget(doc, target) {
    const query = typeof target === "string" ? { testid: target } : target;
    const hits = queryElements(doc, query);
    const shown = hits.filter((el) => {
      const rect = describeElement(el).rect;
      return rect.w > 0 && rect.h > 0;
    });
    let effective = shown.length ? shown : hits;
    if (effective.length > 1) {
      const reachable = effective.filter((el) => !describeElement(el).occludedBy.length);
      if (reachable.length) effective = reachable;
    }
    if (!effective.length) return { ok: false, error: "not_found" };
    if (effective.length > 1) return { ok: false, error: "ambiguous" };
    return effective[0];
  }
  function actOn(doc, target, action, value) {
    const found = resolveTarget(doc, target);
    if (!(found instanceof Element)) return found;
    const el = found;
    if (describeElement(el).aria.disabled) return { ok: false, error: "disabled" };
    if (typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "center", inline: "center" });
    }
    const info = describeElement(el);
    if (action === "focus") {
      el.focus();
      return { ok: true };
    }
    if (action === "click") {
      if (info.occludedBy.length > 0) {
        return { ok: false, error: "occluded", occludedBy: info.occludedBy };
      }
      el.focus?.();
      for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
        dispatchMouse(el, type);
      }
      return { ok: true };
    }
    const isField = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
    if (!isField) return { ok: false, error: "unsupported" };
    if (!(el instanceof HTMLSelectElement) && el.readOnly) return { ok: false, error: "unsupported" };
    if (action === "type" || action === "clear") {
      if (el instanceof HTMLSelectElement) return { ok: false, error: "unsupported" };
      el.focus();
      setNativeValue(el, action === "clear" ? "" : value ?? "");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return { ok: true };
    }
    if (!(el instanceof HTMLSelectElement)) return { ok: false, error: "unsupported" };
    setNativeValue(el, value ?? "");
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return { ok: true };
  }

  // runtime/tools.ts
  var queryProperties = {
    testid: { type: "string", description: "Exact data-testid; `prefix*` matches by the start." },
    role: { type: "string", description: "ARIA role: button, textbox, tab, link, ..." },
    name: { type: "string", description: "Exact accessible name; with contains: true a case-insensitive substring." },
    text: { type: "string", description: "Substring of the visible text, case-insensitive." },
    contains: { type: "boolean", description: "Match name as a substring instead of exact equality." }
  };
  var STALKER_TOOLS = [
    {
      name: "screen",
      description: "Current screen: testid, data-state (loading|ready|empty|error), role=alert texts and interactive elements with role, name, ARIA state, bounding box, visibility, overlap and clipping.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false }
    },
    {
      name: "busy",
      description: "What on the page has not finished yet: navigation, loads without data (queries), submissions (mutations), finite animations (animations) - a count for each. An empty object means the page is at rest.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false }
    },
    {
      name: "find",
      description: "Page elements by testid, role, name or text (conditions are combined with AND) with the same fields as screen().",
      inputSchema: { type: "object", properties: queryProperties, additionalProperties: false }
    },
    {
      name: "impl",
      description: "Counts of implementation marks on the current screen: live, mock, stub, plus the testids without data-impl.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false }
    },
    {
      name: "layout",
      description: "Relative position of two elements by testid: above/below/left/right, gaps, distance, intersection.",
      inputSchema: {
        type: "object",
        properties: {
          a: { type: "string", description: "data-testid of the first element." },
          b: { type: "string", description: "data-testid of the second element." }
        },
        required: ["a", "b"],
        additionalProperties: false
      }
    },
    {
      name: "text",
      description: "Visible text of the screen, or of one element when `on` is a testid or an element query.",
      inputSchema: {
        type: "object",
        properties: {
          on: {
            anyOf: [
              { type: "string", description: "data-testid of the element." },
              { type: "object", properties: queryProperties, additionalProperties: false }
            ]
          }
        },
        additionalProperties: false
      }
    },
    {
      name: "page",
      description: "Document and viewport size: scroll and client width and height; horizontal overflow is measured against the viewport width handed to the runner.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false }
    },
    {
      name: "errors",
      description: "Console errors, unhandled exceptions and failed requests (status 400 and above, or network) since the current screen was loaded.",
      inputSchema: {
        type: "object",
        properties: { clear: { type: "boolean", description: "Clear the buffer after reading." } },
        additionalProperties: false
      }
    },
    {
      name: "act",
      description: "Action on one element through the same event path as a person. The target is a testid or an element query; more than one match is rejected as ambiguous. A click on a covered or disabled element is rejected, naming the covering element.",
      inputSchema: {
        type: "object",
        properties: {
          target: {
            anyOf: [
              { type: "string", description: "data-testid of the element." },
              { type: "object", properties: queryProperties, additionalProperties: false }
            ]
          },
          action: { enum: ["click", "type", "select", "focus", "clear"] },
          value: { type: "string", description: "Text for type or value for select." }
        },
        required: ["target", "action"],
        additionalProperties: false
      }
    }
  ];

  // runtime/install.ts
  function createStalker(win) {
    const doc = win.document;
    const log = startErrorsLog(win);
    return {
      version: "agent-braille.v4",
      screen: () => screenInfoOf(doc),
      busy: () => busyOf(doc),
      data: () => dataOf(win),
      find: (query) => findInfos(doc, query ?? {}),
      impl: () => implInfoOf(doc),
      layout: (a, b) => layoutOf(doc, a, b),
      text: (on) => textOf(doc, on),
      page: () => {
        const viewportWidth = stalkerExtensions(win).viewportWidth;
        if (viewportWidth === void 0) throw new Error("viewportWidth is missing: pass the browser context width to injectStalker");
        return pageInfoOf(doc, viewportWidth);
      },
      errors: (options) => log.read(options),
      act: (target, action, value) => actOn(doc, target, action, value),
      off: [...stalkerExtensions(win).off ?? []],
      tools: STALKER_TOOLS,
      dispose: log.dispose
    };
  }
  function callTool(api, name, input) {
    switch (name) {
      case "screen":
        return api.screen();
      case "busy":
        return api.busy();
      case "find":
        return api.find(input);
      case "impl":
        return api.impl();
      case "layout":
        return api.layout(String(input.a), String(input.b));
      case "text":
        return api.text(input.on);
      case "page":
        return api.page();
      case "errors":
        return api.errors(input);
      case "act":
        return api.act(input.target, input.action, input.value);
    }
  }
  function installStalker(win = window) {
    if (win.stalker) return;
    const { dispose, ...api } = createStalker(win);
    void dispose;
    win.stalker = api;
    win.__agent = api;
    const modelContext = win.navigator.modelContext;
    for (const tool of modelContext?.registerTool ? STALKER_TOOLS : []) {
      modelContext?.registerTool?.({
        ...tool,
        execute: async (input) => ({
          content: [{ type: "text", text: JSON.stringify(callTool(api, tool.name, input)) }]
        })
      });
    }
  }

  // runtime/inject.ts
  if (window.top === window && location.protocol !== "about:") installStalker(window);
})();
