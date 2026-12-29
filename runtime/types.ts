// Managed by agent-braille: update with `braille install`.
export type AriaState = {
  busy?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  selected?: boolean;
  current?: string;
  expanded?: boolean;
  checked?: boolean | "mixed";
  pressed?: boolean | "mixed";
};

export type Rect = { x: number; y: number; w: number; h: number };

/** What lies on top of an element. */
export type Occluder = {
  testid: string | null;
  role: string | null;
  name: string;
  tag: string;
};

export type ElementInfo = {
  testid: string | null;
  tag: string;
  /** `data-state`, when the element carries one (a screen root). */
  state: string | null;
  role: string | null;
  name: string;
  text: string;
  aria: AriaState;
  rect: Rect;
  inViewport: boolean;
  /** Value of an input field; other elements have none. */
  value?: string;
  /** Position in document order: used to check that one text comes before another. */
  domIndex: number;
  /** Covering elements at the center and corners of the box (a corner under a figure of the same `<svg>` does not count); empty means not covered. */
  occludedBy: Occluder[];
  /** An overflow ancestor cuts part of the element away. */
  clipped: boolean;
  /** Implementation mark (`data-impl`), when the application uses one: live, mock or stub. */
  impl: string | null;
};

export type ScreenInfo = {
  testid: string;
  name: string;
  state: string | null;
  url: string;
  /** Outer screens this one sits inside (for example, an outer screen around an editor screen). */
  outerScreens: Array<{ testid: string; state: string | null }>;
  /** Layers on top of the screen: dialogs, open lists and menus; empty means nothing on top. */
  overlays: Array<{ role: string; name: string; testid: string | null }>;
  /** Screen facts (`data-fact` → `data-fact-value`): mode, step number. */
  facts: Record<string, string>;
  /** Texts of `role="alert"` on the screen; with state=error - the reason for the red step. */
  alerts: string[];
  elements: ElementInfo[];
};

export type ElementQuery = {
  /** Exact match; `prefix*` matches by the start. */
  testid?: string;
  role?: string;
  /** Exact accessible name by default; with `contains: true` a case-insensitive substring. */
  name?: string;
  /** Substring of the visible text, case-insensitive. */
  text?: string;
  /** Match `name` as a substring instead of exact equality. */
  contains?: boolean;
};

export type LayoutInfo = {
  a: Rect;
  b: Rect;
  /** a above b: the bottom edge of a is not below the top edge of b. */
  aAbove: boolean;
  aBelow: boolean;
  aLeftOf: boolean;
  aRightOf: boolean;
  /** Gap per axis; 0 if the boxes overlap on this axis. */
  gapX: number;
  gapY: number;
  /** Distance between the nearest edges. */
  distance: number;
  overlaps: boolean;
  overlapArea: number;
};

export type CapturedError = {
  kind: "console" | "exception" | "rejection" | "request";
  message: string;
  /** For kind=request: method, URL and status (0 - the network did not answer). */
  method?: string;
  url?: string;
  status?: number;
  /** For kind=request: `detail.code` from the JSON body of the refusal, if present (`replay_miss`). */
  code?: string;
  path: string;
  at: number;
};

export type ActAction = "click" | "type" | "select" | "focus" | "clear";

export type ActResult =
  | { ok: true }
  | {
      ok: false;
      error: "not_found" | "ambiguous" | "disabled" | "occluded" | "unsupported";
      occludedBy?: Occluder[];
    };

export type TextResult =
  | { ok: true; text: string }
  | { ok: false; error: "not_found" | "ambiguous" };

/** Document and viewport size; `overflowX` is measured against the viewport width handed to the runner. */
export type PageInfo = {
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
  overflowX: boolean;
};

/** Counts of implementation marks on the screen. */
export type ImplInfo = {
  live: number;
  mock: number;
  stub: number;
  unmarked: string[];
  items: Array<{ testid: string; impl: string | null }>;
};

export type StalkerApi = {
  version: string;
  screen: () => ScreenInfo | null;
  /** Unfinished items of the page per source; an empty object means at rest. */
  busy: () => Record<string, number>;
  /** Snapshots of the page's data layer per source (`registerDataSource`); empty when nothing is registered. */
  data?: () => Record<string, unknown>;
  /** What the runner turned off on the page (`injectStalker(context, { off })`), e.g. `["onboarding"]`. */
  off: readonly string[];
  find: (query: ElementQuery) => ElementInfo[];
  impl: () => ImplInfo;
  layout: (a: string, b: string) => LayoutInfo | null;
  /** Visible text of the screen, or of one element when `on` is given. */
  text: (on?: string | ElementQuery) => TextResult;
  /** Document and viewport size for overflow checks. */
  page: () => PageInfo;
  errors: (options?: { clear?: boolean }) => CapturedError[];
  act: (target: string | ElementQuery, action: ActAction, value?: string) => ActResult;
  tools: ReadonlyArray<StalkerToolDescriptor>;
};

/** A tool in the form of the W3C WebMCP draft. */
export type StalkerToolDescriptor = {
  name: keyof Omit<StalkerApi, "tools" | "data" | "off">;
  description: string;
  inputSchema: Record<string, unknown>;
};
