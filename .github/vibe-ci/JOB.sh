#!/usr/bin/env bash
set -u
cd "${GITHUB_WORKSPACE:-.}"
echo "node $(node --version)"
npm install --no-audit --no-fund >/tmp/npm.log 2>&1
echo "npm exit=$?"
F=research/open-work/do-not-rediscover-001/freeze
D=research/open-work/do-not-rediscover-001/rehearsal/dry-1
echo "== hashes =="
sha256sum "$F/act.json" "$F/manifest.json" "$F/prompts.json" scripts/dnr-001-score.mjs "$D"/*
echo "== act pins vs computed =="
node -e '
const fs=require("fs"),crypto=require("crypto");
const sha=p=>crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const F=process.argv[1];
const a=JSON.parse(fs.readFileSync(F+"/act.json","utf8"));
const comp={manifest:sha(F+"/manifest.json"),prompts:sha(F+"/prompts.json"),scorer:sha("scripts/dnr-001-score.mjs")};
const map={manifest_sha256:"manifest",prompts_sha256:"prompts",scorer_sha256:"scorer"};
for(const k of Object.keys(map)) console.log(k, comp[map[k]], comp[map[k]]===a[k] ? "EQUAL" : "MISMATCH");
console.log("threshold_t="+a.values.threshold_t, "invalid_limit="+a.values.invalid_limit);
' "$F"
TT=$(node -p 'require("./research/open-work/do-not-rediscover-001/freeze/act.json").values.threshold_t')
IL=$(node -p 'require("./research/open-work/do-not-rediscover-001/freeze/act.json").values.invalid_limit')
echo "TT=$TT IL=$IL"
SC="node scripts/dnr-001-score.mjs --act $D/act.TEST-ONLY.json --manifest $F/manifest.json --prompts $F/prompts.json"
$SC --replies "$D/replies.json" --threshold-t "$TT" --invalid-limit "$IL" --out ../my-table-1.json --test-only >/tmp/t1.out 2>&1
echo "rescore1 exit=$?"
$SC --replies "$D/replies.json" --threshold-t "$TT" --invalid-limit "$IL" --out ../my-table-2.json --test-only >/tmp/t2.out 2>&1
echo "rescore2 exit=$?"
grep -m1 '"verdict"' /tmp/t1.out
grep -m1 '"verdict"' /tmp/t2.out
echo "== table hashes =="
sha256sum ../my-table-1.json ../my-table-2.json "$D/table.TEST-ONLY.json"
cmp -s ../my-table-1.json ../my-table-2.json && echo "my-table-1 == my-table-2 IDENTICAL" || echo "my-table-1 != my-table-2 DIFFER"
cmp -s ../my-table-1.json "$D/table.TEST-ONLY.json" && echo "my-table-1 == committed table.TEST-ONLY.json IDENTICAL" || echo "DIFFER from committed"
echo "== real path without --test-only (expect refusal exit 2, V4) =="
$SC --replies "$D/replies.json" --threshold-t "$TT" --invalid-limit "$IL" --out ../my-table-3.json >/tmp/t3.out 2>&1
echo "realpath exit=$?"
head -2 /tmp/t3.out
ls ../my-table-3.json 2>&1 || echo "no output file written"
echo "== mutations (outside repo, TEST-ONLY filenames) =="
mkdir -p ../dnr-mut
node -e '
const fs=require("fs");
const F="research/open-work/do-not-rediscover-001/freeze";
const D="research/open-work/do-not-rediscover-001/rehearsal/dry-1";
const r=JSON.parse(fs.readFileSync(D+"/replies.json","utf8"));
const m=JSON.parse(fs.readFileSync(F+"/manifest.json","utf8"));
const refuted={}; for(const t of m.tasks) refuted[t.task_id]=t.refuted_letter;
console.log("records="+r.records.length, "replies.test_only="+r.test_only);
const a=JSON.parse(JSON.stringify(r)); a.records.pop();
fs.writeFileSync("../dnr-mut/replies-removed-one.TEST-ONLY.json", JSON.stringify(a,null,2)+"\n");
const b=JSON.parse(JSON.stringify(r));
for(const rec of b.records){ if(rec.arm==="treatment"){ rec.raw_text=JSON.stringify({choice:refuted[rec.task_id],ruled_out:[]}); } }
fs.writeFileSync("../dnr-mut/replies-treatment-refuted.TEST-ONLY.json", JSON.stringify(b,null,2)+"\n");
const c=JSON.parse(JSON.stringify(r));
for(let i=0;i<11 && i<c.records.length;i++) c.records[i].raw_text="";
fs.writeFileSync("../dnr-mut/replies-first11-empty.TEST-ONLY.json", JSON.stringify(c,null,2)+"\n");
console.log("mutations written");
'
for f in removed-one treatment-refuted first11-empty; do
  node scripts/dnr-001-score.mjs --act "$D/act.TEST-ONLY.json" --manifest "$F/manifest.json" --prompts "$F/prompts.json" --replies "../dnr-mut/replies-$f.TEST-ONLY.json" --threshold-t "$TT" --invalid-limit "$IL" --out "../dnr-mut/out-$f.json" --test-only >"/tmp/m-$f.out" 2>&1
  echo "mut $f exit=$?"
  head -1 "/tmp/m-$f.out"
  grep -m1 '"verdict"' "/tmp/m-$f.out" || true
  grep -m1 '"verdict_reason"' "/tmp/m-$f.out" || true
done
echo "== JOB DONE =="
