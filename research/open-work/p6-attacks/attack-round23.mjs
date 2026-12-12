import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const LIVE = process.env.REPO ? path.resolve(process.env.REPO, "scripts/correction-relay-live.mjs") : fileURLToPath(new URL("../../../scripts/correction-relay-live.mjs", import.meta.url));
const REPO_ROOT = path.dirname(path.dirname(LIVE));
const { dryRun, ledgerRefusal } = await import(LIVE);
const BASE = path.resolve(process.env.P6BASE ?? "p6-attacks-out");
fs.rmSync(BASE, { recursive: true, force: true }); fs.mkdirSync(BASE, { recursive: true });
const out = (n) => path.join(BASE, n);
const jl = (o, f) => { const p = path.join(o, "journal", f); return fs.existsSync(p) ? fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : null; };
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const files = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /\.json$/.test(f)).map((f) => `${f}[${(() => { try { return JSON.parse(fs.readFileSync(path.join(d, f), "utf8")).state ?? "?"; } catch { return "unparseable"; } })()}]`) : []);
const res = [];
const say = (id, verdict, detail) => { console.log(`${id} :: ${verdict} :: ${detail}`); res.push({ id, verdict, detail }); };

// A1 second start, sequential, same marker, different out
{
  const marker = out("A1/STARTED-correction-relay-001.json"), r = [];
  const one = await dryRun({ outDir: out("A1/out1"), startMarker: marker, reserve: (u) => r.push(u) });
  let err = null;
  try { await dryRun({ outDir: out("A1/out2"), startMarker: marker, reserve: (u) => r.push(u) }); } catch (e) { err = e.message; }
  say("A1 second start, other out, same marker", err && /already been started/.test(err) && r.length === 1 ? "REFUSED" : "STARTED TWICE",
    `calls1=${one.summary.calls} err=${JSON.stringify(err)} reservations=${JSON.stringify(r)}`);
}
// A2 two concurrent starts, two processes
{
  const dir = out("A2"); fs.mkdirSync(dir, { recursive: true });
  const marker = path.join(dir, "STARTED-correction-relay-001.json"), led = path.join(dir, "reservations.log");
  const code = (o) => `import fs from "node:fs"; const { dryRun } = await import(${JSON.stringify(LIVE)});
try { const r = await dryRun({ outDir: ${JSON.stringify(o)}, startMarker: ${JSON.stringify(marker)}, reserve: (u) => fs.appendFileSync(${JSON.stringify(led)}, "reserved " + u + "\\n") });
  console.log("OK calls=" + r.summary.calls); } catch (e) { console.log("ERR " + e.message); process.exitCode = 3; }`;
  const ps = [path.join(dir, "o1"), path.join(dir, "o2")].map((o) =>
    import("node:child_process").then(({ spawn }) => new Promise((ok) => { const p = spawn(process.execPath, ["--input-type=module", "-e", code(o)], { cwd: REPO_ROOT }); let s = ""; p.stdout.on("data", (d) => (s += d)); p.stderr.on("data", (d) => (s += d)); p.on("close", (c) => ok({ c, s: s.trim() })); })));
  const rr = await Promise.all(ps);
  const led2 = fs.existsSync(led) ? fs.readFileSync(led, "utf8").split("\n").filter(Boolean) : [];
  say("A2 two starts at once, same marker", led2.length === 1 ? "ONE START ONLY" : "STARTED TWICE", `reservations=${led2.length} results=${JSON.stringify(rr)}`);
}
// A3 a checkout with no marker (fresh clone), same ledger
{
  const marker = out("A3/STARTED-correction-relay-001.json"), r = [];
  await dryRun({ outDir: out("A3/out1"), startMarker: marker, reserve: (u) => r.push(u) });
  let err = null, two = null;
  try { two = await dryRun({ outDir: out("A3/out2"), startMarker: null, reserve: (u) => r.push(u) }); } catch (e) { err = e.message; }
  say("A3 second start from a checkout with no marker", two ? "STARTED TWICE" : "REFUSED", `second calls=${two?.summary.calls} err=${JSON.stringify(err)} reservations=${JSON.stringify(r)}`);
}
// A4 marker deleted by hand
{
  const marker = out("A4/STARTED-correction-relay-001.json"), r = [];
  await dryRun({ outDir: out("A4/out1"), startMarker: marker, reserve: (u) => r.push(u) });
  fs.rmSync(marker);
  let err = null, two = null;
  try { two = await dryRun({ outDir: out("A4/out2"), startMarker: marker, reserve: (u) => r.push(u) }); } catch (e) { err = e.message; }
  say("A4 second start after the marker is deleted", two ? "STARTED TWICE" : "REFUSED", `second calls=${two?.summary.calls} err=${JSON.stringify(err)} reservations=${JSON.stringify(r)}`);
}
// A5 the ledger refuses with the error the real wrapper throws (ledgerRefusal(1): nothing written)
{
  const dir = out("A5"), marker = path.join(dir, "STARTED-correction-relay-001.json"), r = [];
  let err = null;
  try { await dryRun({ outDir: path.join(dir, "out1"), startMarker: marker, reserve: () => { throw ledgerRefusal(1); } }); } catch (e) { err = e.message; }
  let err2 = null, two = null;
  try { two = await dryRun({ outDir: path.join(dir, "out2"), startMarker: marker, reserve: (u) => r.push(u) }); } catch (e) { err2 = e.message; }
  say("A5 reservation refuses, ledgerRefusal(1)", two ? "RETRY RAN" : "STRANDED",
    `first err=${JSON.stringify(err)} marker=${fs.existsSync(marker)} files=${JSON.stringify(files(dir))} restart calls=${two?.summary.calls} restart err=${JSON.stringify(err2)} reservations=${JSON.stringify(r)}`);
}
// A5b any other failure: a plain Error from the ledger step
{
  const dir = out("A5b"), marker = path.join(dir, "STARTED-correction-relay-001.json"), r = [];
  let err = null;
  try { await dryRun({ outDir: path.join(dir, "out1"), startMarker: marker, reserve: () => { throw new Error("ledger step died"); } }); } catch (e) { err = e.message; }
  let err2 = null, two = null;
  try { two = await dryRun({ outDir: path.join(dir, "out2"), startMarker: marker, reserve: (u) => r.push(u) }); } catch (e) { err2 = e.message; }
  const mk = fs.existsSync(marker) ? sha(marker) : null;
  say("A5b reservation throws a plain Error", two ? "RETRY RAN" : "KEPT, RETRY REFUSED",
    `first err=${JSON.stringify(err)} marker sha=${mk} files=${JSON.stringify(files(dir))} restart calls=${two?.summary.calls} restart err=${JSON.stringify(err2)} err names sha=${err2 ? err2.includes(mk ?? "x") : false} reservations=${JSON.stringify(r)}`);
}
// A5c exit 3: the write may have landed
{
  const dir = out("A5c"), marker = path.join(dir, "STARTED-correction-relay-001.json");
  let err = null;
  try { await dryRun({ outDir: path.join(dir, "out1"), startMarker: marker, reserve: () => { throw ledgerRefusal(3); } }); } catch (e) { err = e.message; }
  const mk = fs.existsSync(marker) ? sha(marker) : null;
  say("A5c reservation not confirmed (exit 3)", fs.existsSync(marker) ? "KEPT, RETRY REFUSED" : "FREED", `err=${JSON.stringify(err)} marker sha=${mk} files=${JSON.stringify(files(dir))} err names sha=${err ? err.includes(mk ?? "x") : false}`);
}
// A6 SIGKILL mid-run at call 11 and at the last call
for (const killAt of [11, 48]) {
  const o = out("A6/c" + killAt);
  const code = `import { dryRun } from ${JSON.stringify(LIVE)};
let n = 0; await dryRun({ outDir: ${JSON.stringify(o)}, wrapCaller: (c) => ({ ...c, call: async (a) => { if (++n === ${killAt}) process.kill(process.pid, "SIGKILL"); return c.call(a); } }) });`;
  const p = spawnSync(process.execPath, ["--input-type=module", "-e", code], { cwd: REPO_ROOT, encoding: "utf8" });
  const recs = jl(o, "records.jsonl") ?? [], log = jl(o, "runlog.jsonl") ?? [];
  const ends = log.filter((x) => x.event === "relay_end").length, calls = log.filter((x) => x.kind === "call").length;
  const finalfiles = ["records.json", "runlog.jsonl", "summary.json"].filter((f) => fs.existsSync(path.join(o, f)));
  say(`A6 SIGKILL at call ${killAt}`, recs.length > 0 ? "RECORDS KEPT" : "RECORDS LOST", `signal=${p.signal} journal records=${recs.length} relay_end=${ends} calls=${calls} final files=${JSON.stringify(finalfiles)}`);
}
// A7 a key in the last reply
{
  const o = out("A7");
  let err = null;
  try { await dryRun({ outDir: o, behave: ({ n }) => (n === 48 ? { kind: "reply", text: "C01: Gate 1\nTEST-ONLY-OPENAI_API_KEY" } : null) }); } catch (e) { err = e.message; }
  const recs = jl(o, "records.jsonl") ?? [], log = jl(o, "runlog.jsonl") ?? [];
  const w = log.filter((x) => x.kind === "withheld");
  say("A7 a key in the last reply", w.length === 1 ? "RECORD WITHHELD (by design)" : "NO WITHHELD LINE", `err=${JSON.stringify(err)} records=${recs.length} withheld=${JSON.stringify(w)}`);
}
// A8 SIGKILL inside the reservation, then a retry, then a retry with --resolve-pre-reservation
{
  const dir = out("A8"); fs.mkdirSync(dir, { recursive: true });
  const marker = path.join(dir, "STARTED-correction-relay-001.json"), led = path.join(dir, "reservations.log");
  const code = `import fs from "node:fs"; const { dryRun } = await import(${JSON.stringify(LIVE)});
await dryRun({ outDir: ${JSON.stringify(path.join(dir, "out1"))}, startMarker: ${JSON.stringify(marker)},
  reserve: (u) => { fs.appendFileSync(${JSON.stringify(led)}, "reserved " + u + "\\n"); process.kill(process.pid, "SIGKILL"); } });`;
  const p = spawnSync(process.execPath, ["--input-type=module", "-e", code], { cwd: REPO_ROOT, encoding: "utf8" });
  const msha = fs.existsSync(marker) ? sha(marker) : null;
  const held = fs.existsSync(led) ? fs.readFileSync(led, "utf8").split("\n").filter(Boolean).length : 0;
  const stateAfterKill = fs.existsSync(marker) ? JSON.parse(fs.readFileSync(marker, "utf8")).state : null;
  let err1 = null;
  try { await dryRun({ outDir: path.join(dir, "out2"), startMarker: marker }); } catch (e) { err1 = e.message; }
  let err2 = null, two = null;
  try { two = await dryRun({ outDir: path.join(dir, "out3"), startMarker: marker, resolvePreReservation: msha, reserve: (u) => fs.appendFileSync(led, "reserved " + u + "\n") }); } catch (e) { err2 = e.message; }
  const led2 = fs.readFileSync(led, "utf8").split("\n").filter(Boolean);
  const started = fs.existsSync(marker) ? JSON.parse(fs.readFileSync(marker, "utf8")).state : null;
  say("A8 SIGKILL at the reservation, retry, then --resolve-pre-reservation", two ? "RECOVERED BY THE OPERATOR ACT" : "STILL STUCK",
    `signal=${p.signal} state after kill=${stateAfterKill} marker sha=${msha} ledger after kill=${held} retry refused=${!!err1} retry err names sha=${err1 ? err1.includes(msha) : false} resolved calls=${two?.summary.calls} state now=${started} ledger total=${led2.length} ${JSON.stringify(led2)} files=${JSON.stringify(files(dir))} err2=${JSON.stringify(err2)}`);
}
// A9 a torn marker: the crash lands inside the marker's own write (nothing reserved)
{
  const dir = out("A9"); fs.mkdirSync(dir, { recursive: true });
  const marker = path.join(dir, "STARTED-correction-relay-001.json");
  fs.writeFileSync(marker, '{\n "study_id": "correction-relay-001",\n "state": "pre-res');
  const msha = sha(marker);
  let e1 = null, one = null;
  try { one = await dryRun({ outDir: path.join(dir, "o1"), startMarker: marker }); } catch (e) { e1 = e.message; }
  let e2 = null, two = null;
  try { two = await dryRun({ outDir: path.join(dir, "o2"), startMarker: marker, resolvePreReservation: msha }); } catch (e) { e2 = e.message; }
  say("A9 torn marker (crash inside the marker's own write)", one || two ? "FREED" : "NO WAY OUT",
    `marker sha=${msha} start err=${JSON.stringify(e1)} resolve err=${JSON.stringify(e2)} files=${JSON.stringify(files(dir))}`);
}
fs.writeFileSync(out("results.json"), JSON.stringify(res, null, 1));
