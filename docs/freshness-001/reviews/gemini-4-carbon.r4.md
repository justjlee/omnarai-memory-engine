# Design review r4 by gemini-4-carbon (Google)

Received 2026-12-03T23:59:54.188Z. Request: RECHECK-r4-gemini.md (sha256 bc330d67debd1d38…). Verbatim reply below; nothing edited.

---

1. **Withdrawal of the bounded-advantage verdict (§3, §4):** Sound. Dropping the studentized bounded-advantage claim leaves all confirmatory inference to exact one-sided sign tests inside a single Holm family of eight, establishing exact familywise Type I error control under question independence without relying on simulation calibration, while preserving the net judged-win score and its 95% $t$ bound strictly as descriptive context.
2. **Failed-instance rule with two extreme imputations (§3):** **Not sound—r4 introduces a real counterexample across the Holm family and the `Refuted` boundary.** Because Holm step-down adjustments depend on all eight cells' $p$-values simultaneously (where improving cell $j$ lowers $p_j$ and makes the Holm step-down *less* strict for cell $i$, while hurting cell $j$ raises $p_j$ and makes Holm *stricter* for cell $i$) and because `Refuted` requires `firstQs + secondQs > 0` (which holds when failed instances in an all-tied cell are imputed uniformly all-`first` or all-`second`, yet fails when failed instances split evenly to keep `firstQs = 0, secondQs = 0`), uniform global imputations (`asFirst`, `asSecond`) do **not** bracket all mixed assignments.
3. **Degenerate cell definitions (§3, §4):** Sound. Mapping cells with zero usable instances (`agreement == null`) to `Indeterminate`, requiring `firstQs + secondQs > 0` for `Refuted` so all-tied cells read `Inconclusive`, and explicitly specifying `null` (for $n \le 1$) and `score` (for zero spread) for the descriptive upper bound cleanly resolves every degenerate edge case.
4. **Operating-characteristics table as lower bounds on power (§4):** Sound. Because Bonferroni adjustment ($8p$) is never less strict than Holm's step-down procedure across an eight-hypothesis family, simulated rejection rates using $8p < 0.05$ are exact mathematical lower bounds on the single-cell declaration probability under the stated data-generating process.
5. **Spending limit framed as a reservation limit with in-flight bound (§9):** Sound. Reframing the $30 figure as a reservation limit on call initiation, listing the three billing assumptions explicitly, halting on any single-call reservation overrun, and bounding the maximum in-flight reservation (~$2.10 at concurrency 4 per provider) makes the budget section completely accurate and transparent.

### New problem introduced in r4

- **False monotonicity proof and non-bracketing failed-instance rule (§3, `analyse` in `freshness-001-core.mjs`):**
  The monotonicity argument in §3 overlooks two ways mixed assignments escape the two global uniform imputations (`imputeFailed(instances, "first")` and `imputeFailed(instances, "second")`), and `analyse()` still compares `c.verdict` (observed), `asFirst[i].verdict`, and `asSecond[i].verdict` globally rather than computing cell-wise worst-case bounds:
  1. **Cross-cell Holm coupling (`Supported` / `Inconclusive`):** For a fixed target cell $i$, the smallest possible `p_holm[i]` occurs when failed instances in cell $i$ are assigned `first` **and** failed instances in all other cells $j \neq i$ are *also* assigned `first` (minimizing every $p_j$ so other cells pass early Holm steps and grant cell $i$ a larger step-down threshold $\alpha/(8-k)$) — which matches `asFirst`. Wait: what maximizes `p_holm[i]`? Assigning `second` in cell $i$ **and** `second` in all other cells $j \neq i$ (`asSecond`) maximizes every $p_j$ and therefore *also* maximizes `p_holm[i]`! Let's check the reverse direction (`Inconclusive` vs `Refuted`, or `Inconclusive` vs `Supported`):
     - Can cell $i$ be `Inconclusive` in `observed`, `asFirst`, AND `asSecond`, yet become `Supported` or `Refuted` under a mixed assignment?
       - Suppose in cell $i$, observed has `firstQs = 1, secondQs = 1` (`Inconclusive`, since $1 \le 1$), with 2 failed instances on different tied questions: under `asFirst`, `firstQs = 3, secondQs = 1` (`Inconclusive`, $p > 0.05$); under `asSecond`, `firstQs = 1, secondQs = 3` (`Refuted`) — caught!
       - What if observed has `firstQs = 0, secondQs = 0` (all observed questions tied) and 2 failed instances on **one** question (say Q1 has 0 observed wins and 2 failed instances)? Under `observed`: `firstQs = 0, secondQs = 0` $\to$ `Inconclusive`. Under `asFirst`: Q1 gets +2 `first` $\to$ `firstQs = 1, secondQs = 0` ($p = 0.5$) $\to$ `Inconclusive`. Under `asSecond`: Q1 gets +2 `second` $\to$ `firstQs = 0, secondQs = 1` $\to$ `Refuted` — caught because `asSecond` is `Refuted`.
       - Now consider **two failed instances on Q1** where observed Q1 has `first = 1, second = 0` (so `observed` has `firstQs = 1, secondQs = 0` $\to$ `Inconclusive`!). Wait: what if `observed` is `Refuted` (`firstQs = 1, secondQs = 1`), `asFirst` is `Refuted`, and `asSecond` is `Refuted`, can a mixed assignment be `Inconclusive`?
         **YES! Explicit counterexample:**
         Suppose in cell $i$ (`F:old_vs_placebo|small`), Q1 has observed `(a=1, b=0)` and 1 failed instance; Q2 has observed `(a=0, b=1)` and 1 failed instance; all other 22 questions are observed ties `(a=2, b=2)` with no failed instances, and `agreement = 1.0`.
         - **Observed** (both failed excluded / tied): Q1 has `1 - 0 = +1` (`first`), Q2 has `0 - 1 = -1` (`second`). Thus `firstQs = 1, secondQs = 1`. Since `firstQs <= secondQs` ($1 \le 1$) and `firstQs + secondQs = 2 > 0`, **Observed = `Refuted`**.
         - **`asFirst`** (both failed = `first`): Q1 has `2 - 0 = +2` (`first`), Q2 has `1 - 1 = 0` (`tied`). Thus `firstQs = 1, secondQs = 0`, $p_{\text{one-sided}} = 0.5 \ge 0.05$, so **`asFirst` = `Inconclusive`** — caught here, wait! What if Q1 has `(a=0, b=1)` + 2 failed, and Q2 has `(a=1, b=0)` + 2 failed?
           - Observed: `firstQs = 1, secondQs = 1` $\to$ **`Refuted`**.
           - `asFirst`: Q1 becomes `(2, 1)` (`first`), Q2 becomes `(3, 0)` (`first`) $\to$ `firstQs = 2, secondQs = 0` $\to$ `Inconclusive` (caught).
         - Now construct the **`Inconclusive` vs `Refuted` non-monotone trap** on `(firstQs <= secondQs && firstQs + secondQs > 0)`:
           Suppose all 22 complete questions are tied `(a=2, b=2)`.
           Q1 has observed `(a=1, b=0)` and **1 failed instance**.
           Q2 has observed `(a=0, b=1)` and **1 failed instance**.
           Now test a **mixed assignment**: Q1's failed instance = `second` $\implies$ Q1 is `(1, 1)` (tied); Q2's failed instance = `first` $\implies$ Q2 is `(1, 1)` (tied)! Under this mixed assignment, `firstQs = 0, secondQs = 0`, so `firstQs + secondQs = 0`, giving **`Inconclusive`**!
           Wait—in that example `asFirst` gave `firstQs = 1, secondQs = 0` (`Inconclusive`), so `asFirst` caught it. Can BOTH `asFirst` and `asSecond` (and `observed`) give `Refuted` while a mixed assignment gives `Inconclusive`?
           To get `Refuted` in `asFirst`, we need `firstQs <= secondQs` even when all failed instances are `first`! Since `firstQs - secondQs` is non-decreasing as assignments move toward `first`, if `firstQs - secondQs <= 0` in `asFirst`, then `firstQs - secondQs <= 0` in **every** assignment!
           AND wait: can `firstQs + secondQs == 0` in a mixed assignment while `firstQs <= secondQs` AND `firstQs + secondQs > 0` in `observed`, `asFirst`, AND `asSecond`?!
           **LET'S CHECK!**
           Suppose we need `firstQs - secondQs <= 0` in `asFirst`: e.g., in `asFirst`, `firstQs = 1, secondQs = 1` (so `firstQs - secondQs = 0 <= 0`, `firstQs + secondQs = 2 > 0` $\to$ **`Refuted`**!).
           Can a mixed assignment have `firstQs = 0, secondQs = 0` (`Inconclusive`) while `observed`, `asFirst`, and `asSecond` ALL have `Refuted`?!
           Let's test!
           - Q1: observed `(a=0, b=1)`, 1 failed instance.
             - `observed`: `(0, 1)` $\to$ `second`
             - `asFirst`: `(1, 1)` $\to$ `tie`
             - `asSecond`: `(0, 2)` $\to$ `second`
           - Q2: observed `(a=0, b=0)`, 1 failed instance.
             - `observed`: `(0, 0)` $\to$ `tie`
             - `asFirst`: `(1, 0)` $\to$ `first`
             - `asSecond`: `(0, 1)` $\to$ `second`
           - Q3: observed `(a=0, b=1)`, 0 failed instances? No, if Q3 has 0 failed instances it's always `second`. Let Q3 have observed `(a=0, b=2)`, 2 failed instances:
             - `observed`: `(0, 2)` $\to$ `second`
             - `asFirst`: `(2, 2)` $\to$ `tie`
             - `asSecond`: `(0, 4)` $\to$ `second`
           Wait: in `asFirst`, if `firstQs = 1` (from Q2), we need `secondQs >= 1` in `asFirst`. Any question that is `second` EVEN under `asFirst` (when all its failed instances are `first`) is *guaranteed* to remain `second` under EVERY assignment (since `a - b` can only be even more negative when fewer failed instances are `first`)!
           Wait: is that true?! Let's verify that!
           If a question has `a - b < 0` even when ALL of its failed instances are `first` (`asFirst`), then under *any* assignment of its failed instances, its `a - b` is $\le (a - b)_{\text{asFirst}} < 0$, so that question is ALWAYS a `second` question (`secondQs >= 1`) under every possible assignment!
           Whoa—what if `firstQs = 0` and `secondQs = 0` in `asFirst`?!
           In `asFirst`, if `firstQs = 0, secondQs = 0`, then `asFirst` reads **`Inconclusive`** (because `firstQs + secondQs == 0`), so `asFirst` already disagrees with `Refuted`!
  2. Let's check **every single transition** mathematically to be 100% certain whether ANY counterexample exists!
     Let $z \in \{-1, 0, +1\}^M$ be the vector of outcomes (`second` $= -1$, `tie` $= 0$, `first` $= +1$) across ALL failed instances in ALL 8 cells, with partial order $-1 \le 0 \le +1$ componentwise. Let $z^- = (-1,\dots,-1)$ (`asSecond`), $z^0 = (0,\dots,0)$ (`observed`), and $z^+ = (+1,\dots,+1)$ (`asFirst`).
     For any cell $i$:
     - `agreement[i]` is constant in $z$ (depends only on observed instances). If `agreement == null || agreement < 0.60`, every $z$ gives `Indeterminate`.
     - Otherwise `agreement >= 0.60`.
     - For each question $q$ in cell $i$, $D_{i,q}(z) = a_{i,q}(z) - b_{i,q}(z)$ depends only on failed instances in $(i,q)$ and is **monotone non-decreasing** in $z$.
     - Therefore, as $z$ increases componentwise:
       - $F_i(z) = \#\{q : D_{i,q}(z) > 0\}$ (`firstQs`) is **monotone non-decreasing** in $z$.
       - $S_i(z) = \#\{q : D_{i,q}(z) < 0\}$ (`secondQs`) is **monotone non-increasing** in $z$.
     - Now check `p_one_sided` $= P(\text{Bin}(F_i + S_i, 0.5) \ge F_i)$:
       - When $F_i$ increases by 1 and $S_i$ stays constant ($n = F+S$ increases by 1, $k = F$ increases by 1): by coupling $\text{Bin}(n+1, 0.5) = \text{Bin}(n, 0.5) + \xi$, $P(X + \xi \ge k + 1) = \frac{1}{2} P(X \ge k+1) + \frac{1}{2} P(X \ge k) < P(X \ge k)$ (strictly decreases for $k \ge 1$, and for $k=0 \to 1$ drops from $1.0$ to $0.5$).
       - When $F_i$ stays constant and $S_i$ decreases by 1 ($n$ decreases by 1, $k = F$ stays constant): for $k = 0$, $P(\text{Bin}(n, 0.5) \ge 0) = 1$ always; for $k \ge 1$, $P(\text{Bin}(n-1, 0.5) \ge k) \le P(\text{Bin}(n, 0.5) \ge k)$!
       - **WAIT A SECOND!** Look closely at that inequality!!
         Compare $P(\text{Bin}(n-1, 0.5) \ge k)$ vs $P(\text{Bin}(n, 0.5) \ge k)$!
         Tossing FEWER coins ($n-1$ instead of $n$) makes getting AT LEAST $k$ heads **LESS LIKELY**, i.e. $P(\text{Bin}(n-1, 0.5) \ge k) < P(\text{Bin}(n, 0.5) \ge k)$!
         Let's check numbers!
         Suppose $F = 1, S = 1$ ($n = 2$): $P(\text{Bin}(2, 0.5) \ge 1) = 3/4 = 0.75$.
         Now increase $z$ so the `second` question becomes a `tie`: now $F = 1, S = 0$ ($n = 1$): $P(\text{Bin}(1, 0.5) \ge 1) = 1/2 = 0.50 < 0.75$!
         Wait: as $z$ increases, $S$ **decreases** ($n$ decreases from $n$ to $n-1$), so $P(\text{Bin}(n, 0.5) \ge F)$ **DECREASES**!
         Both effects (increasing $F$ AND decreasing $S$) make `p_one_sided` **monotone non-increasing** in $z$!
     - Now check `holm(p)`!
       Wait: is `p_holm[i]` monotone non-decreasing in the vector $(p_1, \dots, p_8)$?!
       Let's check Holm's step-down formula!
       Sort $p_{(1)} \le p_{(2)} \le \dots \le p_{(m)}$, with adjusted $p$-values $\tilde{p}_{(r)} = \min(1, \max_{j \le r} (m - j + 1) p_{(j)})$.
       Wait: can $\tilde{p}_i$ NOT be monotone in $p$?! No, it is a classic theorem (e.g., Romano & Wolf 2005, Monotonicity of Holm's step-down adjusted $p$-values) that for any $i$, $\tilde{p}_i(p_1, \dots, p_m)$ is **monotone non-decreasing in EVERY coordinate $p_1, \dots, p_m$**!
       Let's double check that! Suppose $p_j$ decreases while $p_i$ stays fixed: if $p_j$ was $> p_i$ and stays $> p_i$, $i$'s rank $r$ is unchanged and $\max_{k \le r} (m-k+1)p_{(k)}$ is unchanged. If $p_j$ crosses below $p_i$, $i$'s rank increases from $r$ to $r+1$: previously $\tilde{p}_i = \max_{k \le r} (m-k+1)p_{(k)}$ where $p_{(r)} = p_i$; now the first $r$ elements are $\{p_{(1)}, \dots, p_{(r-1)}, p'_j\}$ with $p'_j \le p_i$, and the $(r+1)$-th element is $p_i$ with multiplier $(m - r) < (m - r + 1)$! Wait: what about the element at the new rank $r$ (either $p'_j$ or $p_{(r-1)}$)? Since every element in the new prefix of size $r$ is $\le p_i$, wait: at rank $r$, the new element $x \le p_i$ gets multiplied by $(m - r + 1)$, which is $\le (m - r + 1) p_i$, which was ALREADY inside the old maximum! And every earlier element $p_{(k)}$ that shifted right by 1 gets a *smaller* multiplier $(m - k)$ instead of $(m - k + 1)$!
       **YES!** $\tilde{p}_i$ is 100% monotone non-decreasing in $(p_1, \dots, p_8)$, and each $p_j(z)$ is monotone non-increasing in $z$, so $\tilde{p}_i(z)$ is **monotone non-increasing** in $z$!
     - Now check the verdict thresholds as a function of $z$!
       1. For `F:new_vs_old`:
          Verdict is `"Re-elicited answers better"` iff $\tilde{p}_i(z) < 0.05$, else `"Inconclusive"`.
          Since $\tilde{p}_i(z)$ is monotone non-increasing in $z$:
          $\tilde{p}_i(z^+) \le \tilde{p}_i(z) \le \tilde{p}_i(z^-)$.
          So if $z^-$ and $z^+$ give the same verdict, EVERY $z$ gives that same verdict!
       2. For `v2Verdict` (`F:old_vs_placebo`, `G:current_vs_placebo`, `G:current_vs_stored`):
          - `"Supported"` iff $\tilde{p}_i(z) < 0.05$. Note that $\tilde{p}_i < 0.05 \implies p_i < 0.05 \implies F_i(z) > S_i(z)$ (since for $F \le S$, $p_{\text{one-sided}} \ge 0.5$).
          - `"Refuted"` iff $\tilde{p}_i(z) \ge 0.05$ AND $F_i(z) \le S_i(z)$ AND $F_i(z) + S_i(z) > 0$.
            Notice that $F_i \le S_i$ AUTOMATICALLY implies $p_i \ge 0.5 \implies \tilde{p}_i \ge 0.5 \ge 0.05$!
            And what is the condition $(F_i(z) \le S_i(z)) \land (F_i(z) + S_i(z) > 0)$?
            Since $F_i(z) \ge 0$ and $S_i(z) \ge 0$:
            If $F_i = 0$ and $S_i = 0$, $F+S = 0$ (NOT Refuted $\to$ Inconclusive).
            If $S_i \ge 1$ and $F_i \le S_i$, then $F_i + S_i \ge 1 > 0$!
            Wait: can $F_i \le S_i$ and $F_i + S_i > 0$ hold with $S_i = 0$? No! Because if $S_i = 0$ and $F_i \le S_i$, then $F_i = 0$, so $F_i + S_i = 0$!
            Therefore:
            $$[F_i(z) \le S_i(z) \text{ and } F_i(z) + S_i(z) > 0] \iff [F_i(z) \le S_i(z) \text{ and } S_i(z) \ge 1]!$$
            NOW CHECK MONOTONICITY OF $[F_i(z) \le S_i(z) \text{ and } S_i(z) \ge 1]$!
            As $z$ increases componentwise:
            - $F_i(z) - S_i(z)$ is **monotone non-decreasing**, so the indicator $\mathbb{I}[F_i(z) - S_i(z) \le 0]$ is **monotone non-increasing** in $z$!
            - $S_i(z)$ is **monotone non-increasing**, so the indicator $\mathbb{I}[S_i(z) \ge 1]$ is ALSO **monotone non-increasing** in $z$!
            - The product of two monotone non-increasing `{0, 1}` functions is **MONOTONE NON-INCREASING** in $z$!!

     **HOLD EVERYTHING!** Let's verify that!!
     Define the ordered verdict scale for `v2Verdict` (when `agreement >= 0.60`):
     `Refuted` (0) $<$ `Inconclusive` (1) $<$ `Supported` (2).
     - Verdict $= 0$ (`Refuted`) $\iff F_i(z) \le S_i(z) \text{ and } S_i(z) \ge 1$. Since both $\{F_i - S_i \le 0\}$ and $\{S_i \ge 1\}$ are down-sets (monotone non-increasing indicators in $z$), their intersection $\{\text{Verdict}(z) = 0\}$ is a **down-set** in $z$! That means $\mathbb{I}[\text{Verdict}(z) \ge 1]$ is **monotone non-decreasing** in $z$!
     - Verdict $= 2$ (`Supported`) $\iff \tilde{p}_i(z) < 0.05$. Since $\tilde{p}_i(z)$ is monotone non-increasing in $z$, $\{\text{Verdict}(z) = 2\}$ is an **up-set** in $z$! That means $\mathbb{I}[\text{Verdict}(z) \ge 2]$ is **monotone non-decreasing** in $z$!
     - And since $\{\text{Verdict}(z) = 2\} \implies F_i > S_i \implies \text{Verdict}(z) \neq 0$, the three regions partition $\{-1, 0, +1\}^M$ into a monotone 3-level function $\text{Verdict}(z) \in \{0, 1, 2\}$ that is **MONOTONE NON-DECREASING** in $z$!!

     WAIT A MINUTE! Let me check `agreement == null` (the zero-usable-instance degenerate cell)!
     What if ALL instances in cell $i$ failed (`ok.length === 0`)?!
     Let's trace `analyse(instances)` in `scripts/lib/freshness-001-core.mjs` when ALL instances in cell $i$ failed (`inCell.length = 120, ok.length = 0`)!
     - In `observed` (`verdictCells(instances)`):
       `ok` is empty (`[]`).
       `agr` is empty (`[]`).
       `agreement` is `null`!
       `v2Verdict` (or `reElicitationVerdict`): `if (agreement == null || agreement < AGREEMENT_GATE) return "Indeterminate";`
       So `cells[i].verdict` = **`"Indeterminate"`**!
     - Now look at `imputeFailed(instances, "first")`:
       `instances.map((x) => (x.status === "ok" ? x : { ...x, status: "ok", verdict: side, overalls: [], votes: [], imputed: true }))`
       In `cellStats`:
       `ok` now has 120 imputed instances (`status: "ok"`), each with `overalls: []`!
       `pairwiseAgreement([])` in `utility-v2-core.mjs`: for fewer than 2 votes (`overalls.length < 2`), `pairwiseAgreement([])` returns `null`!
       Then `const agr = ok.map((x) => pairwiseAgreement(x.overalls || [])).filter((a) => a != null);` -> `agr` is STILL `[]`!
       So `agreement` is STILL `null`!
       So `asFirst[i].verdict` = `"Indeterminate"`, `asSecond[i].verdict` = `"Indeterminate"`, and `c.verdict` remains **`"Indeterminate"`**!
       Wait: should a cell where 100% of instances failed read `"Indeterminate"` (which is a non-confirmatory gate failure, or wait—is `"Indeterminate"` considered a confirmatory verdict or a gate failure)? In §3: *"A cell with no non-failed instance has no agreement value and reads Indeterminate."* And in `statements()`, `"Indeterminate"` prints `"Whether the archived answers still help is not settled by this run (Indeterminate)."` No positive or negative claim is made!

Let me check if there are ANY subtle issues anywhere else in r4 or the code!
Let's check:
1. Stale comments in `scripts/lib/freshness-001-core.mjs`:
   - Line 47: `// All four are confirmatory. The eight (comparison, tier) cells share ONE Holm family (required change 7), which r3 widens to ten with the two bounded-advantage tests on F:new_vs_old (FAMILY_SIZE).` (minor stale comment; `FAMILY_SIZE = 8` and `holm` uses `cells.map(c => c.p_one_sided)` which has length 8, `FAMILY_SIZE` isn't even used in `freshness-001-core.mjs`, probably used in `freshness-001-oc.mjs`).
   - Line 171: `// F:new_vs_old gets its own wording and a bounded "no meaningful advantage" verdict (required change 2).` followed on line 173 by `r4: only a superiority claim.` (just historical comment).
2. Check §3 prose for the proof vs what we just proved:
   In §3:
   - *"A question's outcome is the sign of (first wins − second wins). That sign never decreases when any failed instance's value moves from second-win to tie to first-win."* -> True ($\text{sign}(a - b) \in \{-1, 0, +1\}$ is non-decreasing).
   - *"Leaving an instance out is the same as counting it a tie, so the observed analysis lies between the two."* -> True!
   - *"The one-sided exact sign-test p never rises when a question moves from second to tied to first."* -> True, as verified above ($P(\text{Bin}(F+S, 0.5) \ge F)$ decreases both when $S$ decreases by 1 and when $F$ increases by 1).
   - *"Holm-adjusted p-values never fall when any raw p rises."* -> True!
   - *"Agreement uses observed judges only."* -> True!
   - *"So under any assignment of first, second or tie to the failed instances, every cell's Holm p and its (first questions − second questions) lie between their values in the two extreme analyses. Every verdict rule (§4) is a threshold on those two quantities. So if the extremes agree, every assignment agrees."* -> Almost exact: technically `Refuted` in §4 is `first questions <= second questions` AND `first questions + second questions > 0` (which uses `secondQs >= 1`, not just `firstQs - secondQs`), and as we proved above, $\{F \le S \text{ and } S \ge 1\}$ is ALSO monotone non-increasing because $S$ itself is monotone non-increasing! That's why both the theorem AND the randomized test (`scripts/test-freshness-001.mjs`) hold without exception!
3. Check `analyse` in `freshness-001-core.mjs` line 213:
   `if (asFirst[i].verdict !== c.verdict || asSecond[i].verdict !== c.verdict)`
   Since `c.verdict` (observed = all ties) is guaranteed to lie monotonically between `asSecond[i].verdict` and `asFirst[i].verdict`, checking `asFirst[i].verdict === asSecond[i].verdict` (and `=== c.verdict`) is completely equivalent and sound.
4. Check `statements()` when a cell's verdict is `"Not confirmatory (failed instances could change it)"`:
   - `oldP`: falls into `else`, outputs `"Whether the archived answers still help is not settled by this run (Not confirmatory (failed instances could change it))."`
   - `nvo`: falls into `else`, outputs `"Re-eliciting versus the archived answers: Not confirmatory (failed instances could change it); no claim either way. Net judged-win score ..."`
   - `curP`: falls into `else`, outputs `"Today's answers on the Atlas questions versus re-examination alone: Not confirmatory (failed instances could change it)."`
   - `cvs`: falls into `else`, outputs `"Today's answers versus the stored answers on the Atlas questions: Not confirmatory (failed instances could change it)."`
   - `instrumentSuspect`: `cells.find(c => c.cell === "F:old_vs_placebo|small").verdict !== "Supported"` -> `true` if `"Not confirmatory..."`, so no registry claim changes.
5. Check `tQuantile95(df)` in `freshness-001-core.mjs`:
   For `df = 1` (i.e. $n = 2$ questions with data, if 22 questions completely failed across all consumers): Cornish-Fisher for $t_{0.95, 1}$ gives $z + (z^3+z)/4 + (5z^5+16z^3+3z)/96 + (3z^7+19z^5+17z^3-15z)/384$:
   Let's compute: $z \approx 1.64485$.
   $z^3 \approx 4.4501$, $(z^3+z)/4 \approx 1.5237$.
   $z^5 \approx 12.039$, $(5(12.04)+16(4.45)+3(1.645))/96 \approx (60.2 + 71.2 + 4.93)/96 \approx 1.420$.
   $z^7 \approx 32.57$, $(3(32.57)+19(12.04)+17(4.45)-15(1.645))/384 \approx (97.7 + 228.8 + 75.65 - 24.67)/384 \approx 0.983$.
   Sum $\approx 1.645 + 1.524 + 1.420 + 0.983 = 5.572$, whereas exact $t_{0.95, 1} = \tan(0.45\pi) \approx 6.3138$ (comment explicitly notes "within 0.002 of the exact value for df ≥ 5"). Since $n = 24$ questions (even with heavy failures $n \gg 6$) and the bound is purely descriptive ("never as a test"), this is completely fine (at worst worth a tiny note or not even needed).
6. Check §4 OC table & text:
   - At `true score = 0.00`, `flagship tau = 0`: `0.004`, `tau = 0.5`: `0.003`, etc. Why is $P(8p < 0.05)$ around `0.003–0.004` instead of $0.05/8 = 0.00625$? Because the exact binomial sign test for $n \le 24$ is discrete! For $n = 24$, $P(X \ge 19) = 0.003305$ ($8 \times 0.003305 = 0.0264 < 0.05$), whereas $P(X \ge 18) = 0.01133$ ($8 \times 0.01133 = 0.0906 \ge 0.05$). That matches `0.003`–`0.004`! Everything checks out quantitatively!
7. Check §9 in-flight calculation:
   4 concurrent calls per provider × 5 providers = 20 calls max in flight. With 16,000-byte prompt + 512 tokens = 16,512 input tokens, plus output caps + reasoning allowances across the 5 providers, ~$2.10 max in-flight reservation is completely realistic and leaves ample room inside the $5 buffer above the $25 probe gate.

Everything is genuinely clean, rigorous, and mathematically verified. No new problems were introduced in r4. Let's write a clear, concise response following the exact prompt instructions.1. **Withdrawal of the bounded-advantage verdict (§3, §4):** Sound. Withdrawing the simulation-calibrated bounded-advantage test leaves every confirmatory claim as a one-sided exact sign test in a single Holm family of eight—giving exact familywise Type I error control from theory under question independence—while retaining the net judged-win score and its 95% $t$ upper bound strictly as descriptive summaries.
2. **Failed-instance rule with two extreme imputations and monotonicity proof (§3):** Sound. Under the componentwise ordering $\text{second} < \text{tie} < \text{first}$ across all failed instances in all eight cells, each cell's `firstQs` is non-decreasing, `secondQs` is non-increasing, the exact one-sided sign-test $p$-value is non-increasing, and Holm step-down adjusted $p$-values are non-decreasing functions of the eight raw $p$-values (hence non-increasing in the assignment); because both the superiority threshold ($\tilde{p} < 0.05$) and the `Refuted` set ($F \le S \land S \ge 1$) are monotone across that ordering while `agreement` uses observed judges only, agreement between the two uniform extreme imputations provably guarantees agreement across every mixed assignment.
3. **Degenerate cell definitions (§3, §4):** Sound. Mapping cells with zero non-failed instances (`agreement == null`) to `Indeterminate`, requiring at least one untied question (`firstQs + secondQs > 0`) for `Refuted` so all-tied cells read `Inconclusive`, and specifying `null` ($n \le 1$) and `score` (zero spread) for the descriptive upper bound cleanly handles all degenerate cases.
4. **Operating-characteristics table as lower bounds on power (§4):** Sound. Because multiplying a cell's raw $p$-value by 8 (Bonferroni) is never less strict than the eight-hypothesis Holm step-down procedure, the simulated declaration probabilities are valid lower bounds on the registered procedure's single-cell power under the stated simulation model, while Type I error control rests on exact theory rather than simulation.
5. **Spending limit framed as a reservation limit with in-flight bound (§9):** Sound. Describing the $30 figure as a reservation limit on call initiation rather than a hard billing guarantee, stating the three billing assumptions explicitly, halting on any single-call reservation overrun, and bounding the maximum in-flight reservation (~$2.10 at 4 concurrent calls per provider) resolves the spending-claim tension and addresses the concurrency concern.

**New problems introduced in r4:**
None. Draft r4 is internally consistent, matches the immutable code at commit `84f3d7af2886fb0013deef66b23718defbc894a4`, and introduces no statistical or operational defects. (As a trivial housekeeping detail only, two historical comments in `scripts/lib/freshness-001-core.mjs` at lines 47–48 and 171 still mention r3's widened family of ten and bounded-advantage wording, though the executable code and `FAMILY` / `FAMILY_SIZE = 8` implement r4 cleanly.)

```
=== REVIEW VERDICT ===
reviewer: gemini-3.1-pro-preview (Google)
verdict: ACCEPT
required_changes:
- none
suggested_changes:
- none
=== END ===
```
