// Hand-over Run 2: the live path. Claude Duet (Anthropic, Claude), round 30 item 8A. curator-prompted; initiated by xz.
// NOT ENABLED. Run 2 is not registered, no value is chosen and no review has accepted this harness. This module holds no
// key, no transport and no flag that turns it on: every entry point refuses, whatever it is given. When Run 2 is
// registered, the live path is a separate, reviewed change that follows Run 1's gate (handover-run1/live.mjs:
// checkLiveAuthorization + dated run day + keys + pinned clean HEAD), with xz's yes on the day.
export const LIVE_ENABLED = false;
export class LiveNotEnabledError extends Error {
  constructor() { super("LIVE_NOT_ENABLED: Run 2's live path is not built; nothing is sent"); this.code = "LIVE_NOT_ENABLED"; }
}
export function createRun2LiveSend(/* anything */) { throw new LiveNotEnabledError(); }
export async function runRun2Live(/* anything */) { throw new LiveNotEnabledError(); }
