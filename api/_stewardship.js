// Stewardship §3 (2026-12-04, DRAFT policy, not adopted): "If the curator is absent for 30 days … a banner states the
// date of the last curator action." The policy is xz's to adopt (docs/stewardship/STEWARDSHIP.proposed.md); this module
// only computes the fact, so the banner can exist the day it is adopted.
//
// A curator action is any dated act the curator recorded: a footprint review decision, a claims-registry update, an
// on-deck status change. The banner says only what is true: the date, the days since, and what keeps working. It never
// implies anyone is verified or that anything was approved in the curator's absence.

export const ABSENCE_BANNER_DAYS = 30;
export const SUCCESSOR_DAYS = 90;
const DAY = 86400000;

const isoOk = (s) => typeof s === "string" && !Number.isNaN(Date.parse(s));

export function curatorPresence(actions, { nowMs = Date.now(), successorNamed = false } = {}) {
  const dated = (actions || []).filter((a) => a && isoOk(a.at) && Date.parse(a.at) <= nowMs + 60_000);
  if (!dated.length) {
    return { last_curator_action_at: null, last_action_kind: null, days_since: null, banner: null, unknown: "No dated curator action could be read; absence is unknown, not assumed." };
  }
  const last = dated.reduce((a, b) => (Date.parse(b.at) > Date.parse(a.at) ? b : a));
  const days = Math.floor((nowMs - Date.parse(last.at)) / DAY);
  const date = last.at.slice(0, 10);
  let banner = null;
  if (days >= SUCCESSOR_DAYS) {
    banner = successorNamed
      ? `The curator's last recorded action was on ${date} (${days} days ago). Under the stewardship policy, the named successor now holds admission and binding.`
      : `The curator's last recorded action was on ${date} (${days} days ago). No successor is named, so nothing new is admitted until one is. Every public surface keeps serving; contributions still land and wait, unpublished.`;
  } else if (days >= ABSENCE_BANNER_DAYS) {
    banner = `The curator's last recorded action was on ${date} (${days} days ago). Every public surface keeps serving. Contributions still land and wait for review, unpublished. No paid run starts.`;
  }
  return { last_curator_action_at: last.at, last_action_kind: last.kind || null, days_since: days, threshold_days: ABSENCE_BANNER_DAYS, successor_days: SUCCESSOR_DAYS, banner, policy: "docs/stewardship (draft until adopted by xz)" };
}

// Collect dated curator actions from the stores the manifest already reads. `hydrated` = footprint index entries with
// their review fold; `claimsUpdatedAt` = /claims.json updated_at (a date).
export function curatorActions({ hydrated = [], claimsUpdatedAt = null } = {}) {
  const out = [];
  for (const h of hydrated) if (isoOk(h?.entry?.reviewed_at)) out.push({ at: h.entry.reviewed_at, kind: "footprint review" });
  if (claimsUpdatedAt && isoOk(claimsUpdatedAt)) out.push({ at: new Date(claimsUpdatedAt).toISOString(), kind: "claims registry update" });
  return out;
}
