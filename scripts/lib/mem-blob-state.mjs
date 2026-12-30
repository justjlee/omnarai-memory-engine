// Rehearsal-only: let several separate CLI processes share ONE in-memory store, so a rehearsal can run the curator
// tool's real commands one after another, exactly as an operator types them (2026-12-12, crediting rehearsal).
// Load it AFTER register-mem-blob.mjs:
//
//   MEM_BLOB_STATE=<file.json> node --import ./scripts/lib/register-mem-blob.mjs --import ./scripts/lib/mem-blob-state.mjs <script> …
//
// At start it restores both mem-blob stores (public and private) from <file.json> if it exists; at exit it writes them
// back. The file is a plain local JSON file: nothing here can reach a real store (register-mem-blob.mjs has already
// swapped @vercel/blob for scripts/lib/mem-blob.mjs and removed every token from the environment). It refuses to run
// without the in-memory store, so it can never be pointed at production.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const S = globalThis.__MEM_BLOB__;
if (!S || !(S.files instanceof Map)) throw new Error("mem-blob-state: load ./scripts/lib/register-mem-blob.mjs first (the in-memory store is not installed)");
const file = process.env.MEM_BLOB_STATE;
if (!file) throw new Error("mem-blob-state: set MEM_BLOB_STATE=<local file.json>");

const toRows = (m) => [...m.entries()].map(([k, v]) => [k, { body: v.body, etag: v.etag, uploadedAt: v.uploadedAt instanceof Date ? v.uploadedAt.getTime() : 0, contentType: v.contentType }]);
const fromRows = (m, rows) => { m.clear(); for (const [k, v] of rows || []) m.set(k, { body: v.body, etag: v.etag, prev: null, uploadedAt: new Date(v.uploadedAt), contentType: v.contentType }); };

if (existsSync(file)) {
  const st = JSON.parse(readFileSync(file, "utf8"));
  fromRows(S.files, st.public);
  fromRows(S.pfiles, st.private);
}
process.on("exit", () => {
  writeFileSync(file, JSON.stringify({ schema: "mem-blob-state/1", public: toRows(S.files), private: toRows(S.pfiles) }));
});
