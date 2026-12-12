// Managed by agent-braille: update with `braille install`.
import { describe, expect, it } from "vitest";

import { registerBusySource, registerDataSource } from "../app/registry";
import { busyOf, dataOf } from "./busy";

describe("busyOf", () => {
  it("names a source with unfinished work and stays silent about idle ones", () => {
    let pending = 2;
    registerBusySource("test-pending", () => pending);
    registerBusySource("test-free", () => 0);
    expect(busyOf(document)).toMatchObject({ "test-pending": 2 });
    expect(busyOf(document)).not.toHaveProperty("test-free");
    pending = 0;
    expect(busyOf(document)).not.toHaveProperty("test-pending");
  });
});

describe("registry on window", () => {
  it("a source registered before the runtime loaded is seen by it: the runtime is a separate copy", () => {
    window.__stalkerExtensions = { busy: { early: () => 3 }, data: {} };
    expect(busyOf(document)).toMatchObject({ early: 3 });
    delete window.__stalkerExtensions;
  });
});

describe("dataOf", () => {
  it("hands over each source's snapshot at the moment of the call", () => {
    const writes: string[] = [];
    registerDataSource("test-writes", () => writes.slice());
    expect(dataOf()).toMatchObject({ "test-writes": [] });
    writes.push("POST /x -> 403");
    expect(dataOf()).toMatchObject({ "test-writes": ["POST /x -> 403"] });
  });
});
