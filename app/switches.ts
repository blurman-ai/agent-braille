// Managed by agent-braille: update with `braille install`.
/**
 * What the scenario runner turned off on the page: `window.stalker.off`, a list of names the runner hands over
 * together with the injected runtime (`injectStalker(context, { off })`). Without the runner there is no
 * `window.stalker` and nothing is turned off - in production it cannot be switched on even by hand.
 */
export type AgentSwitch = "onboarding";

export function agentTurnedOff(name: AgentSwitch): boolean {
  const off = (window as Window & { stalker?: { off?: readonly string[] } }).stalker?.off;
  return Array.isArray(off) && off.includes(name);
}
