// TEST-ONLY fake network for the rule-rebuild-001 kit: writes a replies folder as if two implementer families had
// answered the packets. No network, no model; the families are FAKE-A and FAKE-B. Each reply is one js block holding
// wrap-code.program.mjs (the verifier's own code embedded), or another program the test passes, or nothing.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sha256 } from "../../lib/rule-rebuild-001.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FAMILIES = ["FAKE-A", "FAKE-B"];

/** The wrap-code program with the verifier's frozen code embedded; flip = {verifier_id, field, mode?} or a list of them
 *  changes values (mode "flip" by default, "ulp" for 1 ULP up, "type" for the same value as another JSON type, "null"
 *  for the key with null, "absent" for no key); project = {output field: [{name, pointer}]} prints that field as
 *  {name: value at pointer} (RR-CL10 b); extra adds one key that is not an output field. */
export function wrapCodeProgram(K, { flip = null, project = {}, extra = false } = {}) {
  const code = {};
  for (const v of Object.values(K.rule.verifiers)) for (const s of v.rule_source) if (s.path.startsWith("scripts/lib/")) code[s.path] = K.at(s.commit, s.path).bytes.toString("base64");
  const profile = {};
  for (const r of K.receipts) if (r.profile) profile[r.inputs.find((x) => x.role === "replies").path] = r.profile;
  return fs.readFileSync(path.join(HERE, "wrap-code.program.mjs"), "utf8")
    .replace("/*__CODE__*/ {}", JSON.stringify(code))
    .replace("/*__PROFILE__*/ {}", JSON.stringify(profile))
    .replace("/*__FLIP__*/ null", JSON.stringify(flip))
    .replace("/*__PROJECT__*/ {}", JSON.stringify(project))
    .replace("/*__EXTRA__*/ false", JSON.stringify(extra));
}
export const asReply = (program) => `Here is the program.\n\n\`\`\`js\n${program}\n\`\`\`\n`;

/** replies: {A: {verifier_id: reply text | null (no reply)}, B: {...}}; packets: the built packets. */
export function writeReplies(dir, { packets, replies, receivedAt = "2027-01-02T00:00:00.000Z", families = FAMILIES, testOnly = true }) {
  fs.mkdirSync(dir, { recursive: true });
  const list = [];
  for (const imp of ["A", "B"]) for (const [vid, text] of Object.entries(replies[imp] || {})) {
    if (text === null) continue;
    const file = `${imp}/${vid}.txt`;
    fs.mkdirSync(path.join(dir, imp), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
    list.push({ implementer: imp, verifier_id: vid, packet_sha256: packets[vid].sha256, received_at: receivedAt, file, sha256: sha256(Buffer.from(text)) });
  }
  const m = { schema: "rule-rebuild-001-replies/0.1", ...(testOnly ? { test_only: true } : {}), note: "TEST-ONLY fake replies", implementers: { A: { family: families[0] }, B: { family: families[1] } }, replies: list };
  fs.writeFileSync(path.join(dir, "manifest.json"), `${JSON.stringify(m, null, 1)}\n`);
  return dir;
}

/** Every packet with a written rule answered by both fakes with the same program, unless overridden. */
export function allReplies(packets, programFor) {
  const r = { A: {}, B: {} };
  for (const [vid, p] of Object.entries(packets)) if (!p.no_written_rule) for (const imp of ["A", "B"]) r[imp][vid] = programFor(imp, vid);
  return r;
}
