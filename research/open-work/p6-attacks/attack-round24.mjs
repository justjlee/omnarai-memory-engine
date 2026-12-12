// Round 24 (Buffy, item 12A), evidence on the start marker at 8bdce97: A10, A11, A12.
// Run: P6BASE=<dir> node research/open-work/p6-attacks/attack-round24.mjs   (from the repo root)
// Fake network only; no keys; no model call.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const LIVE = process.env.REPO ? path.resolve(process.env.REPO, "scripts/correction-relay-live.mjs") : fileURLToPath(new URL("../../../scripts/correction-relay-live.mjs", import.meta.url));
const REPO_ROOT = path.dirname(path.dirname(LIVE));
const BASE = path.resolve(process.env.P6BASE ?? "p6-attacks-out-r24");
fs.rmSync(BASE, { recursive: true, force: true }); fs.mkdirSync(BASE, { recursive: true });
const out = (n) => path.join(BASE, n);
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const files = (d) => (fs.existsSync(d) ? fs.readdirSync(d) : []);
const state = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")).state ?? "(no state)"; } catch { return "unparseable"; } };
const res = [];
const say = (id, verdict, detail) => { console.log(`${id} :: ${verdict} :: ${detail}`); res.push({ id, verdict, detail }); };
const runChild = (code) => spawnSync(process.execPath, ["--input-type=module", "-e", code], { cwd: REPO_ROOT, encoding: "utf8" });

// A10: the process dies between the temp file's write and its hard link.
{
  const dir = out("A10"); fs.mkdirSync(dir, { recursive: true });
  const marker = path.join(dir, "STARTED-correction-relay-001.json"), led = path.join(dir, "reservations.log");
  const p = runChild(`import fs from "node:fs"; const { dryRun } = await import(${JSON.stringify(LIVE)});
fs.linkSync = () => process.kill(process.pid, "SIGKILL");
await dryRun({ outDir: ${JSON.stringify(path.join(dir, "out1"))}, startMarker: ${JSON.stringify(marker)},
  reserve: (u) => fs.appendFileSync(${JSON.stringify(led)}, "reserved " + u + "\\n") });`);
  const after = files(dir).sort();
  const held = fs.existsSync(led) ? fs.readFileSync(led, "utf8").split("\n").filter(Boolean).length : 0;
  const stray = after.filter((f) => /\.tmp-/.test(f));
  let two = null, err = null;
  try { two = await (await import(LIVE)).dryRun({ outDir: path.join(dir, "out2"), startMarker: marker, reserve: (u) => fs.appendFileSync(led, "reserved " + u + "\n") }); } catch (e) { err = e.message; }
  const held2 = fs.readFileSync(led, "utf8").split("\n").filter(Boolean);
  const stillStray = files(dir).filter((f) => /\.tmp-/.test(f));
  say("A10 crash between the temp write and the hard link", two ? "RETRY RUNS" : "RETRY REFUSED",
    `signal=${p.signal} dir after crash=${JSON.stringify(after)} reservations after crash=${held} stray temp=${JSON.stringify(stray)} retry calls=${two?.summary.calls} retry err=${JSON.stringify(err)} reservations total=${held2.length} ${JSON.stringify(held2)} stray temp now=${JSON.stringify(stillStray)} marker now=${fs.existsSync(marker) ? state(marker) : "absent"} dir entries=${JSON.stringify([...fs.readdirSync(dir)].sort())}`);
}

// A11: a marker that says "started" is overwritten with garbage by hand.
{
  const dir = out("A11"); fs.mkdirSync(dir, { recursive: true });
  const marker = path.join(dir, "STARTED-correction-relay-001.json"), led = path.join(dir, "reservations.log");
  const one = await (await import(LIVE)).dryRun({ outDir: path.join(dir, "out1"), startMarker: marker, reserve: (u) => fs.appendFileSync(led, "reserved " + u + "\n") });
  const startedSha = sha(marker), startedState = state(marker);
  fs.writeFileSync(marker, "this is not JSON\n");
  const garbageSha = sha(marker);
  let e1 = null, mid = null;
  try { mid = await (await import(LIVE)).dryRun({ outDir: path.join(dir, "out2"), startMarker: marker }); } catch (e) { e1 = e.message; }
  let e2 = null, two = null;
  try { two = await (await import(LIVE)).dryRun({ outDir: path.join(dir, "out3"), startMarker: marker, resolvePreReservation: garbageSha, reserve: (u) => fs.appendFileSync(led, "reserved " + u + "\n") }); } catch (e) { e2 = e.message; }
  const held = fs.readFileSync(led, "utf8").split("\n").filter(Boolean);
  const arch = files(dir).filter((f) => /^ABANDONED-/.test(f));
  let archObj = null; try { archObj = arch.length ? JSON.parse(fs.readFileSync(path.join(dir, arch[0]), "utf8")) : null; } catch {}
  say("A11 a started marker overwritten with garbage", two ? "FREED AS TORN, SECOND START RUNS" : "NOT FREED",
    `first start calls=${one.summary.calls} state=${startedState} sha=${startedSha} garbage sha=${garbageSha} refuse without the flag=${!!e1} refusal names sha=${e1 ? e1.includes(garbageSha) : false} freed calls=${two?.summary.calls} ledger=${JSON.stringify(held)} archive=${JSON.stringify(arch)} archive keeps torn base64=${!!archObj?.torn_marker_base64} archive state=${archObj?.state} archive names new sha=${archObj?.resolved_marker_sha256 === garbageSha} second start err=${JSON.stringify(e2)}`);
}

// A12: two starts at once on a file system where hard links fail (EXDEV).
{
  const dir = out("A12"); fs.mkdirSync(dir, { recursive: true });
  const marker = path.join(dir, "STARTED-correction-relay-001.json"), led = path.join(dir, "reservations.log");
  const code = (o) => `import fs from "node:fs"; const { dryRun } = await import(${JSON.stringify(LIVE)});
fs.linkSync = () => { const e = new Error("EXDEV: cross-device link not permitted"); e.code = "EXDEV"; throw e; };
try { const r = await dryRun({ outDir: ${JSON.stringify(o)}, startMarker: ${JSON.stringify(marker)}, reserve: (u) => fs.appendFileSync(${JSON.stringify(led)}, "reserved " + u + "\\n") });
  console.log("OK calls=" + r.summary.calls + " marker=" + fs.readFileSync(${JSON.stringify(marker)}, "utf8").replace(/\\s+/g, " ")); } catch (e) { console.log("ERR " + e.message); process.exitCode = 3; }`;
  const ps = [path.join(dir, "o1"), path.join(dir, "o2")].map((o) =>
    import("node:child_process").then(({ spawn }) => new Promise((ok) => { const p = spawn(process.execPath, ["--input-type=module", "-e", code(o)], { cwd: REPO_ROOT }); let s = ""; p.stdout.on("data", (d) => (s += d)); p.stderr.on("data", (d) => (s += d)); p.on("close", (c) => ok({ c, s: s.trim() })); })));
  const rr = await Promise.all(ps);
  const held = fs.existsSync(led) ? fs.readFileSync(led, "utf8").split("\n").filter(Boolean) : [];
  say("A12 two starts at once where hard links fail (EXDEV)", held.length === 1 ? "ONE START ONLY" : "STARTED TWICE",
    `reservations=${held.length} marker state=${fs.existsSync(marker) ? state(marker) : "absent"} stray temp=${JSON.stringify(files(dir).filter((f) => /\.tmp-/.test(f)))} results=${JSON.stringify(rr)}`);
}
fs.writeFileSync(out("results.json"), JSON.stringify(res, null, 1));
