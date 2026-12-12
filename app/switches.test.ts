// Managed by agent-braille: update with `braille install`.
import { afterEach, describe, expect, it } from "vitest";

import { agentTurnedOff } from "./switches";

type WithStalker = Window & { stalker?: { off?: string[] } };

afterEach(() => {
  delete (window as WithStalker).stalker;
  window.localStorage.removeItem("agent.off");
});

describe("agentTurnedOff", () => {
  it("whatever the runner put in window.stalker.off is turned off", () => {
    (window as WithStalker).stalker = { off: ["onboarding"] };
    expect(agentTurnedOff("onboarding")).toBe(true);
    (window as WithStalker).stalker = { off: [] };
    expect(agentTurnedOff("onboarding")).toBe(false);
  });

  it("control case: without the runner the retired storage key turns nothing off", () => {
    window.localStorage.setItem("agent.off", "onboarding");
    expect(agentTurnedOff("onboarding")).toBe(false);
  });
});
