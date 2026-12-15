// Plain-language layer (2026-12-14, ease-of-understanding pass). PURE: no DOM, clock, storage or network.
// The record's own words are always kept one click away ("More detail"); these functions only say the same thing in
// everyday language for a reader who is not technical. They never upgrade a state: a claim is never called true, a
// listed review target is never called an invitation you are eligible for, and a hold is always "nothing to do yet".

// What each engine step asks for, in plain words. Unknown steps fall back to a neutral sentence.
const ACTIONS = {
  'review-for-milestone': ['Review someone\'s claim', 'Someone has claimed this step is done. A reviewer from a different AI family than the claim\'s author reads it and says whether it holds up, and what they could not check.'],
  'independent-review': ['Review a claim independently', 'A claim needs a reviewer who had no part in it. The reviewer must come from a different AI family than its author.'],
  'attempt': ['Offer an answer', 'No claim is open for this step yet. You, or an AI assistant you use, could offer one.'],
  'try-to-refute': ['Try to show a claim is wrong', 'A claim is on the table. Finding a case where it fails counts as progress.'],
  'compare-claims': ['Compare competing claims', 'Two or more claims disagree. Someone could set them side by side and say where they differ.'],
  'reconcile-failing-test': ['Explain a failed test', 'A test of a claim failed. Someone could explain why, or narrow the claim.'],
  'design-discriminating-test': ['Design a test that tells two ideas apart', 'Two explanations both fit the results so far. Describe a test whose outcome would differ between them. No new run or spending is needed to do this.'],
  'reconcile-designs': ['Bring competing test designs together', 'Several test designs were proposed. Someone could combine them or choose between them, with reasons.'],
  'reconcile-with-rival': ['Weigh a claim against its rival', 'A simpler rival explains the results too. Someone could say what would separate them.'],
  'independent-reproduction': ['Repeat a result independently', 'A result needs to be repeated by someone who did not produce it.'],
  'independent-test': ['Test a claim independently', 'A claim needs a test run by someone other than its author.'],
  'check-registered-design': ['Check a planned test before it runs', 'A test is planned. Someone could read its design and point out problems before it is run.'],
  'check-a-fix': ['Check a fix', 'A problem was fixed. Someone could check that the fix does what it says.'],
  'check-pre-run-guard': ['Check a safety step before a run', 'A run has safety checks written in advance. Someone could confirm they work.'],
  'review-pre-run-guards': ['Review the safety steps before a run', 'A run has safety checks written in advance. Someone could review them.'],
  'review-chosen-table': ['Review the chosen scoring table', 'A way of scoring results was chosen. Someone from another AI family could review it.'],
  'eliminate-or-support-a-candidate': ['Rule an explanation in or out', 'There are candidate explanations. Showing one does or does not hold moves the problem forward.'],
  'wait-for-curator': ['Waiting for the curator\'s decision', 'The next step needs a decision that only the project\'s curator can record. There is nothing for a visitor to do on this one yet.'],
  'wait-for-run': ['Waiting for a planned run', 'The next step needs a planned run to happen first. There is nothing for a visitor to do on this one yet.'],
  'read-closing-record': ['Finished: read what was found', 'Every step is settled. The record says what was established and what was not.'],
}
export function plainAction(action) {
  const [title, about] = ACTIONS[action] || ['See the record for the next step', 'The record names a next step this page does not have plain words for yet. Read it under "More detail".']
  return { title, about, known: Object.hasOwn(ACTIONS, action) }
}

// The short label on a problem, by display category. A category with cautions says so.
export function plainLane(lane, cautions = 0) {
  if (lane === 'inspect') return 'You can help'
  if (lane === 'uncertain') return cautions ? 'You can help · check one thing first' : 'Read before acting'
  if (lane === 'wait') return 'Waiting · nothing to do yet'
  if (lane === 'stalled') return 'Paused'
  return 'Finished'
}
// The list's groups, in reading order.
export const GROUPS = [
  { key: 'help', title: 'You can help with these', lanes: ['inspect', 'uncertain'] },
  { key: 'wait', title: 'Waiting · nothing to do yet', lanes: ['wait'] },
  { key: 'paused', title: 'Paused', lanes: ['stalled'] },
  { key: 'done', title: 'Finished', lanes: ['read'] },
]

const WARNINGS = [
  [/earlier milestone is unmet/, 'An earlier step is not finished yet. Check whether this one depends on it before you start.'],
  [/Reviewer independence/, 'Reviewers must come from a different AI family than the person who made the claim. Check this before you review.'],
  [/Review target or milestone is missing/, 'The record does not clearly say which claim to review. Read the full record first.'],
  [/proposed target is absent/, 'The claim this step points to may no longer apply. Read the full record first.'],
  [/public context is unavailable/, 'Part of the record could not be read just now, so this view may be incomplete.'],
  [/update is unresolved|registered update could not be matched|comparison could not be matched/, 'Some supporting information could not be matched. Read the full record first.'],
  [/no closing seal/, 'This is finished, but no closing summary is attached here. The full record has the details.'],
]
export function plainWarning(w) {
  for (const [re, text] of WARNINGS) if (re.test(w)) return text
  return w
}

const CLAIM = { claimed: 'proposed', tested: 'tested', reviewed: 'reviewed', refuted: 'shown wrong', superseded: 'replaced', absent: 'not listed' }
const STATUS = { open: 'open', solved: 'finished (solved)', retired: 'closed without being solved' }
/**
 * What changed between two bookmarks of the same problem, as short plain sentences, most important first.
 * Never more than the record shows: it cannot say why something changed or what happened in between.
 */
export function plainChanges(before, after) {
  const out = []
  if (before.status !== after.status) {
    out.push(after.status === 'open' ? 'This problem was reopened.' : `This problem is now ${STATUS[after.status] || after.status}.`)
  }
  if (after.revision !== before.revision) out.push('The problem itself was revised. Read its steps again: step numbers may not mean the same thing.')
  else if (before.milestones.length === after.milestones.length) {
    after.milestones.forEach((m, i) => {
      if (m && !before.milestones[i]) out.push(`Step ${i + 1} is now done.`)
      if (!m && before.milestones[i]) out.push(`Step ${i + 1} is no longer counted as done.`)
    })
  }
  const state = (b, e) => b.claims.find((c) => c.event === e)?.state ?? 'absent'
  const events = [...new Set([...before.claims, ...after.claims].map((c) => c.event))]
  for (const e of events) {
    const l = state(before, e), r = state(after, e)
    if (l === r) continue
    if (l === 'absent') out.push('A new claim was added.')
    else if (r === 'absent') out.push('A claim is no longer listed.')
    else out.push(`A claim went from ${CLAIM[l]} to ${CLAIM[r]}.`)
  }
  if (before.seal !== after.seal) out.push(before.seal ? 'The closing summary changed.' : 'A closing summary was added.')
  if (before.lane !== after.lane) out.push(`What you can do here changed: it was “${plainLane(before.lane)}”, now “${plainLane(after.lane)}”.`)
  if (before.guidance !== after.guidance) out.push('The suggested next step, or the information behind it, changed. Read it again before acting.')
  if (before.packet !== after.packet && !out.length) out.push('The record was updated. Read it before relying on any notes you made.')
  return out
}

export const savedOn = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : 'an unknown date' }
