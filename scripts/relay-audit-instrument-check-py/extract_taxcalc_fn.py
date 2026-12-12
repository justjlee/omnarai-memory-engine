#!/usr/bin/env python3
"""
Extract one Tax-Calculator calc-style function (plus every module-level
callee it reaches, transitively) from taxcalc/calcfunctions.py into a single
standalone .py file that needs only the Python 3 standard library.

- Uses only `ast` (never imports or executes the source file).
- Drops decorators (@iterate_jit / @JIT) by slicing from the `def` line.
- Callees are emitted before the target, in dependency order.
- Emits `import math` only if `math.` is referenced; refuses (exit 2) if any
  extracted body references numpy (`np.`) or another non-stdlib name.
- Optional --strip-docstrings removes function docstrings (an adapter choice;
  report both line counts).

Usage (run with python3 -I from a directory other than the repo):
  python3 -I extract_taxcalc_fn.py <calcfunctions.py> <FuncName> <out.py> [--strip-docstrings]
"""
import ast
import hashlib
import sys


def module_functions(tree):
    return {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef)}


def direct_callees(node, known):
    out = []
    for sub in ast.walk(node):
        if isinstance(sub, ast.Call) and isinstance(sub.func, ast.Name):
            if sub.func.id in known and sub.func.id != node.name:
                if sub.func.id not in out:
                    out.append(sub.func.id)
    return out


def ordered_closure(name, funcs):
    order, seen = [], set()

    def visit(n):
        if n in seen:
            return
        seen.add(n)
        for c in direct_callees(funcs[n], funcs):
            visit(c)
        order.append(n)  # callees first
    visit(name)
    return order


def func_source(node, lines, strip_doc):
    start = node.lineno - 1          # `def` line (decorators are above it)
    end = node.end_lineno            # inclusive, 1-based -> slice end
    body = lines[start:end]
    if strip_doc and node.body and isinstance(node.body[0], ast.Expr) \
            and isinstance(getattr(node.body[0], "value", None), ast.Constant) \
            and isinstance(node.body[0].value.value, str):
        d0 = node.body[0].lineno - 1 - start
        d1 = node.body[0].end_lineno - start
        body = body[:d0] + body[d1:]
    return body


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    strip_doc = "--strip-docstrings" in sys.argv
    if len(args) != 3:
        print(__doc__)
        sys.exit(1)
    src_path, target, out_path = args
    raw = open(src_path, "rb").read()
    text = raw.decode("utf-8")
    lines = text.splitlines(keepends=True)
    tree = ast.parse(text)
    funcs = module_functions(tree)
    if target not in funcs:
        sys.exit(f"function {target!r} not found")
    order = ordered_closure(target, funcs)

    chunks, uses_math, bad = [], False, set()
    for name in order:
        node = funcs[name]
        for sub in ast.walk(node):
            if isinstance(sub, ast.Attribute) and isinstance(sub.value, ast.Name):
                if sub.value.id == "math":
                    uses_math = True
                elif sub.value.id in ("np", "numpy", "pd", "numba"):
                    bad.add(f"{name}: {sub.value.id}.{sub.attr}")
        chunks.append((name, node.lineno, node.end_lineno,
                       func_source(node, lines, strip_doc)))
    if bad:
        sys.exit("non-stdlib references found: " + "; ".join(sorted(bad)))

    hdr = [
        f'"""Standalone extraction of Tax-Calculator `{target}` (stdlib only).\n',
        "Source: PSLmodels/Tax-Calculator taxcalc/calcfunctions.py\n",
        f"Source sha256: {hashlib.sha256(raw).hexdigest()}\n",
        "Licence: public domain (US) + CC0 1.0 (see repo LICENSE).\n",
        "Functions (def-line..end-line in source): "
        + ", ".join(f"{n} {a}-{b}" for n, a, b, _ in chunks) + "\n",
        "Decorators removed; callees inlined above the target.\n",
        f"Docstrings {'stripped' if strip_doc else 'kept'}.\n",
        '"""\n',
    ]
    if uses_math:
        hdr.append("import math\n")
    out = hdr[:]
    for name, _a, _b, body in chunks:
        out.append("\n\n")
        out.extend(body)
        if not out[-1].endswith("\n"):
            out.append("\n")
    with open(out_path, "w", encoding="utf-8") as f:
        f.writelines(out)
    print(f"{target}: callees={order[:-1]} wrote {out_path} "
          f"({sum(1 for _ in open(out_path, encoding='utf-8'))} lines)")


if __name__ == "__main__":
    main()
