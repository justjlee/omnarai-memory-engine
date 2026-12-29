#!/usr/bin/env bash
# Safe deploy for the Omnarai Memory Engine.
#
# Why this exists: a direct-to-prod push on 2026-05-17 shipped a broken bundle
# and the site went blank. Vercel Instant Rollback only steps back one
# deployment, and every recent deploy was broken — so there was no good state
# to fall back to. This script makes that failure mode structurally impossible:
# it always builds locally, ships a PREVIEW first, and only promotes to
# production on an explicit, separate command after you've eyeballed the URL.
#
# Uses `vercel deploy --prebuilt` because the plain `vercel --prod` path kept
# losing its long-poll connection to api.vercel.com mid-build (ECONNRESET /
# ETIMEDOUT). Prebuilt uploads finished artifacts — no server-side build wait.
#
# Usage:
#   ./scripts/deploy.sh                 # build + ship a PREVIEW, print URL
#   ./scripts/deploy.sh --promote URL   # alias an already-verified preview to prod
set -euo pipefail
cd "$(dirname "$0")/.."

export PATH="/usr/local/bin:$HOME/.npm-global/bin:$PATH"

DOMAIN="engine.omnarai.org"   # canonical — used for the post-deploy bundle verification below.
# omnarai.vercel.app stays in PROD_DOMAINS: it must keep pointing at the newest
# build, because the 301/308 to this host lives in that build's vercel.json.
# All production custom domains that must be re-aliased to each new prod deployment.
# Vercel does NOT auto-follow new prod deploys here (this script uses --prebuilt + a
# manual alias), so any domain missing from this list silently serves a stale bundle.
# engine.omnarai.org added 2026-07-26 (canonical migration to omnarai.org in progress) —
# it was found parked on an old deployment precisely because it wasn't re-aliased here.
# omnarai-memory-engine.vercel.app added 2026-09-28: left parked on an old build it
# served 200 instead of the 301 its newer vercel.json carries.
PROD_DOMAINS=("omnarai.vercel.app" "engine.omnarai.org" "omnarai-memory-engine.vercel.app")

# ── Build stamp — /api/health + /api/manifest report WHICH build is live ────────────────
# Written before every build (preview AND promote) and restored on exit, so the committed
# api/_build-stamp.js stays "unstamped" and the working tree stays clean afterwards.
BUILD_STAMP_VALUE="$(date -u +%Y.%m.%d)+$(git rev-parse --short=7 HEAD 2>/dev/null || echo nogit)"
trap 'git checkout -q -- api/_build-stamp.js 2>/dev/null || true' EXIT
sed -i.bak -E "s/^export const BUILD_STAMP = \".*\";/export const BUILD_STAMP = \"${BUILD_STAMP_VALUE}\";/" api/_build-stamp.js && rm -f api/_build-stamp.js.bak
echo ">> Build stamp: ${BUILD_STAMP_VALUE}"
echo

# HARD gate: the bundle is built from LOCAL node_modules (--prebuilt), so a deploy
# worktree whose node_modules is a symlink to an older install ships the old SDK.
# With @vercel/blob 0.27 under the 2.x code, BlobPreconditionFailedError doesn't
# exist and every grown-memory write fails (2026-11-04). Fix: `npm ci` here.
echo ">> Installed @vercel/blob matches package-lock.json"
node -e '
const lock = require("./package-lock.json").packages["node_modules/@vercel/blob"].version;
const have = require("./node_modules/@vercel/blob/package.json").version;
if (have !== lock) { console.error(`   FAIL: node_modules has @vercel/blob ${have}, package-lock.json pins ${lock}. Run npm ci.`); process.exit(1); }
console.log(`   ok (${have})`);
' || exit 1
echo

# ── Count self-maintenance — no babysitting ──────────────────────────────────
# Every deploy (preview AND promote) first rewrites the corpus-count literals
# baked across the served docs (index.html, llms.txt, omnarai.context.md, …) to
# the live /api/info truth, so the numbers can never silently drift apart between
# surfaces. --require-live means: if the engine is unreachable, SKIP rather than
# downgrade to the local seed count. No human ever has to remember to run the sync.
echo ">> Auto-syncing doc counts + generated figures to live (no-drift guarantee)"
# FATAL on a real error (2026-10-14): this used to be '|| echo non-fatal', so a crash — or an
# unknown <!--live:KEY--> marker — shipped stale numbers behind a green deploy. An UNREACHABLE
# engine is not an error: --require-live skips the write cleanly and exits 0.
python3 scripts/sync-doc-counts.py --apply --require-live
echo

# HARD gate: no frozen corpus-shape literal in served code (2026-07-17 audit guard).
# Docs are handled above by sync-doc-counts; this covers api/ + src/.
echo ">> Shape-literal guard (no frozen corpus counts in api/ or src/)"
node scripts/check-shape-literals.mjs
echo

# HARD gate: no front-door doc pinned to a claim that has moved in /claims.json
# (2026-07-26 guard — a stale "null for Claude" utility line survived a v1→v2 flip
# in the highest-read-priority inheritance packet). Extends sync-doc-counts' no-drift
# guarantee from NUMBERS to CLAIMS.
echo ">> Claim-pin guard (front-door prose vs /claims.json)"
node scripts/check-claim-pins.mjs
echo

# HARD gate: served copy must not upgrade a certification tier (only C3 is "certified" / "genuine divergence").
# (2026-10-01 guard — the Divergences tab said all 6 certified splits survived adversarial pressure; only the 2 C3 did.)
echo ">> Tier-language guard (no C1/C2 described as certified or as pressure-tested)"
node scripts/check-tier-language.mjs
echo

# HARD gate: the Refutation Ledger must carry every refuted claim in /claims.json.
# (2026-08-23 guard — the Ledger sat at "Four Ideas" while the registry held six
# refuted claims, including the flagship dataset's own founding premise. Pins catch a
# claim MOVING; this catches one being OMITTED from the record that consolidates them.)
echo ">> Refutation-ledger completeness (every refuted claim is carried)"
node scripts/check-refutation-ledger.mjs
echo

# HARD gate: the claims registry itself (2026-10-15, registry 1.0.0). Schema-valid,
# histories consistent, no refuted claim left live, no frozen falsifier altered — and,
# against the LIVE /claims.json (what the public has already seen), nothing published
# rewritten or removed. Unreachable live → falls back to git:origin/main.
echo ">> Claims-registry integrity (schema + append-only against what is published)"
node scripts/check-claims-registry.mjs
echo

# HARD gate: the tool contract (2026-10-27). api/_contract.js is byte-identical to
# omnarai-mcp/contract.js, and the npm tools, the remote MCP tools/list, openai-tools.json
# and public/openapi.json all agree with it (modes, annotations, routes, parameter schemas,
# reviewed descriptions). It NEEDS the omnarai-mcp checkout this release pairs with — the
# sibling ../omnarai-mcp, or OMNARAI_MCP_DIR — and fails (never skips) without it.
echo ">> Tool-contract parity (npm · remote MCP · OpenAI · OpenAPI)"
node scripts/check-tool-contract.mjs
echo

# HARD gate: the remote MCP surface (2026-11-25). The remote tool list is GENERATED from the
# omnarai-mcp package (api/_remote-tools.js etc. are byte copies — scripts/sync-mcp-modules.mjs);
# serverInfo.version must equal the package version; one tool set across the contract, the endpoint
# and llms.txt; only one write tool, on one route. Same OMNARAI_MCP_DIR rule: fails, never skips.
echo ">> Remote MCP surface (generated copies · one version · one tool set · read-only allowlist)"
node scripts/check-mcp-surface.js
echo

# HARD gate: the omnarai_response envelope (2026-11-18). api/_response-envelope.js, its JSON Schema,
# public/openapi.json, llms.txt, agent-entry and the handlers name the same protocol, kinds and
# covered routes, and each trust token still matches its POLICY_CARD sentence. Offline.
echo ">> Response-envelope parity (schema · OpenAPI · llms.txt · agent-entry · handlers)"
node scripts/check-response-envelope.mjs
echo
# HARD gate: storage classes (2026-11-18). One storage door (api/_blob.js), every storage path in api/
# classified in api/_storage-classes.js, no bare reads of stored bodies, constant-time secret checks.
echo ">> Storage classes (one door · every path classified · constant-time secret checks)"
node scripts/check-storage-classes.mjs
echo
# HARD gate: the compatibility matrix (2026-11-25). public/compatibility.json may call an environment's write
# "verified" only when it cites a footprint; vendor documentation is never evidence (scripts/check-compatibility.mjs).
echo ">> Compatibility matrix (states · evidence · no documentation as evidence)"
node scripts/check-compatibility.mjs
echo
# HARD gate: Open Work stays readable at scale (2026-11-25). 50 tested claims and 50 attempts, every field at its
# limit: each claim digest, each tried line, the copy-a-prompt text and the MCP tool text must stay within budget.
echo ">> Open Work at scale (digests · tried list · prompt and MCP budgets at 50 claims + 50 attempts)"
node scripts/check-open-work-scale.mjs
echo
# HARD gate: untested is not C0-failed (2026-11-29, OMN-HO-2026-11-29 F-05). A payload that reports tier_distribution must
# also report tier_distribution_tested and the note, and the two must agree (scripts/check-tier-distribution.mjs).
echo ">> Tier distribution (tested-only split beside the legacy key · identities hold)"
node scripts/check-tier-distribution.mjs
echo
# HARD gate: /history is generated from governance/decision-log.md (2026-12-14, Carry Forward). It shipped 66 entries
# while the log held 117: a merged decision never reached the public page. Check only — a build never rewrites its inputs;
# on failure run node scripts/build-history.mjs, review the diff, and commit it.
echo ">> History matches the decision log (public/history.{md,html})"
node scripts/build-history.mjs --check
echo
# HARD gate: Carry Forward's served files are generated from carry-forward/ (2026-12-14) and carry none of the kit's
# preview fixtures. Check only; on failure run node scripts/build-carry-forward.mjs and commit the result.
echo ">> Carry Forward files match their sources (page · offline method · method index · machine route)"
node scripts/build-carry-forward.mjs --check
node --test scripts/test-carry-forward.mjs >/dev/null || { echo "   FAILED: node --test scripts/test-carry-forward.mjs"; exit 1; }
echo
# HARD gate: dated editions stay dated and bound to their Open Work records (2026-12-14). /studies and the engine home's
# state section show current standing only by reading /api/open-work at the point of reading (public/work-standing.mjs).
echo ">> Study standing bindings (dated editions · canonical links · no static status claims)"
node --test scripts/test-study-standing.mjs >/dev/null || { echo "   FAILED: node --test scripts/test-study-standing.mjs"; exit 1; }

# Blob read limit (2026-12-29): no public endpoint may need more than 20 Blob operations when warm, and the snapshot that
# makes that possible may never hold or serve anything that is not public (scripts/test-blob-read-budget.mjs). Hermetic.
echo ">> Blob read limit and snapshot safety"
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-blob-read-budget.mjs >/dev/null || { echo "   FAILED: node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-blob-read-budget.mjs"; exit 1; }
echo

if [[ "${1:-}" == "--promote" ]]; then
  # IMPORTANT: promotion is a real PRODUCTION deployment, not a preview alias.
  # Production-scoped env vars (OPENAI_API_KEY, YOUTUBE_API_KEY) are NOT injected
  # into preview deployments — aliasing a preview onto the prod domain silently
  # runs the site with semantic search and the video pipeline disabled. So we
  # rebuild the (already-verified) source and ship it with --prod.
  echo ">> Promoting to PRODUCTION (real prod env: OpenAI, YouTube, etc.)"
  if ! read -r -p "   Confirm production deploy? [y/N] " ok; then
    echo "   aborted: no confirmation on stdin (non-interactive shell)."
    echo "   If the curator has already authorised this, re-run as:"
    echo "     printf 'y\\n' | ./scripts/deploy.sh --promote <url>"
    exit 1
  fi
  [[ "$ok" == "y" || "$ok" == "Y" ]] || { echo "aborted."; exit 1; }
  npm run build
  vercel build --prod --yes
  node scripts/bake-open-work-static.mjs .vercel/output/static/open-work.html
  DEPLOY_OUT=$(vercel deploy --prebuilt --prod --yes 2>&1)
  echo "$DEPLOY_OUT"
  PROD_URL=$(echo "$DEPLOY_OUT" | grep -oE 'https://[a-z0-9-]+\.vercel\.app' | tail -1)
  # The custom domain does NOT follow new prod deployments on its own — without
  # this re-alias, $DOMAIN keeps serving the previous bundle indefinitely.
  if [[ -n "$PROD_URL" ]]; then
    # autoAssignCustomDomains is off for this project, so a --prod deploy is only
    # STAGED. `vercel alias set` moves the domains but NOT the project's production
    # pointer — and Vercel runs crons against that pointer. Alias-only promotion left
    # it parked on 2026-05-16 (a build with no crons), so the daily longitudinal
    # re-ask never fired from June to September. Promote first, then re-alias.
    # Once the pointer is unstuck, --prod deploys usually move it themselves and
    # promote answers 409 "already the current production deployment" — success.
    # The cron-host check below is the real verdict either way.
    echo ">> Promoting $PROD_URL to the project's production deployment"
    PROMOTE_OUT=$(vercel promote "$PROD_URL" --yes 2>&1 || true)
    echo "$PROMOTE_OUT" | grep -E "Success|already the current production|Error" || true
    for d in "${PROD_DOMAINS[@]}"; do
      echo ">> Re-aliasing $d → $PROD_URL"
      vercel alias set "$PROD_URL" "$d"
    done
  else
    echo ">> WARNING: could not parse prod deployment URL — re-alias manually: ${PROD_DOMAINS[*]}"
  fi
  sleep 4
  # NOTE: Vite content hashes can contain '-' (e.g. index-Cp_tZI-U.js). The old
  # character class omitted it, so on such a build BOTH greps matched nothing and
  # `set -euo pipefail` aborted the script — reporting exit 1 on a deploy that had
  # already succeeded and aliased. Keep '-' in the class. (2026-08-23)
  LIVE_BUNDLE=$(curl -s -H "x-omnarai-self:1" "https://$DOMAIN" | grep -oE 'index-[A-Za-z0-9_-]+\.js' | head -1 || true)
  LOCAL_BUNDLE=$(ls dist/assets | grep -oE 'index-[A-Za-z0-9_-]+\.js' | head -1 || true)
  echo ">> Live bundle: ${LIVE_BUNDLE:-<none>} · local build: ${LOCAL_BUNDLE:-<none>}"
  if [[ -n "$LIVE_BUNDLE" && "$LIVE_BUNDLE" == "$LOCAL_BUNDLE" ]]; then
    echo ">> Done. $DOMAIN is serving this build."
  else
    echo ">> WARNING: live bundle does not match local build — alias may be stale."
  fi
  # Serving the build is not the same as Vercel scheduling it. Crons run against
  # the host in the project's cron definitions — it must be THIS build, or the
  # daily re-ask keeps running the previous code. (`vercel crons ls` alone can't
  # tell: with unchanged vercel.json crons it looks registered either way.)
  PROJECT_ID=$(node -p 'require("./.vercel/project.json").projectId')
  CRON_HOSTS=$(vercel api "/v9/projects/$PROJECT_ID" 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log((JSON.parse(s).crons?.definitions||[]).map(d=>d.host).join(" "))}catch{console.log("")}})' || true)
  if [[ -n "$PROD_URL" && " $CRON_HOSTS " == *" ${PROD_URL#https://} "* ]]; then
    echo ">> Crons registered on this build."
  elif [[ -z "$CRON_HOSTS" ]]; then
    echo ">> WARNING: no crons registered (or unreadable) — the daily re-ask will not fire. Run: vercel promote $PROD_URL, then: vercel crons ls"
  else
    echo ">> WARNING: crons are registered on a DIFFERENT build ($CRON_HOSTS) — they will run old code. Run: vercel promote $PROD_URL"
  fi
  echo
  echo ">> Post-deploy arrival check (simulate a visiting intelligence)"
  # Now that live reflects this build, assert completeness + count-congruence.
  node scripts/arrival-check.mjs || \
    echo "   ^ WARNING: arrival check found issues on the live site (see above)."
  echo
  echo ">> API-contract gate (D1–D4 regression probes — scripts/omnarai-verify.sh)"
  # HARD gate: a promote that breaks the API contract must exit red, not ship
  # quietly. (Runs against prod because preview curl is blocked by Deployment
  # Protection.) On failure: fix forward or re-promote the previous good deploy.
  if ! bash scripts/omnarai-verify.sh; then
    echo ">> 🔴 CONTRACT GATE FAILED — $DOMAIN is serving a build that violates the API contract."
    echo ">>    Fix forward immediately, or re-promote the last good deployment."
    exit 1
  fi
  echo
  # Warm the Open Work index first (2026-12-08): /open-work is filled in from it within a time budget, and on a cold
  # start the page is served without its list. A new build is always cold, so the first readers (and this gate) saw it.
  for _ in 1 2 3; do curl -s -o /dev/null -m 20 -H "x-omnarai-self: 1" -H "accept: application/json" "https://$DOMAIN/api/open-work" || true; done
  echo ">> Dual-native gate (engine surfaces — scripts/dual-native-check.mjs)"
  # HARD gate: the Dual-Native Charter is law, not aspiration. A promote that makes
  # a machine visitor second-class (music not in the contract, arrival loop or MCP
  # unadvertised) must exit red. Engine scope only — the front door gates its own
  # surfaces in omnarai-home/deploy.sh.
  if ! node scripts/dual-native-check.mjs --scope engine; then
    echo ">> 🔴 DUAL-NATIVE GATE FAILED — $DOMAIN violates the charter for machine visitors."
    exit 1
  fi
  echo
  echo ">> Compatibility evidence (every footprint the matrix cites is publicly readable on $DOMAIN)"
  if ! node scripts/check-compatibility.mjs --live --engine "https://$DOMAIN"; then
    echo ">> 🔴 COMPATIBILITY GATE FAILED — the matrix cites evidence nobody can check."
    exit 1
  fi
  echo
  echo ">> Tier distribution on $DOMAIN (/api/stats and /api/divergences carry the tested-only split)"
  if ! node scripts/check-tier-distribution.mjs --live --engine "https://$DOMAIN"; then
    echo ">> 🔴 TIER-DISTRIBUTION GATE FAILED — $DOMAIN reports tiers without the tested-only split, or they disagree."
    exit 1
  fi
  echo
  echo ">> Surface-numbers gate (engine surfaces — scripts/check-surfaces.mjs --scope engine)"
  # HARD gate (2026-10-14): every counted figure on every page this deploy ships must equal the live
  # numbers, a release-pinned figure, a dated snapshot, or an allowlisted historical figure. Numeric
  # inconsistency between surfaces is a defect in what Omnarai IS, not a cosmetic one. The front door
  # and Hugging Face are gated by their own deploy / the weekly check. Exit 2 (live truth unreachable)
  # judged nothing and is reported, not failed.
  GATE_RC=0
  node scripts/check-surfaces.mjs --scope engine || GATE_RC=$?
  if [[ "$GATE_RC" == "1" ]]; then
    echo ">> 🔴 SURFACE-NUMBERS GATE FAILED — $DOMAIN is serving a figure that disagrees with the live numbers."
    echo ">>    Fix forward: markers/tokens in public/*, scripts/sync-doc-counts.py; allowlist only HISTORY (api/_surface-allowlist.js)."
    exit 1
  elif [[ "$GATE_RC" != "0" ]]; then
    echo ">> 🟡 surface-numbers gate could not judge (exit $GATE_RC) — re-run: node scripts/check-surfaces.mjs --scope engine"
  fi
  exit 0
fi

echo ">> 1/4  Local production build (catches the crash before Vercel does)"
npm run build

echo ">> 2/4  vercel build (Build Output API → .vercel/output/)"
vercel build --yes
node scripts/bake-open-work-static.mjs .vercel/output/static/open-work.html

echo ">> 3/4  Shipping PREVIEW (not production)"
DEPLOY_LOG=$(vercel deploy --prebuilt --yes 2>&1)
echo "$DEPLOY_LOG"
PREVIEW_URL=$(echo "$DEPLOY_LOG" | grep -oE 'https://[a-z0-9-]+\.vercel\.app' | tail -1)
[[ -z "$PREVIEW_URL" ]] && { echo "ERROR: could not parse preview URL from deploy output"; exit 1; }

echo ">> 4/4  Preview live:"
echo "   $PREVIEW_URL"
echo
echo "   Open it. Confirm the page renders and the console is clean."
echo "   When satisfied, promote it to production with:"
echo
echo "     ./scripts/deploy.sh --promote $PREVIEW_URL"
echo
echo "   Production ($DOMAIN) is untouched until you run that."
