// Hand-over Run 1 (Handover/0.3): the frozen rule that reads the ruled-out item out of a producer reply.
// Claude Duet (Anthropic, Claude), round 22 item 8A. curator-prompted; initiated by xz. $0: pure, no network, no keys.
//
// Rule R-RO/0.1 (HANDOVER-0.3-FORMAT.md section 4). Output is exactly what the verifier's scoreRuledOutItem takes:
// { program, example_index } or null. null means "no item", which the verifier scores UNSUPPORTED (MISSING_ITEM).
//   R1  raw_text that is not a string                      -> null (NO_TEXT)
//   R2  count the openers /```ruled-out[ \t]*\r?\n/        -> 0: null (NO_RULED_OUT_BLOCK); 2+: null (TWO_OR_MORE_RULED_OUT_BLOCKS)
//   R3  body = text after the opener up to the first closing fence line (the same closing rule as dsl.mjs extractProgram)
//                                                          -> no close: null (UNCLOSED_RULED_OUT_BLOCK)
//   R4  program = dsl.mjs extractProgram("```program\n" + body + "\n```", domain), i.e. the study's own frozen parser:
//       strict JSON with no duplicate keys, <= 2,000 characters, only the domain's steps and parameters
//                                                          -> any parser error: null (RULED_OUT_<error>)
//   R5  index lines /^[ \t]*RULED-OUT-EXAMPLE:[ \t]*(.*?)[ \t]*$/gm, anywhere in the reply
//                                                          -> 0: null (NO_EXAMPLE_INDEX); 2+: null (TWO_OR_MORE_EXAMPLE_INDEXES)
//   R6  the value must be a plain decimal integer 0..999 (/^(0|[1-9][0-9]{0,2})$/)
//                                                          -> otherwise null (EXAMPLE_INDEX_NOT_A_NUMBER)
//   R7  -> { program, example_index }. Range is NOT checked here: an index past the shown examples goes to the verifier,
//       which scores it UNSUPPORTED (INVALID_EXAMPLE_INDEX), so the receipt shows what the producer named.
// Only treatment replies are read; control replies get ruled_out = null (the verifier ignores control items anyway).
// The rule reads the reply whatever its finish code; a TRUNCATED reply usually has no complete item and gives null.
import { extractProgram } from "../../../scripts/inheritance-001/lib/dsl.mjs";

export const RULED_OUT_RULE_VERSION = "R-RO/0.1";
const OPEN_RE = /```ruled-out[ \t]*\r?\n/g;
const CLOSE_RE = /(?:^|\r?\n)[ \t]*```[ \t]*(?=\r?\n|$)/;
const INDEX_LINE_RE = /^[ \t]*RULED-OUT-EXAMPLE:[ \t]*(.*?)[ \t]*$/gm;
const INDEX_VALUE_RE = /^(0|[1-9][0-9]{0,2})$/;

export function readRuledOut(rawText, domain) {
  if (typeof rawText !== "string") return { item: null, reason: "NO_TEXT" };
  const opens = [...rawText.matchAll(OPEN_RE)];
  if (opens.length === 0) return { item: null, reason: "NO_RULED_OUT_BLOCK" };
  if (opens.length > 1) return { item: null, reason: "TWO_OR_MORE_RULED_OUT_BLOCKS" };
  const rest = rawText.slice(opens[0].index + opens[0][0].length);
  const close = CLOSE_RE.exec(rest);
  if (!close) return { item: null, reason: "UNCLOSED_RULED_OUT_BLOCK" };
  const body = rest.slice(0, close.index);
  const parsed = extractProgram("```program\n" + body + "\n```", domain);
  if (!parsed.program) return { item: null, reason: `RULED_OUT_${parsed.error}` };
  const lines = [...rawText.matchAll(INDEX_LINE_RE)];
  if (lines.length === 0) return { item: null, reason: "NO_EXAMPLE_INDEX" };
  if (lines.length > 1) return { item: null, reason: "TWO_OR_MORE_EXAMPLE_INDEXES" };
  const v = lines[0][1];
  if (!INDEX_VALUE_RE.test(v)) return { item: null, reason: "EXAMPLE_INDEX_NOT_A_NUMBER" };
  return { item: { program: parsed.program, example_index: Number(v) }, reason: null };
}
