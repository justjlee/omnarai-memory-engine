// A voluntary return draft (2026-12-14, Carry Forward step 4; template from the kit's docs/04-PROTOCOL.md).
// PURE: builds editable text from a method manifest and one boundary report. It is a DRAFT on the person's device:
// nothing is sent, nothing is filed, no receipt or reference is invented. By default it carries only counts and
// denominators: no case bodies, labels, file names or file hashes. Failing case IDs are added only when the person
// ticks the box, because IDs can themselves be private.
export function returnDraft(method, report, { includeIds = false } = {}) {
  const ok = method && typeof method.id === 'string' && Number.isSafeInteger(method.version) && report && report.schema === 'boundary-report/1'
  if (!ok) throw new Error('A method manifest and a boundary report are required.')
  const failing = report.results.filter((r) => r.error)
  const ids = includeIds && failing.length ? failing.map((r) => r.id + ' (' + r.error + ')').join(', ') : null
  return [
    'DRAFT · written on my device · not sent · edit everything below before sharing',
    '',
    'Method and version used — ' + method.id + ' v' + method.version + (method.scorer_source_sha256 ? ' · scorer sha256 ' + method.scorer_source_sha256 : ''),
    'My setting and relevant differences — [describe, de-identified]',
    'Source for expected behaviour — [public reference, or "withheld"]',
    'What I tried — checked ' + report.results.length + ' cases of my own against the two-condition rule.',
    'What failed or held — missed ' + report.missed + ' of ' + report.eligible + ' that needed the change; changed ' + report.tooBroad + ' of ' + report.ineligible + ' that did not.',
    'Smallest counterexample — ' + (ids ? ids : '[a public, synthetic case if appropriate; my own case IDs are not included]'),
    'What I could not check — this check compares decisions with labels I supplied. It cannot check the labels, the cause of an error, or whether the method helped.',
    'Suggested change — [narrow the scope · add a case · challenge the test · none]',
    '',
    'Filed, if at all, as a standalone contribution by my own choice. Not part of any registered study or trial.'
  ].join('\n')
}
