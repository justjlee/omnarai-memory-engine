// Curator-prompted; initiated by xz; Manus (OpenAI ChatGPT; exact model identifier unavailable).
// TEST-ONLY loader: registry validators transitively import Blob SDK; none of its operations may run.
import { registerHooks } from "node:module";
import { syncBuiltinESMExports } from "node:module";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
const forbidden = () => { throw new Error("FRESHNESS_OFFLINE: network/storage/model operations forbidden"); };
globalThis.fetch = forbidden;
for (const transport of [http, https]) { transport.request = forbidden; transport.get = forbidden; }
net.connect = forbidden; net.createConnection = forbidden; tls.connect = forbidden;
syncBuiltinESMExports();
const stub = "data:text/javascript," + encodeURIComponent(`
  const forbidden = () => { throw new Error("FRESHNESS_OFFLINE: Blob operation forbidden"); };
  export const list = forbidden, put = forbidden, head = forbidden, del = forbidden, get = forbidden;
  export class BlobPreconditionFailedError extends Error {}
`);
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "@vercel/blob") return { url: stub, shortCircuit: true, format: "module" };
  return nextResolve(specifier, context);
} });
