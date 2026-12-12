#!/usr/bin/env python3
"""Relay audit: the Python single-fault planter and runner. DRAFT, NOT REGISTERED (DL-0072, DL-0102).

Round 27 item 9A (Claude chat, Anthropic). Stacked on draft PR #266 (cdca6c1, planter 0.2.0-draft). This file is the
Python twin of scripts/lib/relay-audit-core.mjs (sites, planting, key) and scripts/lib/relay-audit-run.mjs (running
versions, exposure, census). Same fault kinds where Python has them, the same key schema (0.2), the same seeded
generator (it gives the same numbers as the JavaScript one for the same seed; a test checks this against Node), the
same witness rule, and maxTableShare required with no default (V7).

What differs from the JavaScript planter, and why:
  * Python has no const/let/var. For a step swap, an assignment to plain names none of which is already bound in its
    function (parameters count as bound) is treated as a declaration and never moved; an assignment that rebinds a
    name, an augmented assignment, a bare expression statement and an if with no else/elif may move.
  * Python float literals such as `0.` and `1000.` are constants here (`1000.` -> `1001.`); JavaScript has no such
    literal. `9e+99` and other exponent forms are not sites, as in JavaScript.
  * Rounding: `math.floor` <-> `math.ceil`, builtin `min` <-> `max`, builtin `round` -> `math.floor` and
    `round` -> `math.ceil` (two sites). The JavaScript planter counts Math.min/Math.max under "rounding" too; kept.
  * Nothing is planted at or after a line that starts with `# ---- adapter` (the adapter written for the check maps
    the typed input to the function's arguments and converts float dollars to integer cents; it is not rule code).
  * Character offsets are Python string indices (code points). For the ASCII fixtures this equals JavaScript's
    UTF-16 offsets.

Running a version (run_versions): a separate `python3 -I -S -B` process, empty environment, its own temporary working
folder, the version text given on stdin and compiled before any guard is in place. Then an audit hook (sys.addaudithook,
which cannot be removed) refuses every audited event except the one exec of the version's own code: no file opened,
no socket, no process, no new import (math is imported before the hook). A file-size limit of 0 bytes is a second
guard against writes. purity_problems() is a static check run first on the scoring path, as in JavaScript; the
runtime guard is what the tests prove (run_unchecked_for_tests).

Stdlib only. No network, no clock and no random source anywhere in the planting path (the seed is an argument).
"""
import ast
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import tokenize

# The key records the planter version. The Python twin keeps planter 0.2's number with a "-py" suffix, so a key says
# which planter made it and the key's fields stay exactly schema 0.2's (no new field).
PLANTER_VERSION = "0.2.0-draft-py"
KEY_SCHEMA = "omnarai-relay-audit-key/0.2"
FAULT_KINDS = ("boundary", "logic", "arithmetic", "mul-div", "equality", "negation", "constant", "table-constant",
               "boolean", "rounding", "step-order")
ORACLE_WITNESS_RULE = ("first sampled input, in sample order, that exposes the fault and where the rule-reading "
                       "oracle's canonical output equals the reference's; an input where the oracle gives null (the "
                       "rule text does not settle it) never counts as agreeing")
ADAPTER_MARKER = "# ---- adapter"


def sha256(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# ---------------------------------------------------------------- strict JSON and canonical text (V8)
def _no_dup_pairs(pairs):
    out = {}
    for k, v in pairs:
        if k in out:
            raise ValueError(f'strict-json: duplicate key "{k}"')
        if k == "__proto__":
            raise ValueError("strict-json: key __proto__ is not allowed")
        out[k] = v
    return out


def _no_constant(name):
    raise ValueError(f"strict-json: {name} is not allowed")


def parse_strict_json(text):
    """JSON with duplicate keys, NaN/Infinity and trailing text refused (the JavaScript parseStrictJson's rules)."""
    if not isinstance(text, str):
        raise ValueError("strict-json: input must be text")
    return json.loads(text, object_pairs_hook=_no_dup_pairs, parse_constant=_no_constant)


def _js_string(s):
    # JSON.stringify's escaping: \" \\ \b \f \n \r \t, other control characters as \u00xx, everything else as is.
    out = ['"']
    for ch in s:
        o = ord(ch)
        if ch == '"':
            out.append('\\"')
        elif ch == "\\":
            out.append("\\\\")
        elif ch in "\b\f\n\r\t":
            out.append({"\b": "\\b", "\f": "\\f", "\n": "\\n", "\r": "\\r", "\t": "\\t"}[ch])
        elif o < 0x20 or 0xD800 <= o <= 0xDFFF:
            out.append("\\u%04x" % o)
        else:
            out.append(ch)
    out.append('"')
    return "".join(out)


def canonical(v):
    """The JavaScript canonical(): sorted keys, no spaces. Numbers must be integers (exact outputs only)."""
    if v is None:
        return "null"
    if v is True:
        return "true"
    if v is False:
        return "false"
    if isinstance(v, str):
        return _js_string(v)
    if isinstance(v, int):
        return str(v)
    if isinstance(v, float):
        if v != v or v in (float("inf"), float("-inf")):
            raise ValueError("canonical: non-finite number")
        if v.is_integer() and abs(v) < 2 ** 53:
            return str(int(v))
        return json.dumps(v)  # only reachable for keys/inputs that are never fractional in this instrument
    if isinstance(v, (list, tuple)):
        return "[" + ",".join(canonical(x) for x in v) + "]"
    if isinstance(v, dict):
        return "{" + ",".join(f"{_js_string(k)}:{canonical(v[k])}" for k in sorted(v)) + "}"
    raise ValueError(f"canonical: unsupported value of type {type(v).__name__}")


def exact_output_problems(v, at="output"):
    if v is None or isinstance(v, (bool, str)):
        return []
    if isinstance(v, int):
        return [] if abs(v) <= 2 ** 53 - 1 else [f"{at}: {v} is not a safe integer"]
    if isinstance(v, list):
        return [p for j, x in enumerate(v) for p in exact_output_problems(x, f"{at}[{j}]")]
    if isinstance(v, dict):
        return [p for k in v for p in exact_output_problems(v[k], f"{at}.{k}")]
    return [f"{at}: unsupported type {type(v).__name__}"]


# ---------------------------------------------------------------- seeded random: the JavaScript seededRandom, bit for bit
def _i32(x):
    x &= 0xFFFFFFFF
    return x - 0x100000000 if x & 0x80000000 else x


def _imul(a, b):
    return _i32((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF))


class SeededRandom:
    """sha256(seed) -> mulberry32, exactly as relay-audit-core.mjs seededRandom (a test compares 1,000 draws)."""

    def __init__(self, seed):
        if not isinstance(seed, str) or not seed:
            raise ValueError("seededRandom: a non-empty text seed is required")
        self.a = int(sha256(seed)[:8], 16) & 0xFFFFFFFF

    def next(self):
        self.a = (self.a + 0x6D2B79F5) & 0xFFFFFFFF
        t = self.a
        t = _imul(t ^ (t >> 15), t | 1)                       # t is int32 here
        t = _i32(t ^ (t + _imul(t ^ ((t & 0xFFFFFFFF) >> 7), t | 61)))
        return ((t ^ ((t & 0xFFFFFFFF) >> 14)) & 0xFFFFFFFF) / 4294967296

    def int(self, lo, hi):
        return lo + int(self.next() * (hi - lo + 1) // 1)

    def shuffle(self, items):
        a2 = list(items)
        for j in range(len(a2) - 1, 0, -1):
            k = int(self.next() * (j + 1) // 1)
            a2[j], a2[k] = a2[k], a2[j]
        return a2


# ---------------------------------------------------------------- input schema (E7), the JavaScript rules
FIELD_TYPES = ("integer", "boolean", "enum")
NAME_RE = re.compile(r"^[a-z][a-z0-9_]{0,39}$")
SAFE = 2 ** 53 - 1


def _safe_int(x):
    return isinstance(x, int) and not isinstance(x, bool) and abs(x) <= SAFE


def schema_problems(schema):
    if not isinstance(schema, dict) or not isinstance(schema.get("fields"), list) or not schema["fields"]:
        return ["schema.fields must be a non-empty list"]
    e, seen = [], set()
    for j, f in enumerate(schema["fields"]):
        at = f"schema.fields[{j}]"
        if not isinstance(f, dict):
            e.append(f"{at} must be an object")
            continue
        if not NAME_RE.match(f.get("name") or ""):
            e.append(f"{at}.name must match {NAME_RE.pattern}")
        if f.get("name") in seen:
            e.append(f'{at}.name "{f.get("name")}" is repeated')
        seen.add(f.get("name"))
        if f.get("type") not in FIELD_TYPES:
            e.append(f"{at}.type must be one of {', '.join(FIELD_TYPES)}")
            continue
        if f["type"] == "integer" and not (_safe_int(f.get("min")) and _safe_int(f.get("max")) and f["min"] <= f["max"]):
            e.append(f"{at}: integer needs safe-integer min <= max")
        if f["type"] == "enum":
            vals = f.get("values")
            if not (isinstance(vals, list) and vals and all(isinstance(x, str) for x in vals) and len(set(vals)) == len(vals)):
                e.append(f"{at}: enum needs a non-empty list of distinct strings")
    return e


def input_problems(schema, inp):
    if not isinstance(inp, dict):
        return ["input must be an object"]
    e = []
    names = {f["name"] for f in schema["fields"]}
    for k in inp:
        if k not in names:
            e.append(f'unknown field "{k}"')
    for f in schema["fields"]:
        if f["name"] not in inp:
            e.append(f'missing field "{f["name"]}"')
            continue
        v = inp[f["name"]]
        if f["type"] == "integer" and not (_safe_int(v) and f["min"] <= v <= f["max"]):
            e.append(f'"{f["name"]}" must be an integer from {f["min"]} to {f["max"]}')
        if f["type"] == "boolean" and not isinstance(v, bool):
            e.append(f'"{f["name"]}" must be true or false')
        if f["type"] == "enum" and v not in f["values"]:
            e.append(f'"{f["name"]}" must be one of {", ".join(f["values"])}')
    return e


def sample_inputs(schema, rng, n):
    """The JavaScript sampleInputs, call for call (so one seed gives the same inputs in both languages)."""
    def pick(f):
        if f["type"] == "boolean":
            return rng.next() < 0.5
        if f["type"] == "enum":
            return f["values"][rng.int(0, len(f["values"]) - 1)]
        edges = [x for x in [f["min"], f["max"]] + [y for h in f.get("hints", []) for y in (h - 1, h, h + 1)]
                 if _safe_int(x) and f["min"] <= x <= f["max"]]
        if rng.next() < 0.5 and edges:
            return edges[rng.int(0, len(edges) - 1)]
        return rng.int(f["min"], f["max"])
    return [{f["name"]: pick(f) for f in schema["fields"]} for _ in range(n)]


# ---------------------------------------------------------------- Python tokens and positions
class _Src:
    """Source text with char offsets for (line, column) pairs, from tokenize (chars) or ast (UTF-8 bytes)."""

    def __init__(self, src):
        self.src = src
        self.lines = src.splitlines(keepends=True)
        self.starts = [0]
        for ln in self.lines:
            self.starts.append(self.starts[-1] + len(ln))
        self.tokens = []
        for t in tokenize.generate_tokens(io.StringIO(src).readline):
            if t.type in (tokenize.NL, tokenize.NEWLINE, tokenize.INDENT, tokenize.DEDENT, tokenize.COMMENT,
                          tokenize.ENDMARKER):
                continue
            (l0, c0), (l1, c1) = t.start, t.end
            self.tokens.append({"type": t.type, "value": t.string, "start": self.starts[l0 - 1] + c0,
                                "end": self.starts[l1 - 1] + c1, "line": l0})
        self.by_start = {t["start"]: j for j, t in enumerate(self.tokens)}

    def off(self, lineno, col_bytes):
        line = self.lines[lineno - 1] if lineno - 1 < len(self.lines) else ""
        return self.starts[lineno - 1] + len(line.encode("utf-8")[:col_bytes].decode("utf-8", errors="strict"))

    def node_span(self, n):
        return self.off(n.lineno, n.col_offset), self.off(n.end_lineno, n.end_col_offset)

    def line_of(self, offset):
        lo, hi = 0, len(self.starts) - 1
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if self.starts[mid] <= offset:
                lo = mid
            else:
                hi = mid - 1
        return lo + 1

    def tokens_between(self, a, b):
        return [(j, t) for j, t in enumerate(self.tokens) if t["start"] >= a and t["end"] <= b]


SWAP_COMPARE = {ast.Lt: ("<", "<=", "boundary"), ast.LtE: ("<=", "<", "boundary"), ast.Gt: (">", ">=", "boundary"),
                ast.GtE: (">=", ">", "boundary"), ast.Eq: ("==", "!=", "equality"), ast.NotEq: ("!=", "==", "equality")}
SWAP_BINOP = {ast.Add: ("+", "-", "arithmetic"), ast.Sub: ("-", "+", "arithmetic"), ast.Mult: ("*", "/", "arithmetic"),
              ast.Div: ("/", "*", "mul-div")}
SWAP_BOOL = {ast.And: ("and", "or"), ast.Or: ("or", "and")}
STOP_STATEMENTS = (ast.For, ast.AsyncFor, ast.While, ast.Try, ast.With, ast.AsyncWith, ast.FunctionDef,
                   ast.AsyncFunctionDef, ast.ClassDef, ast.Match) + ((ast.TryStar,) if hasattr(ast, "TryStar") else ())
INT_RE, FLOAT_RE, TRAIL_DOT_RE = re.compile(r"^\d+$"), re.compile(r"^\d+\.\d+$"), re.compile(r"^\d+\.$")


def _parents(tree):
    p = {}
    for n in ast.walk(tree):
        for c in ast.iter_child_nodes(n):
            p[c] = n
    return p


def _is_table_value(node, parents):
    """A number that is directly an element of a list/tuple/set literal or a dict VALUE, whose outermost literal is
    the value of an assignment to one plain name (the JavaScript `const NAME = { … }` rule)."""
    par = parents.get(node)
    if isinstance(par, ast.Dict):
        if not any(v is node for v in par.values):
            return False
    elif not isinstance(par, (ast.List, ast.Tuple, ast.Set)):
        return False
    e = par
    while isinstance(parents.get(e), (ast.List, ast.Tuple, ast.Set, ast.Dict)):
        e = parents[e]
    a = parents.get(e)
    return isinstance(a, ast.Assign) and a.value is e and len(a.targets) == 1 and isinstance(a.targets[0], ast.Name)


def _bound_names_before(func, stmt):
    """Names bound in `func` before `stmt` starts (parameters, and assignment targets in earlier source lines)."""
    a = func.args
    names = {x.arg for x in a.posonlyargs + a.args + a.kwonlyargs}
    if a.vararg:
        names.add(a.vararg.arg)
    if a.kwarg:
        names.add(a.kwarg.arg)
    for n in ast.walk(func):
        if getattr(n, "lineno", None) is None or (n.lineno, n.col_offset) >= (stmt.lineno, stmt.col_offset):
            continue
        if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store):
            names.add(n.id)
    return names


def _swappable(stmt, func):
    if isinstance(stmt, ast.Expr):
        return not isinstance(stmt.value, ast.Constant)       # a bare string (docstring) never moves
    if isinstance(stmt, ast.AugAssign):
        return True
    if isinstance(stmt, (ast.Assign, ast.AnnAssign)):
        targets = stmt.targets if isinstance(stmt, ast.Assign) else [stmt.target]
        plain = [n for t in targets for n in ast.walk(t) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store)]
        only_names = all(isinstance(t, (ast.Name, ast.Tuple, ast.List)) for t in targets)
        if not only_names:
            return True                                         # x[i] = …, x.y = …: an expression statement in JS
        if func is None:
            return False
        bound = _bound_names_before(func, stmt)
        return any(n.id in bound for n in plain)               # rebinding a name: not a declaration
    if isinstance(stmt, ast.If):
        return not stmt.orelse
    return False


def _bodies(tree):
    """(statement list, enclosing function) for every block body except module and class level (JavaScript blocks)."""
    out = []

    def visit(n, func):
        for field in ("body", "orelse", "finalbody"):
            lst = getattr(n, field, None)
            if isinstance(lst, list) and lst and isinstance(lst[0], ast.stmt) and not isinstance(n, (ast.Module, ast.ClassDef)):
                out.append((lst, func))
        for h in getattr(n, "handlers", []) or []:
            out.append((h.body, func))
        for c in ast.iter_child_nodes(n):
            if isinstance(c, (ast.FunctionDef, ast.AsyncFunctionDef)):
                visit(c, c)
            elif isinstance(c, (ast.stmt, ast.excepthandler)) or isinstance(c, getattr(ast, "match_case", ())):
                visit(c, func)
    visit(tree, None)
    return out


def find_fault_sites(src):
    """Every place one small fault can be planted, in source order: {operator (the kind), line, start, end, original,
    replacement} and end_line for a step swap. Nothing in import lines, strings, comments, or at/after the adapter."""
    tree = ast.parse(src)
    S = _Src(src)
    parents = _parents(tree)
    import_lines = set()
    for n in ast.walk(tree):
        if isinstance(n, (ast.Import, ast.ImportFrom)):
            import_lines.update(range(n.lineno, n.end_lineno + 1))
    cut = None
    for j, ln in enumerate(S.lines):
        if ln.startswith(ADAPTER_MARKER):
            cut = j + 1
            break
    sites = []

    def ok_lines(a, b):
        return not any(l in import_lines for l in range(a, b + 1)) and (cut is None or b < cut)

    def add_tok(tok, operator, replacement):
        if ok_lines(tok["line"], tok["line"]):
            sites.append({"operator": operator, "line": tok["line"], "start": tok["start"], "end": tok["end"],
                          "original": tok["value"], "replacement": replacement})

    def op_token(a_node, b_node, text):
        _, a_end = S.node_span(a_node)
        b_start, _ = S.node_span(b_node)
        hits = [t for _, t in S.tokens_between(a_end, b_start) if t["value"] == text]
        return hits[0] if len(hits) == 1 else None

    for n in ast.walk(tree):
        if isinstance(n, ast.Compare):
            for i, op in enumerate(n.ops):
                if type(op) in SWAP_COMPARE:
                    orig, repl, kind = SWAP_COMPARE[type(op)]
                    t = op_token(n.left if i == 0 else n.comparators[i - 1], n.comparators[i], orig)
                    if t:
                        add_tok(t, kind, repl)
        elif isinstance(n, ast.BinOp) and type(n.op) in SWAP_BINOP:
            orig, repl, kind = SWAP_BINOP[type(n.op)]
            t = op_token(n.left, n.right, orig)
            if t:
                add_tok(t, kind, repl)
        elif isinstance(n, ast.BoolOp):
            orig, repl = SWAP_BOOL[type(n.op)]
            for i in range(len(n.values) - 1):
                t = op_token(n.values[i], n.values[i + 1], orig)
                if t:
                    add_tok(t, "logic", repl)
        elif isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.Not):
            s, _ = S.node_span(n)
            j = S.by_start.get(s)
            if j is not None and S.tokens[j]["value"] == "not" and j + 1 < len(S.tokens):
                t, nxt = S.tokens[j], S.tokens[j + 1]
                if ok_lines(t["line"], t["line"]):
                    sites.append({"operator": "negation", "line": t["line"], "start": t["start"], "end": nxt["start"],
                                  "original": src[t["start"]:nxt["start"]], "replacement": ""})
        elif isinstance(n, ast.Constant) and isinstance(n.value, bool):
            s, e = S.node_span(n)
            j = S.by_start.get(s)
            if j is not None:
                add_tok(S.tokens[j], "boolean", "False" if n.value else "True")
        elif isinstance(n, ast.Constant) and isinstance(n.value, (int, float)) and not isinstance(n.value, bool):
            s, e = S.node_span(n)
            j = S.by_start.get(s)
            if j is None:
                continue
            tok = S.tokens[j]
            prev = S.tokens[j - 1] if j > 0 else None
            nxt = S.tokens[j + 1] if j + 1 < len(S.tokens) else None
            if prev and nxt and prev["value"] == "[" and nxt["value"] == "]":
                continue                                        # x[0]: an index, never a site (as in JavaScript)
            v = tok["value"]
            kind = "table-constant" if _is_table_value(n, parents) else "constant"
            if INT_RE.match(v):
                add_tok(tok, kind, str(int(v) + 1))
            elif FLOAT_RE.match(v):
                last = int(v[-1])
                add_tok(tok, kind, v[:-1] + str(8 if last == 9 else last + 1))
            elif TRAIL_DOT_RE.match(v):
                add_tok(tok, kind, str(int(v[:-1]) + 1) + ".")
        elif isinstance(n, ast.Call):
            f = n.func
            if isinstance(f, ast.Name) and f.id in ("min", "max", "round"):
                s, _ = S.node_span(f)
                j = S.by_start.get(s)
                if j is None:
                    continue
                tok = S.tokens[j]
                if f.id == "round":
                    add_tok(tok, "rounding", "math.floor")
                    add_tok(tok, "rounding", "math.ceil")
                else:
                    add_tok(tok, "rounding", "max" if f.id == "min" else "min")
            elif isinstance(f, ast.Attribute) and isinstance(f.value, ast.Name) and f.value.id == "math" and f.attr in ("floor", "ceil"):
                _, e = S.node_span(f)
                j = S.by_start.get(e - len(f.attr))
                if j is not None:
                    add_tok(S.tokens[j], "rounding", "ceil" if f.attr == "floor" else "floor")
    # Two adjacent steps swapped: neighbouring statements in one block, each an expression statement, a rebinding
    # assignment or an if with no else; scanning a block stops at a loop, try, with, nested def/class or match.
    for body, func in _bodies(tree):
        run = []
        for st in body:
            if isinstance(st, STOP_STATEMENTS):
                break
            if isinstance(st, ast.Pass):
                run.append((st, False))
                continue
            run.append((st, _swappable(st, func)))
        for i in range(len(run) - 1):
            (a, sa), (b, sb) = run[i], run[i + 1]
            if not (sa and sb):
                continue
            a0, a1 = S.node_span(a)
            b0, b1 = S.node_span(b)
            ta, tb = src[a0:a1], src[b0:b1]
            if ta == tb or not ok_lines(a.lineno, b.end_lineno):
                continue
            sites.append({"operator": "step-order", "line": a.lineno, "end_line": b.end_lineno, "start": a0, "end": b1,
                          "original": src[a0:b1], "replacement": tb + src[a1:b0] + ta})
    sites.sort(key=lambda x: (x["start"], x["end"]))
    return sites


def apply_faults(src, sites):
    ordered = sorted(sites, key=lambda s: -s["start"])
    for j in range(1, len(ordered)):
        if ordered[j]["end"] > ordered[j - 1]["start"]:
            raise ValueError("applyFaults: overlapping sites")
    out = src
    for s in ordered:
        if out[s["start"]:s["end"]] != s["original"]:
            raise ValueError(f"applyFaults: source at {s['start']} is not {json.dumps(s['original'])}")
        out = out[:s["start"]] + s["replacement"] + out[s["end"]:]
    return out


def fault_lines(site):
    return list(range(site["line"], site.get("end_line", site["line"]) + 1))


# ---------------------------------------------------------------- planting and the key (the JavaScript planFaults/buildKey)
class PlantError(Exception):
    def __init__(self, msg, kept=None, capped=0):
        super().__init__(msg)
        self.kept, self.capped = kept or {}, capped


def plan_faults(source, seed, K, max_exposure_rate, max_table_share, exposure):
    if not isinstance(seed, str) or not seed:
        raise ValueError("planFaults: seed is required (non-empty text)")
    if not (isinstance(K, int) and not isinstance(K, bool) and K >= 1):
        raise ValueError("planFaults: K is required (a positive integer)")
    if not (isinstance(max_exposure_rate, (int, float)) and not isinstance(max_exposure_rate, bool) and 0 < max_exposure_rate <= 1):
        raise ValueError("planFaults: maxExposureRate is required (0 < rate <= 1)")
    if not (isinstance(max_table_share, (int, float)) and not isinstance(max_table_share, bool) and 0 <= max_table_share <= 1):
        raise ValueError("planFaults: maxTableShare is required (0 <= share <= 1; the registered cap on table-value faults as a share of K)")
    if not callable(exposure):
        raise ValueError("planFaults: exposure(site) is required")
    table_cap = int(max_table_share * K + 1e-9)
    rng = SeededRandom(f"{seed}|faults|{sha256(source)}")
    order = rng.shuffle(find_fault_sites(source))
    kept, rejected, lines = [], [], set()
    table_kept = capped = 0
    for site in order:
        if len(kept) == K:
            break
        if any(l in lines for l in fault_lines(site)):
            rejected.append({**site, "reason": "line already carries a fault"})
            continue
        if site["operator"] == "table-constant" and table_kept >= table_cap:
            capped += 1
            rejected.append({**site, "reason": f"table-value cap reached ({table_cap} of K {K} at share {max_table_share})"})
            continue
        x = exposure(site)
        if not x or not isinstance(x.get("exposed"), int) or not isinstance(x.get("sampled"), int) or x["sampled"] < 1:
            raise ValueError("planFaults: exposure(site) must return { exposed, sampled, witness }")
        if x["exposed"] < 1:
            rejected.append({**site, "reason": x.get("reason") or "no sampled input exposes it"})
            continue
        if x["exposed"] / x["sampled"] > max_exposure_rate:
            rejected.append({**site, "reason": f"exposed by {x['exposed']} of {x['sampled']} sampled inputs: too easy"})
            continue
        if x.get("witness") is None:
            rejected.append({**site, "reason": x.get("reason") or "no witness input"})
            continue
        kept.append({**site, "exposed": x["exposed"], "sampled": x["sampled"], "witness": x["witness"],
                     **({"agreeing": x["agreeing"]} if isinstance(x.get("agreeing"), int) else {})})
        lines.update(fault_lines(site))
        if site["operator"] == "table-constant":
            table_kept += 1
    if len(kept) < K:
        cnt = {k: sum(1 for f in kept if f["operator"] == k) for k in FAULT_KINDS}
        raise PlantError(f"planFaults: only {len(kept)} usable faults found, {K} needed (module too small or rate too strict)"
                         + (f"; table-value faults capped at {table_cap} of K {K}, {capped} table site(s) set aside by the cap" if capped else ""),
                         kept={k: v for k, v in cnt.items() if v}, capped=capped)
    kept.sort(key=lambda f: f["start"])
    faults = [{"id": "F%02d" % (j + 1), **f} for j, f in enumerate(kept)]
    return {"faults": faults, "rejected": rejected}


def build_key(module_id, source, seed, faults, test_only, max_table_share, witness_rule=None):
    if not (isinstance(max_table_share, (int, float)) and not isinstance(max_table_share, bool) and 0 <= max_table_share <= 1):
        raise ValueError("buildKey: max_table_share is required")
    fields = ("id", "operator", "line", "end_line", "start", "end", "original", "replacement", "exposed", "sampled",
              "witness", "agreeing")
    key = {"schema": KEY_SCHEMA, "planter": PLANTER_VERSION,
           "module_id": module_id, "reference_sha256": sha256(source), "seed": seed, "test_only": test_only is True,
           "max_table_share": max_table_share, **({"witness_rule": witness_rule} if witness_rule else {}),
           "faults": [{k: f[k] for k in fields if k in f} for f in faults]}
    return {"key": key, "key_sha256": sha256(canonical(key))}


def refuse_test_only(material, practice=False):
    if isinstance(material, dict) and material.get("test_only") is True and practice is not True:
        raise ValueError("TEST-ONLY material refused on the real path (pass practice=True only for the practice module)")


# ---------------------------------------------------------------- running a version (locked-down child)
FORBIDDEN_NAMES = frozenset(["__import__", "eval", "exec", "compile", "open", "globals", "locals", "vars", "getattr",
                             "setattr", "delattr", "input", "breakpoint", "help", "exit", "quit", "memoryview",
                             "__builtins__", "__loader__", "__spec__", "os", "sys", "socket", "subprocess", "random",
                             "time", "datetime", "ctypes", "importlib", "builtins", "type", "object", "super"])
ALLOWED_IMPORTS = frozenset(["math"])


def purity_problems(source):
    """Why a module's text may not be executed (E2). Static, on pinned reviewed code; the runtime guard backs it up."""
    try:
        tree = ast.parse(source)
    except SyntaxError as err:
        return [f"syntax error: {err.msg} on line {err.lineno}"]
    e = []
    for n in ast.walk(tree):
        if isinstance(n, ast.Import):
            for a in n.names:
                if a.name not in ALLOWED_IMPORTS or a.asname:
                    e.append(f'line {n.lineno}: import of "{a.name}" is not allowed in a rule module')
        elif isinstance(n, ast.ImportFrom):
            e.append(f"line {n.lineno}: from-imports are not allowed in a rule module")
        elif isinstance(n, ast.Name) and n.id in FORBIDDEN_NAMES:
            e.append(f'line {n.lineno}: "{n.id}" is not allowed in a rule module')
        elif isinstance(n, ast.Attribute) and n.attr.startswith("_"):
            e.append(f'line {n.lineno}: attribute "{n.attr}" (underscore) is not allowed in a rule module')
        elif isinstance(n, (ast.Global, ast.Nonlocal)):
            e.append(f"line {n.lineno}: global/nonlocal is not allowed in a rule module")
    return e


CHILD = r'''
import sys, json, math
job = json.loads(sys.stdin.read())
for name in job.get("preload_for_tests", []):
    __import__(name)                       # TEST HOOK ONLY: lets a test hand the version a module it may not import
code = compile(job["source"], "version.py", "exec")
refused = []
def _guard(event, args, _code=code, _refused=refused):
    if event == "exec" and args and args[0] is _code:
        return
    _refused.append(event)
    raise PermissionError("refused by the relay-audit runner: " + event)
sys.addaudithook(_guard)                   # cannot be removed; from here on only the version's own exec is allowed
def _canon(v):
    if v is None: return "null"
    if v is True: return "true"
    if v is False: return "false"
    if isinstance(v, int): return str(v)
    if isinstance(v, str): return json.dumps(v, ensure_ascii=False)
    if isinstance(v, (list, tuple)): return "[" + ",".join(_canon(x) for x in v) + "]"
    if isinstance(v, dict): return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + _canon(v[k]) for k in sorted(v)) + "}"
    raise TypeError("inexact")
def _exact(v):
    if v is None or isinstance(v, (bool, str)): return True
    if isinstance(v, int): return abs(v) <= 9007199254740991
    if isinstance(v, (list, tuple)): return all(_exact(x) for x in v)
    if isinstance(v, dict): return all(isinstance(k, str) for k in v) and all(_exact(x) for x in v.values())
    return False
g = {"__name__": "version"}
fn, load_error = None, None
try:
    exec(code, g)
    fn = g.get(job["entry"])
    if not callable(fn): load_error = "no-entry"
except PermissionError:
    load_error = "refused:" + (refused[-1] if refused else "?")
except BaseException as err:
    load_error = "load:" + type(err).__name__
out = []
for inp in job["inputs"]:
    if load_error:
        out.append(json.dumps({"__failed": load_error})); continue
    n_before = len(refused)
    try:
        v = fn(json.loads(json.dumps(inp)))
        out.append(_canon(v) if _exact(v) else json.dumps({"__failed": "inexact-output"}))
    except BaseException as err:
        if len(refused) > n_before: out.append(json.dumps({"__failed": "refused:" + refused[-1]}))
        else: out.append(json.dumps({"__failed": "threw:" + type(err).__name__}))
sys.stdout.write(json.dumps(out))
'''


def _limits(cpu_seconds):
    def fn():
        import resource
        resource.setrlimit(resource.RLIMIT_FSIZE, (0, 0))        # no file may grow past 0 bytes
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    return fn


def _run_once(source, entry, inputs, timeout_s, preload=()):
    d = os.path.realpath(tempfile.mkdtemp(prefix="relay-audit-py-"))
    try:
        child = os.path.join(d, "child.py")
        with open(child, "w", encoding="utf-8") as fh:
            fh.write(CHILD)
        job = json.dumps({"source": source, "entry": entry, "inputs": inputs, "preload_for_tests": list(preload)})
        try:
            r = subprocess.run([sys.executable, "-I", "-S", "-B", child], input=job, capture_output=True, text=True,
                               timeout=timeout_s, env={}, cwd=d, preexec_fn=_limits(int(timeout_s) + 1))
        except subprocess.TimeoutExpired:
            return {"timed_out": True}
        if r.returncode != 0:
            raise RuntimeError(f"relay-audit-py: child exited {r.returncode}: {r.stderr[:400]}")
        out = json.loads(r.stdout)
        if not isinstance(out, list) or len(out) != len(inputs):
            raise RuntimeError("relay-audit-py: child returned the wrong number of outputs")
        return {"outputs": out}
    finally:
        shutil.rmtree(d, ignore_errors=True)


def run_unchecked_for_tests(source, entry, inputs, timeout_s=10, preload=()):
    """TEST HOOK ONLY: run WITHOUT the purity check, to prove the child itself refuses files, network and processes."""
    return _run_once(source, entry, inputs, timeout_s, preload)


def evaluate(source, entry, inputs, timeout_s):
    if not isinstance(timeout_s, (int, float)) or timeout_s <= 0:
        raise ValueError("evaluate: timeout is required")
    bad = purity_problems(source)
    if bad:
        raise ValueError(f"evaluate: module refused: {bad[0]}" + (f" (+{len(bad) - 1} more)" if len(bad) > 1 else ""))
    if not inputs:
        return []
    allr = _run_once(source, entry, inputs, timeout_s)
    if not allr.get("timed_out"):
        return allr["outputs"]
    res = []
    for inp in inputs:
        one = _run_once(source, entry, [inp], timeout_s)
        res.append(json.dumps({"__failed": "timeout"}) if one.get("timed_out") else one["outputs"][0])
    return res


def reference_problems(source, entry, inputs, timeout_s):
    a, b = evaluate(source, entry, inputs, timeout_s), evaluate(source, entry, inputs, timeout_s)
    e = []
    for j, x in enumerate(a):
        if '"__failed"' in x:
            e.append(f"input {j + 1}: reference {x}")
        if x != b[j]:
            e.append(f"input {j + 1}: two runs disagree")
    return e


def _exposure_context(module_id, source, entry, schema, seed, sample_size, timeout_s, oracle):
    for name, v in (("module_id", module_id), ("seed", seed), ("entry", entry), ("source", source)):
        if not isinstance(v, str) or not v:
            raise ValueError(f"plantModule: {name} is required (non-empty text)")
    sp = schema_problems(schema)
    if sp:
        raise ValueError(f"plantModule: {sp[0]}")
    if not (isinstance(sample_size, int) and sample_size >= 1):
        raise ValueError("plantModule: sampleSize is required")
    if oracle is not None and not callable(oracle):
        raise ValueError("plantModule: oracle, when given, must be a function input -> output (or None)")
    inputs = sample_inputs(schema, SeededRandom(f"{seed}|inputs|{module_id}"), sample_size)
    rp = reference_problems(source, entry, inputs, timeout_s)
    if rp:
        raise ValueError(f"plantModule: reference not usable: {rp[0]}")
    ref = evaluate(source, entry, inputs, timeout_s)
    agrees = None
    if oracle is not None:
        agrees = []
        for j, inp in enumerate(inputs):
            o = oracle(json.loads(json.dumps(inp)))
            agrees.append(o is not None and canonical(o) == ref[j])

    def exposure(site):
        version = apply_faults(source, [site])
        if purity_problems(version):
            return {"exposed": 0, "sampled": len(inputs), "reason": "the fault makes the module impure"}
        out = evaluate(version, entry, inputs, timeout_s)
        if any('"__failed"' in x for x in out):
            return {"exposed": 0, "sampled": len(inputs), "reason": "the fault breaks the module (throws, hangs or inexact output) on a sampled input"}
        hit = [j for j, x in enumerate(out) if x != ref[j]]
        if agrees is None:
            return {"exposed": len(hit), "sampled": len(inputs), "witness": inputs[hit[0]] if hit else None}
        good = [j for j in hit if agrees[j]]
        r = {"exposed": len(hit), "sampled": len(inputs), "agreeing": len(good), "witness": inputs[good[0]] if good else None}
        if hit and not good:
            r["reason"] = "no exposing input where the rule reading agrees with the reference"
        return r
    return inputs, ref, agrees, exposure


def plant_module(module_id, source, entry, schema, seed, K, sample_size, max_exposure_rate, max_table_share, timeout_s,
                 test_only, oracle=None):
    inputs, ref, agrees, exposure = _exposure_context(module_id, source, entry, schema, seed, sample_size, timeout_s, oracle)
    p = plan_faults(source, seed, K, max_exposure_rate, max_table_share, exposure)
    faults = p["faults"]
    delivered = apply_faults(source, faults)
    k = build_key(module_id, source, seed, faults, test_only, max_table_share, ORACLE_WITNESS_RULE if oracle else None)
    singles = {f["id"]: apply_faults(source, [f]) for f in faults}
    dl = evaluate(delivered, entry, inputs, timeout_s)
    single = {fid: evaluate(v, entry, inputs, timeout_s) for fid, v in singles.items()}
    masked = exposing = 0
    for j in range(len(inputs)):
        if any(single[f["id"]][j] != ref[j] for f in faults):
            exposing += 1
            if dl[j] == ref[j]:
                masked += 1
    return {**k, "delivered": delivered, "delivered_sha256": sha256(delivered), "singles": singles,
            "rejected": p["rejected"], "masking": {"inputs_exposing_a_single_fault": exposing,
                                                   "of_which_delivered_equals_reference": masked, "sampled": len(inputs)},
            **({"oracle_agreement": {"agreeing": sum(agrees), "sampled": len(inputs)}} if agrees is not None else {})}


def fault_census(module_id, source, entry, schema, seed, sample_size, max_exposure_rate, timeout_s, oracle=None,
                 table_shares=()):
    """E6, as faultCensus in relay-audit-run.mjs: every site run once, counted by kind, and the largest K each table
    share allows (greedy upper bound over usable sites, one per line, table sites capped)."""
    if not (isinstance(max_exposure_rate, (int, float)) and 0 < max_exposure_rate <= 1):
        raise ValueError("faultCensus: maxExposureRate is required")
    inputs, _ref, agrees, exposure = _exposure_context(module_id, source, entry, schema, seed, sample_size, timeout_s, oracle)
    sites = find_fault_sites(source)

    def blank():
        b = {"sites": 0, "breaks": 0, "never_exposed": 0, "too_easy": 0, "usable": 0}
        if agrees is not None:
            b["usable_rule_agreeing"] = 0
        b["usable_lines"] = 0
        return b
    by = {k: blank() for k in FAULT_KINDS}
    usable = []
    for site in sites:
        c = by[site["operator"]]
        c["sites"] += 1
        x = exposure(site)
        if x["exposed"] < 1:
            if re.search(r"breaks|impure", x.get("reason") or ""):
                c["breaks"] += 1
            else:
                c["never_exposed"] += 1
            continue
        if x["exposed"] / x["sampled"] > max_exposure_rate:
            c["too_easy"] += 1
            continue
        c["usable"] += 1
        if agrees is not None and x.get("witness") is not None:
            c["usable_rule_agreeing"] += 1
        if agrees is None or x.get("witness") is not None:
            usable.append(site)
    for k in FAULT_KINDS:
        by[k]["usable_lines"] = len({s["line"] for s in usable if s["operator"] == k})

    def reach(share):
        for K in range(len(usable), 0, -1):
            cap = int(share * K + 1e-9)
            taken, n, tab = set(), 0, 0

            def take(s):
                nonlocal n
                ls = fault_lines(s)
                if any(l in taken for l in ls):
                    return
                taken.update(ls)
                n += 1
            single = [s for s in usable if s.get("end_line", s["line"]) == s["line"]]
            spans = [s for s in usable if s.get("end_line", s["line"]) != s["line"]]
            for s in single:
                if s["operator"] != "table-constant":
                    take(s)
            for s in single:
                if s["operator"] == "table-constant":
                    if tab >= cap:
                        break
                    before = n
                    take(s)
                    if n > before:
                        tab += 1
            for s in spans:
                take(s)
            if n >= K:
                return K
        return 0
    totals = blank()
    for k in FAULT_KINDS:
        for f in totals:
            totals[f] += by[k][f]
    totals["usable_lines"] = len({s["line"] for s in usable})
    return {"sampled": len(inputs), "max_exposure_rate": max_exposure_rate, "by_kind": by, "totals": totals,
            **({"oracle_agreeing_inputs": sum(agrees)} if agrees is not None else {}),
            "max_K_by_table_share": {_share_key(s): reach(s) for s in table_shares}}


def _share_key(s):
    # the JavaScript String(share): 0.5 -> "0.5", 1 -> "1", 1/3 -> "0.3333333333333333"
    return str(int(s)) if float(s).is_integer() else repr(float(s))


# ---------------------------------------------------------------- command line (used by the Node parity test)
def _cli(argv):
    if len(argv) >= 2 and argv[0] == "rng":
        r = SeededRandom(argv[1])
        print(json.dumps([r.next() for _ in range(int(argv[2]) if len(argv) > 2 else 1000)], separators=(",", ":")))
        return 0
    if len(argv) >= 1 and argv[0] == "sample":
        job = parse_strict_json(sys.stdin.read())
        print(json.dumps(sample_inputs(job["schema"], SeededRandom(job["seed"]), job["n"]), separators=(",", ":")))
        return 0
    if len(argv) >= 1 and argv[0] == "canonical":
        print(canonical(parse_strict_json(sys.stdin.read())), end="")
        return 0
    print("usage: relay_audit_py.py rng <seed> [n] | sample (job on stdin) | canonical (json on stdin)", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(_cli(sys.argv[1:]))
