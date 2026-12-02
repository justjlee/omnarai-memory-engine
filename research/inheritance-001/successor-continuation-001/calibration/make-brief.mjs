// Apply main's own successorBrief projection (api/_work.js) to the captured public packet (read-only, no network).
// The route serves the brief with the packet's comparisons beside it; attempts and next_action come from the same packet.
import { readFileSync } from "node:fs";
const [,, root, snap] = process.argv;
const W = await import(`${root}/api/_work.js`);
const packet = JSON.parse(readFileSync(snap, "utf8"));
const brief = W.successorBrief(packet, { trustBoundary: packet.trust_boundary });
process.stdout.write(JSON.stringify({ ...brief, comparisons: packet.comparisons, attempts: packet.attempts, next_action: packet.next_action, as_of: packet.as_of }, null, 2) + "\n");
