# C08: rule text the reading relies on, verbatim

Child tax credit and credit for other dependents, tax year 2024 (candidate C08, the ChildDepTaxCredit extraction; reading py/C08-reading-childdeptaxcredit.py, calc)

Round 29 item 9A, Claude chat (Anthropic, Claude Opus 5.5). Built by `python3 -I scripts/relay-audit-py-spec-excerpts.py <sources dir>`: every passage below is cut mechanically from the official file named above it (sha256 pinned), never retyped. US Code: United States Code, 2023 Edition (the text in force for tax year 2024; later amendments, such as the 2025 change to section 24, are not in it). PDF text: `pdftotext -layout` (pdftotext version 24.02.0), so column layout, dot leaders and page numbers are as that tool gives them. US Government works: free to quote.

## Sources

- Schedule 8812 (Form 1040), 2024 (IRS): https://www.irs.gov/pub/irs-prior/f1040s8--2024.pdf (sha256 8b5143ca127b754b2e65904f6be14712b5be612056989bdf06e096ecc500f977)
- Instructions for Schedule 8812 (Form 1040), 2024 (IRS): https://www.irs.gov/pub/irs-prior/i1040s8--2024.pdf (sha256 90a5507b485f6e8c5ebb7aaaca0d9f999a0ad709269ac22c48320992d25f8d60)
- 26 U.S.C. 24 (United States Code, 2023 Edition, GPO): https://www.govinfo.gov/content/pkg/USCODE-2023-title26/html/USCODE-2023-title26-subtitleA-chap1-subchapA-partIV-subpartA-sec24.htm (sha256 f3e2bfa1857d4a11eed91dbabb31cd4e837f27e78d77069deeaa33cce0bb80b2)

## 26 U.S.C. 24(a)-(b)(2)

Source: 26 U.S.C. 24 (United States Code, 2023 Edition, GPO). Used for: the credit per qualifying child; the $50 per $1,000 (or fraction) reduction above the threshold. Excerpt sha256: b15cd10be3673d8d3c09bbb21912a0aa47b1730c27cb357022fac738308782ad.

```text
(a) Allowance of credit
There shall be allowed as a credit against the tax imposed by this chapter for the taxable year with respect to each qualifying child of the taxpayer for which the taxpayer is allowed a deduction under section 151 an amount equal to $1,000.
(b) Limitations
(1) Limitation based on adjusted gross income
The amount of the credit allowable under subsection (a) shall be reduced (but not below zero) by $50 for each $1,000 (or fraction thereof) by which the taxpayer's modified adjusted gross income exceeds the threshold amount. For purposes of the preceding sentence, the term "modified adjusted gross income" means adjusted gross income increased by any amount excluded from gross income under section 911, 931, or 933.
(2) Threshold amount
For purposes of paragraph (1), the term "threshold amount" means—
(A) $110,000 in the case of a joint return,
(B) $75,000 in the case of an individual who is not married, and
(C) $55,000 in the case of a married individual filing a separate return.
```

## 26 U.S.C. 24(h)(1)-(4)

Source: 26 U.S.C. 24 (United States Code, 2023 Edition, GPO). Used for: for 2018-2025: $2,000 per child, thresholds $400,000 joint and $200,000 otherwise, $500 per other dependent. Excerpt sha256: 4d0cf1d4ab9357776f7c864f1447342043bc727b0e05df1aee85e933e3e840b4.

```text
(h) Special rules for taxable years 2018 through 2025
(1) In general
In the case of a taxable year beginning after December 31, 2017, and before January 1, 2026, this section shall be applied as provided in paragraphs (2) through (7).
(2) Credit amount
Subsection (a) shall be applied by substituting "$2,000" for "$1,000".
(3) Limitation
In lieu of the amount determined under subsection (b)(2), the threshold amount shall be $400,000 in the case of a joint return ($200,000 in any other case).
(4) Partial credit allowed for certain other dependents
(A) In general
The credit determined under subsection (a) (after the application of paragraph (2)) shall be increased by $500 for each dependent of the taxpayer (as defined in section 152) other than a qualifying child described in subsection (c).
(B) Exception for certain noncitizens
Subparagraph (A) shall not apply with respect to any individual who would not be a dependent if subparagraph (A) of section 152(b)(3) were applied without regard to all that follows "resident of the United States".
(C) Certain qualifying children
In the case of any qualifying child with respect to whom a credit is not allowed under this section by reason of paragraph (7), such child shall be treated as a dependent to whom subparagraph (A) applies.
```

## Schedule 8812 (2024), Part I lines 1-14

Source: Schedule 8812 (Form 1040), 2024 (IRS). Used for: the computation the reading follows line by line (lines 4-14). Excerpt sha256: a1f6a576c6170ca1009ccf07a57179e81d743700f2e22b9e32b680f580c96ab3.

```text
  Part I       Child Tax Credit and Credit for Other Dependents
   1     Enter the amount from line 11 of your Form 1040, 1040-SR, or 1040-NR . . . . . . . . . . . .                           1
   2a    Enter income from Puerto Rico that you excluded . . . . . . . . . . .                        2a
     b   Enter the amounts from lines 45 and 50 of your Form 2555 . . . . . . . .                     2b
     c   Enter the amount from line 15 of your Form 4563 . . . . . . . . . . .                        2c
     d   Add lines 2a through 2c . . . . . . . . . . . . . . . . . . . . . . . . . . .                                         2d
   3     Add lines 1 and 2d . . . . . . . . . . . . . . . . . . . . . . . . . . . .                                             3
   4     Number of qualifying children under age 17 with the required social security number           4
   5     Multiply line 4 by $2,000 . . . . . . . . . . . . . . . . . . . . . . . . . .                                          5
   6     Number of other dependents, including any qualifying children who are not under age
         17 or who do not have the required social security number . . . . . . . .                     6
         Caution: Do not include yourself, your spouse, or anyone who is not a U.S. citizen, U.S. national, or U.S. resident
         alien. Also, do not include anyone you included on line 4.
   7     Multiply line 6 by $500 . . . . . . . . . . . . . . . . . . . . . . . . . . .                                          7
   8     Add lines 5 and 7 . . . . . . . . . . . . . . . . . . . . . . . . . . . . .                                            8
   9     Enter the amount shown below for your filing status.
         • Married filing jointly—$400,000
         • All other filing statuses—$200,000  }     . . . . . . . . . . . . . . . . . . . . . .                                9
 10      Subtract line 9 from line 3.


                                                                                                 }
         • If zero or less, enter -0-.
         • If more than zero and not a multiple of $1,000, enter the next multiple of $1,000. For
         example, if the result is $425, enter $1,000; if the result is $1,025, enter $2,000, etc.    . . . . . . .            10
 11      Multiply line 10 by 5% (0.05) . . . . . . . . . . . . . . . . . . . . . . . . .                                       11
 12      Is the amount on line 8 more than the amount on line 11? . . . . . . . . . . . . . . . . .                            12
              No. STOP. You cannot take the child tax credit, credit for other dependents, or additional child tax credit.
              Skip Parts II-A and II-B. Enter -0- on lines 14 and 27.
              Yes. Subtract line 11 from line 8. Enter the result.
 13      Enter the amount from Credit Limit Worksheet A . . . . . . . . . . . . . . . . . .                                    13
 14      Enter the smaller of line 12 or line 13. This is your child tax credit and credit for other dependents . . .          14
```

## Instructions for Schedule 8812 (2024), Credit Limit Worksheet A

Source: Instructions for Schedule 8812 (Form 1040), 2024 (IRS). Used for: line 13's limit: Form 1040 line 18 less the listed Schedule 3 credits (all zero for these inputs). Excerpt sha256: 5047dcc95c245a84fa43dfa57fd78f60700d69b28dad28875d78f6bdf6ea38fd.

```text
Credit Limit Worksheet A                                                                                                                        Keep for Your Records

    1.   Enter the amount from line 18 of your Form 1040, 1040–SR, or 1040–NR. . . . . . . . . . . . . . . . . . .                                    1.
    2.   Add the following amounts (if applicable) from:
         Schedule 3, line 1 . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .        +
         Schedule 3, line 2 . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .        +
         Schedule 3, line 3 . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .        +
         Schedule 3, line 4 . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .        +
         Schedule 3, line 5b . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .         +
         Schedule 3, line 6d . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .         +
         Schedule 3, line 6f . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .         +
         Schedule 3, line 6l . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .         +
         Schedule 3, line 6m . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .           +
                                                                                    Enter the total.          2.
    3.   Subtract line 2 from line 1. . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .   3.
         Complete Credit Limit Worksheet B only if you meet all the following.
         1. You are claiming one or more of the following credits.
              a. Mortgage interest credit, Form 8396.
              b. Adoption credit, Form 8839.
              c. Residential clean energy credit, Form 5695, Part I.
              d. District of Columbia first-time homebuyer credit, Form 8859.
         2. You are not filing Form 2555.
         3. Line 4 of Schedule 8812 is more than zero.
    4.   If you are not completing Credit Limit Worksheet B, enter -0-; otherwise, enter the amount from                                              4.
         Credit Limit Worksheet B. . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .
    5.   Subtract line 4 from line 3. Enter here and on Schedule 8812, line 13. . . . . . . . . . . . . . . . . . . . . . .                           5.




4
```
