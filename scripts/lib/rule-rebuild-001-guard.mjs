// rule-rebuild-001 runner guard, loaded with --import before every implementer program. With Node's permission model
// (no child process, no worker, no read or write outside the program's folder) it keeps the program offline: every
// network module is refused at resolve time, for import and require alike, and the global network APIs are removed.
import module from "node:module";

const BANNED = new Set(["net", "http", "https", "http2", "dns", "tls", "dgram", "child_process", "worker_threads", "cluster", "inspector", "undici", "repl", "vm", "wasi"]);
const bare = (spec) => String(spec).replace(/^node:/, "").split("/")[0];
module.registerHooks({
  resolve(spec, ctx, next) {
    if (BANNED.has(bare(spec))) throw new Error(`rule-rebuild-001 runner: module ${spec} is refused (programs run offline)`);
    return next(spec, ctx);
  },
});
for (const k of ["fetch", "WebSocket", "EventSource", "XMLHttpRequest", "Request", "Response", "Headers"]) {
  Object.defineProperty(globalThis, k, { value: undefined, configurable: false, writable: false });
}
Object.defineProperty(process, "binding", { value: () => { throw new Error("rule-rebuild-001 runner: process.binding is refused"); }, configurable: false, writable: false });
