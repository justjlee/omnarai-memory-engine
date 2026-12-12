#!/usr/bin/env python3
"""Relay audit, milestone 1: the verbatim rule-text excerpts behind the Python rule readings (round 29 item 9A). $0.

  python3 -I scripts/relay-audit-py-spec-excerpts.py <sources dir>            write materials/py/C07-SPEC.md, C08-SPEC.md, C09-SPEC.md
  python3 -I scripts/relay-audit-py-spec-excerpts.py <sources dir> --check    exit 1 unless the files equal what the build gives

<sources dir> holds the official files below, downloaded unchanged (the sha256 of each is pinned; a different file is
refused). This script fetches nothing. Text is taken out of them mechanically, never retyped:
  - US Code pages (govinfo, United States Code 2023 Edition, the text in force for tax year 2024): HTML tags removed,
    entities decoded, blank lines dropped, each line stripped (the function html_text below).
  - IRS PDFs: `pdftotext -layout` (poppler; the version used is printed in each SPEC.md), whitespace kept as it gives.
Each excerpt runs from a line that starts with its start marker to the line before its end marker, and both markers
must be found exactly where expected (else the script stops). Each excerpt's sha256 is written beside it.
"""
import hashlib
import html
import os
import re
import subprocess
import sys

ROOT = os.path.realpath(os.path.join(os.path.dirname(os.path.realpath(__file__)), ".."))
OUT = os.path.join(ROOT, "research/open-work/relay-audit/materials/py")
GOV = "https://www.govinfo.gov/content/pkg/USCODE-2023-title26/html/"
SOURCES = {
    "usc32.htm": (GOV + "USCODE-2023-title26-subtitleA-chap1-subchapA-partIV-subpartC-sec32.htm",
                  "bc1d0b27eff7f43af3e846e4c675132ddadd0d6bc173e0af6f00fe77b36346b4", "26 U.S.C. 32 (United States Code, 2023 Edition, GPO)"),
    "usc24.htm": (GOV + "USCODE-2023-title26-subtitleA-chap1-subchapA-partIV-subpartA-sec24.htm",
                  "f3e2bfa1857d4a11eed91dbabb31cd4e837f27e78d77069deeaa33cce0bb80b2", "26 U.S.C. 24 (United States Code, 2023 Edition, GPO)"),
    "usc63.htm": (GOV + "USCODE-2023-title26-subtitleA-chap1-subchapB-partI-sec63.htm",
                  "dff94a8f47611178a8516c9851b235473b5ee540b00e36597a1b0f1287d3ab0d", "26 U.S.C. 63 (United States Code, 2023 Edition, GPO)"),
    "rp-23-34.pdf": ("https://www.irs.gov/pub/irs-drop/rp-23-34.pdf",
                     "544ba41c7ba64f77da521e0d174a7b7394dc72b5c7c73d10adb19952d5aaae57", "Rev. Proc. 2023-34 (IRS)"),
    "i1040gi-2024.pdf": ("https://www.irs.gov/pub/irs-prior/i1040gi--2024.pdf",
                         "0ae53ed5020d69e6571d40cd7955b7735f44a28df483626d128628d2810e93d4", "Form 1040 and 1040-SR Instructions, 2024 (IRS)"),
    "f1040s8-2024.pdf": ("https://www.irs.gov/pub/irs-prior/f1040s8--2024.pdf",
                         "8b5143ca127b754b2e65904f6be14712b5be612056989bdf06e096ecc500f977", "Schedule 8812 (Form 1040), 2024 (IRS)"),
    "i1040s8-2024.pdf": ("https://www.irs.gov/pub/irs-prior/i1040s8--2024.pdf",
                         "90a5507b485f6e8c5ebb7aaaca0d9f999a0ad709269ac22c48320992d25f8d60", "Instructions for Schedule 8812 (Form 1040), 2024 (IRS)"),
}
# (source, heading, start marker, end marker, what the reading takes from it)
SPECS = {
    "C07": ("Earned income credit, tax year 2024 (candidate C07, the EITC extraction; reading py/C07-reading-eitc.py, calc_table)", [
        ("usc32.htm", "26 U.S.C. 32(a)-(b)", "(a) Allowance of credit", "(c) Definitions and special rules",
         "the credit and its limitation (a)(1)-(2); the percentages (b)(1); the base amounts (b)(2), indexed under (j)"),
        ("usc32.htm", "26 U.S.C. 32(c)(1)(A)-(B)", "(1) Eligible individual", "(C) Exception for individual claiming benefits under section 911",
         "eligibility: the age test 25 to under 65 and the dependent test (no qualifying child); a qualifying child of another taxpayer is not eligible"),
        ("usc32.htm", "26 U.S.C. 32(d)", "(d) Married individuals", "(e) Taxable year must be full taxable year",
         "married filing separately: no credit unless the separated-spouse rule applies (undecided by these inputs)"),
        ("usc32.htm", "26 U.S.C. 32(f)", "(f) Amount of credit to be determined under tables", "[(g) Repealed.",
         "the table method that DL-0106 makes the counted reading; brackets of not greater than $50"),
        ("usc32.htm", "26 U.S.C. 32(i)(1)", "(i) Denial of credit for individuals having excessive investment income", "(2) Disqualified income",
         "the investment income limit, indexed under (j)"),
        ("rp-23-34.pdf", "Rev. Proc. 2023-34, section 3.06", "   .06 Earned Income Credit.", "   .07 Refundable Credit for Coverage",
         "the 2024 amounts: earned income amounts, maximum credits, threshold and completed phaseout amounts, $11,600"),
        ("i1040gi-2024.pdf", "Form 1040 Instructions (2024), Worksheet A-2024 EIC, lines 1-6", "  Worksheet      A—2024 EIC—Line 27", "                                     Then, enter the smaller amount on line 6.",
         "the table lookup for earned income (line 2) and for AGI (line 5), the threshold test (line 5), the smaller of the two (line 6)"),
    ]),
    "C08": ("Child tax credit and credit for other dependents, tax year 2024 (candidate C08, the ChildDepTaxCredit extraction; reading py/C08-reading-childdeptaxcredit.py, calc)", [
        ("usc24.htm", "26 U.S.C. 24(a)-(b)(2)", "(a) Allowance of credit", "For purposes of this paragraph, marital status shall be determined under section 7703.",
         "the credit per qualifying child; the $50 per $1,000 (or fraction) reduction above the threshold"),
        ("usc24.htm", "26 U.S.C. 24(h)(1)-(4)", "(h) Special rules for taxable years 2018 through 2025", "(5) Maximum amount of refundable credit",
         "for 2018-2025: $2,000 per child, thresholds $400,000 joint and $200,000 otherwise, $500 per other dependent"),
        ("f1040s8-2024.pdf", "Schedule 8812 (2024), Part I lines 1-14", "  Part I       Child Tax Credit and Credit for Other Dependents", "         Enter this amount on Form 1040, 1040-SR, or 1040-NR, line 19.",
         "the computation the reading follows line by line (lines 4-14)"),
        ("i1040s8-2024.pdf", "Instructions for Schedule 8812 (2024), Credit Limit Worksheet A", "Credit Limit Worksheet A                ", "Credit Limit Worksheet B                ",
         "line 13's limit: Form 1040 line 18 less the listed Schedule 3 credits (all zero for these inputs)"),
    ]),
    "C09": ("Standard deduction, tax year 2024 (candidate C09, the StdDed extraction; reading py/C09-reading-stdded.py, calc)", [
        ("usc63.htm", "26 U.S.C. 63(c)", "(c) Standard deduction", "(d) Itemized deductions",
         "the basic and additional standard deduction; the dependent limit (c)(5); zero for a separate return where either spouse itemizes (c)(6)(A); the 2018-2025 amounts (c)(7)"),
        ("usc63.htm", "26 U.S.C. 63(f)", "(f) Aged or blind additional amounts", "(g) Marital status",
         "the additional amounts for age 65 and blindness, the higher amount for the unmarried"),
        ("rp-23-34.pdf", "Rev. Proc. 2023-34, section 3.15", "    .15 Standard Deduction.", "    .16 Cafeteria Plans.",
         "the 2024 amounts: $14,600 / $21,900 / $29,200; dependent $1,300 or $450 + earned income; $1,550 / $1,950"),
        ("i1040gi-2024.pdf", "Form 1040 Instructions (2024), line 12: Standard Deduction Worksheet for Dependents and the chart for people born before January 2, 1960, or blind",
         "Standard Deduction Worksheet for Dependents—Line 12", "34                    ",
         "the dependent worksheet (lines 1-4c, including the $850 test on line 2) and the chart"),
    ]),
}


def sha(b):
    return hashlib.sha256(b).hexdigest()


def html_text(raw):
    t = raw.decode("utf-8")
    t = re.sub(r"(?is)<(script|style).*?</\1>", "", t)
    t = re.sub(r"(?i)<br\s*/?>|</p>|</h\d>|</div>|</tr>", "\n", t)
    t = html.unescape(re.sub(r"<[^>]+>", "", t))
    return "\n".join(line.strip() for line in t.splitlines() if line.strip())


def pdf_text(path):
    r = subprocess.run(["pdftotext", "-layout", path, "-"], capture_output=True)
    if r.returncode != 0:
        sys.exit(f"pdftotext failed on {path}")
    return r.stdout.decode("utf-8")


def excerpt(text, start, end, at):
    lines = text.splitlines()
    s = [i for i, l in enumerate(lines) if l.startswith(start)]
    if len(s) != 1:
        sys.exit(f"{at}: start marker {start!r} found {len(s)} times (want 1)")
    e = [i for i in range(s[0] + 1, len(lines)) if lines[i].startswith(end)]
    if not e:
        sys.exit(f"{at}: end marker {end!r} not found after the start")
    return "\n".join(lines[s[0]:e[0]]).rstrip() + "\n"


def build(src_dir):
    texts, pins = {}, {}
    for name, (url, pin, title) in SOURCES.items():
        raw = open(os.path.join(src_dir, name), "rb").read()
        h = sha(raw)
        if pin is not None and h != pin:
            sys.exit(f"{name}: sha256 {h} is not the pinned {pin}")
        pins[name] = h
        texts[name] = html_text(raw) if name.endswith(".htm") else pdf_text(os.path.join(src_dir, name))
    ver = subprocess.run(["pdftotext", "-v"], capture_output=True, text=True)
    ver = (ver.stderr or ver.stdout).splitlines()[0].strip()
    out = {}
    for cid, (title, parts) in SPECS.items():
        md = [f"# {cid}: rule text the reading relies on, verbatim", "", title, "",
              "Round 29 item 9A, Claude chat (Anthropic, Claude Opus 5.5). Built by "
              "`python3 -I scripts/relay-audit-py-spec-excerpts.py <sources dir>`: every passage below is cut mechanically "
              "from the official file named above it (sha256 pinned), never retyped. US Code: United States Code, 2023 Edition "
              "(the text in force for tax year 2024; later amendments, such as the 2025 change to section 24, are not in it). "
              f"PDF text: `pdftotext -layout` ({ver}), so column layout, dot leaders and page numbers are as that tool gives them. "
              "US Government works: free to quote.", "", "## Sources", ""]
        used = sorted({p[0] for p in parts})
        for n in used:
            url, _, stitle = SOURCES[n]
            md.append(f"- {stitle}: {url} (sha256 {pins[n]})")
        md.append("")
        for (n, heading, start, end, why) in parts:
            body = excerpt(texts[n], start, end, f"{cid} {heading}")
            md += [f"## {heading}", "", f"Source: {SOURCES[n][2]}. Used for: {why}. Excerpt sha256: {sha(body.encode('utf-8'))}.", "",
                   "```text", body.rstrip("\n"), "```", ""]
        out[f"{cid}-SPEC.md"] = "\n".join(md)
    return out, pins


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("usage: relay-audit-py-spec-excerpts.py <sources dir> [--check]")
    out, pins = build(sys.argv[1])
    if sys.argv[2:] == ["--check"]:
        ok = all(os.path.exists(os.path.join(OUT, f)) and open(os.path.join(OUT, f), encoding="utf-8").read() == t for f, t in out.items())
        print("SPEC files: same" if ok else "SPEC files: DIFFER from the build")
        sys.exit(0 if ok else 1)
    for f, t in out.items():
        open(os.path.join(OUT, f), "w", encoding="utf-8").write(t)
        print(f"wrote materials/py/{f} ({len(t)} characters)")
    print("source sha256:", pins)
