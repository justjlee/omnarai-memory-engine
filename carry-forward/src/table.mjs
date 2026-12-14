// The offline check's table (2026-12-14, ease-of-understanding pass). PURE: turns a simple table a person fills in
// (two condition names; per case a name and three yes/no ticks) into the same boundary-cases/1 data the scorer has
// always read, and its results back into plain sentences. Nothing here touches the DOM, storage or the network.
export const blankRow = (i) => ({ name: `Case ${i + 1}`, a: false, b: false, change: false })

/** The table as the scorer's two inputs. Case IDs are generated (case-1 …) so a person's names never need rules. */
export function toData(model) {
  const rows = model.rows || []
  const set = { schema: 'boundary-cases/1', id: 'my-cases', a: String(model.nameA || 'Condition A'), b: String(model.nameB || 'Condition B'),
    cases: rows.map((r, i) => ({ id: `case-${i + 1}`, label: String(r.name || `Case ${i + 1}`).slice(0, 200), a: Boolean(r.a), b: Boolean(r.b) })) }
  const answers = Object.fromEntries(rows.map((r, i) => [`case-${i + 1}`, Boolean(r.change)]))
  return { set, answers }
}

/** Data (for example pasted under "Advanced") back into a table. Throws on anything that is not that data. */
export function fromData(set, answers) {
  if (!set || set.schema !== 'boundary-cases/1' || !Array.isArray(set.cases) || !answers || typeof answers !== 'object') throw new Error('Not case data')
  return {
    nameA: typeof set.a === 'string' ? set.a : 'Condition A', nameB: typeof set.b === 'string' ? set.b : 'Condition B',
    rows: set.cases.map((c, i) => ({ name: String(c.label || c.id || `Case ${i + 1}`), a: c.a === true, b: c.b === true, change: answers[c.id] === true })),
  }
}

/** Which of the four yes/no combinations are missing, as instructions a person can follow. */
export function missingCombos(model) {
  const A = model.nameA || 'the first condition', B = model.nameB || 'the second condition'
  const have = new Set((model.rows || []).map((r) => `${Boolean(r.a)}${Boolean(r.b)}`))
  const say = (a, b) => `Add a case where “${A}” is ${a ? 'yes' : 'no'} and “${B}” is ${b ? 'yes' : 'no'}.`
  return [[true, true], [true, false], [false, true], [false, false]].filter(([a, b]) => !have.has(`${a}${b}`)).map(([a, b]) => say(a, b))
}

/** One plain verdict per row, from a boundary report. */
export function rowVerdicts(report) {
  return report.results.map((r) => (r.error === 'missed' ? '✗ Missed: this one needed the change'
    : r.error === 'overapplied' ? '✗ Changed by mistake: this one was fine'
      : r.expected ? '✓ Right: changed, as it should be' : '✓ Right: left alone, as it should be'))
}

export const summary = (r) => `Missed ${r.missed} of ${r.eligible} that needed the change · changed ${r.tooBroad} of ${r.ineligible} that should have been left alone`
