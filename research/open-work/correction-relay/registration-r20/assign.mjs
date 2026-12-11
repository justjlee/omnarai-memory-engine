// Problem 6 (OMN-WORK-1796741280284-96c523a1), M2: the seeded assignment list (C5, GEN). Round 20, Claude chat.
// Deterministic: the same task.mjs, seed, families, N_ARM and run id give the same bytes.
//   rows: for each arm (correction, then neutral), for each ordered pair (first, final) of distinct families in the
//   order given (first family outer, final family inner), N_ARM / (k(k-1)) rows; then the 2*N_ARM rows are shuffled
//   with Fisher-Yates driven by task.mjs rng(seed) (for i from last down to 1: j = floor(r() * (i + 1)); swap i, j);
//   position = place after the shuffle (1-based); relay_id = "R" + position, two digits (no arm in the id).
//   Bytes: task.mjs canonical() of {schema, run_id, seed, relays}, relays listed in position order.
// Run: node assign.mjs <correction-relay dir> <seed> <families,comma-separated> <N_ARM> <run_id>
const [D, seed, fams, nArm, runId] = process.argv.slice(2);
const T = await import(D + "/task.mjs");
const F = fams.split(","), n = Number(nArm), k = F.length, per = n / (k * (k - 1));
if (!Number.isInteger(per) || per < 1) throw new Error(`N_ARM ${n} is not a positive multiple of k(k-1) = ${k * (k - 1)}`);
const rows = [];
for (const arm of ["correction", "neutral"]) for (const a of F) for (const b of F) if (a !== b) for (let i = 0; i < per; i++) rows.push({ arm, first_family: a, final_family: b });
const r = T.rng(seed);
for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
const relays = rows.map((x, i) => ({ relay_id: `R${String(i + 1).padStart(2, "0")}`, position: i + 1, ...x }));
process.stdout.write(T.canonical({ schema: "correction-relay-assignment/0.2", run_id: runId, seed, relays }));
