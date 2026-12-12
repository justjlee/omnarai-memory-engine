# C09: rule text the reading relies on, verbatim

Standard deduction, tax year 2024 (candidate C09, the StdDed extraction; reading py/C09-reading-stdded.py, calc)

Round 29 item 9A, Claude chat (Anthropic, Claude Opus 5.5). Built by `python3 -I scripts/relay-audit-py-spec-excerpts.py <sources dir>`: every passage below is cut mechanically from the official file named above it (sha256 pinned), never retyped. US Code: United States Code, 2023 Edition (the text in force for tax year 2024; later amendments, such as the 2025 change to section 24, are not in it). PDF text: `pdftotext -layout` (pdftotext version 24.02.0), so column layout, dot leaders and page numbers are as that tool gives them. US Government works: free to quote.

## Sources

- Form 1040 and 1040-SR Instructions, 2024 (IRS): https://www.irs.gov/pub/irs-prior/i1040gi--2024.pdf (sha256 0ae53ed5020d69e6571d40cd7955b7735f44a28df483626d128628d2810e93d4)
- Rev. Proc. 2023-34 (IRS): https://www.irs.gov/pub/irs-drop/rp-23-34.pdf (sha256 544ba41c7ba64f77da521e0d174a7b7394dc72b5c7c73d10adb19952d5aaae57)
- 26 U.S.C. 63 (United States Code, 2023 Edition, GPO): https://www.govinfo.gov/content/pkg/USCODE-2023-title26/html/USCODE-2023-title26-subtitleA-chap1-subchapB-partI-sec63.htm (sha256 dff94a8f47611178a8516c9851b235473b5ee540b00e36597a1b0f1287d3ab0d)

## 26 U.S.C. 63(c)

Source: 26 U.S.C. 63 (United States Code, 2023 Edition, GPO). Used for: the basic and additional standard deduction; the dependent limit (c)(5); zero for a separate return where either spouse itemizes (c)(6)(A); the 2018-2025 amounts (c)(7). Excerpt sha256: bd25784188cce9ceed14316ee89b9e523da19610d08c798607d2d4a691478b7a.

```text
(c) Standard deduction
For purposes of this subtitle—
(1) In general
Except as otherwise provided in this subsection, the term "standard deduction" means the sum of—
(A) the basic standard deduction, and
(B) the additional standard deduction.
(2) Basic standard deduction
For purposes of paragraph (1), the basic standard deduction is—
(A) 200 percent of the dollar amount in effect under subparagraph (C) for the taxable year in the case of—
(i) a joint return, or
(ii) a surviving spouse (as defined in section 2(a)),
(B) $4,400 in the case of a head of household (as defined in section 2(b)), or
(C) $3,000 in any other case.
(3) Additional standard deduction for aged and blind
For purposes of paragraph (1), the additional standard deduction is the sum of each additional amount to which the taxpayer is entitled under subsection (f).
(4) Adjustments for inflation
In the case of any taxable year beginning in a calendar year after 1988, each dollar amount contained in paragraph (2)(B), (2)(C), or (5) or subsection (f) shall be increased by an amount equal to—
(A) such dollar amount, multiplied by
(B) the cost-of-living adjustment determined under section 1(f)(3) for the calendar year in which the taxable year begins, by substituting for "calendar year 2016" in subparagraph (A)(ii) thereof—
(i) "calendar year 1987" in the case of the dollar amounts contained in paragraph (2)(B), (2)(C), or (5)(A) or subsection (f), and
(ii) "calendar year 1997" in the case of the dollar amount contained in paragraph (5)(B).
(5) Limitation on basic standard deduction in the case of certain dependents
In the case of an individual with respect to whom a deduction under section 151 is allowable to another taxpayer for a taxable year beginning in the calendar year in which the individual's taxable year begins, the basic standard deduction applicable to such individual for such individual's taxable year shall not exceed the greater of—
(A) $500, or
(B) the sum of $250 and such individual's earned income.
(6) Certain individuals, etc., not eligible for standard deduction
In the case of—
(A) a married individual filing a separate return where either spouse itemizes deductions,
(B) a nonresident alien individual,
(C) an individual making a return under section 443(a)(1) for a period of less than 12 months on account of a change in his annual accounting period, or
(D) an estate or trust, common trust fund, or partnership,
the standard deduction shall be zero.
(7) Special rules for taxable years 2018 through 2025
In the case of a taxable year beginning after December 31, 2017, and before January 1, 2026—
(A) Increase in standard deduction
Paragraph (2) shall be applied—
(i) by substituting "$18,000" for "$4,400" in subparagraph (B), and
(ii) by substituting "$12,000" for "$3,000" in subparagraph (C).
(B) Adjustment for inflation
(i) In general
Paragraph (4) shall not apply to the dollar amounts contained in paragraphs (2)(B) and (2)(C).
(ii) Adjustment of increased amounts
In the case of a taxable year beginning after 2018, the $18,000 and $12,000 amounts in subparagraph (A) shall each be increased by an amount equal to—
(I) such dollar amount, multiplied by
(II) the cost-of-living adjustment determined under section 1(f)(3) for the calendar year in which the taxable year begins, determined by substituting "2017" for "2016" in subparagraph (A)(ii) thereof.
If any increase under this clause is not a multiple of $50, such increase shall be rounded to the next lowest multiple of $50.
```

## 26 U.S.C. 63(f)

Source: 26 U.S.C. 63 (United States Code, 2023 Edition, GPO). Used for: the additional amounts for age 65 and blindness, the higher amount for the unmarried. Excerpt sha256: e965ac375e75de71decf72deb0ba2fd8542b6144bc66738edb54da70a69ae203.

```text
(f) Aged or blind additional amounts
(1) Additional amounts for the aged
The taxpayer shall be entitled to an additional amount of $600—
(A) for himself if he has attained age 65 before the close of his taxable year, and
(B) for the spouse of the taxpayer if the spouse has attained age 65 before the close of the taxable year and an additional exemption is allowable to the taxpayer for such spouse under section 151(b).
(2) Additional amount for blind
The taxpayer shall be entitled to an additional amount of $600—
(A) for himself if he is blind at the close of the taxable year, and
(B) for the spouse of the taxpayer if the spouse is blind as of the close of the taxable year and an additional exemption is allowable to the taxpayer for such spouse under section 151(b).
For purposes of subparagraph (B), if the spouse dies during the taxable year the determination of whether such spouse is blind shall be made as of the time of such death.
(3) Higher amount for certain unmarried individuals
In the case of an individual who is not married and is not a surviving spouse, paragraphs (1) and (2) shall be applied by substituting "$750" for "$600".
(4) Blindness defined
For purposes of this subsection, an individual is blind only if his central visual acuity does not exceed 20/200 in the better eye with correcting lenses, or if his visual acuity is greater than 20/200 but is accompanied by a limitation in the fields of vision such that the widest diameter of the visual field subtends an angle no greater than 20 degrees.
```

## Rev. Proc. 2023-34, section 3.15

Source: Rev. Proc. 2023-34 (IRS). Used for: the 2024 amounts: $14,600 / $21,900 / $29,200; dependent $1,300 or $450 + earned income; $1,550 / $1,950. Excerpt sha256: bb5ca0aaf162bb632b13370079f7bb9786e0a4d5019a1c0775c00b821462175e.

```text
    .15 Standard Deduction.

      (1) In general. For taxable years beginning in 2024, the standard deduction amounts

under § 63(c)(2) are as follows:

Filing Status                                                                    Standard
                                                                                 Deduction
Married Individuals Filing Joint Returns and Surviving Spouses (§ 1(j)(2)(A))     $29,200
Heads of Households (§ 1(j)(2)(B))                                                $21,900
Unmarried Individuals (other than Surviving Spouses and Heads of                  $14,600
Households) (§ 1(j)(2)(C))
Married Individuals Filing Separate Returns (§ 1(j)(2)(D))                        $14,600

      (2) Dependent. For taxable years beginning in 2024, the standard deduction amount

under § 63(c)(5) for an individual who may be claimed as a dependent by another taxpayer

cannot exceed the greater of (1) $1,300, or (2) the sum of $450 and the individual’s earned

income.

      (3) Aged or blind. For taxable years beginning in 2024, the additional standard

deduction amount under § 63(f) for the aged or the blind is $1,550. The additional standard

deduction amount is increased to $1,950 if the individual is also unmarried and not a

surviving spouse.
```

## Form 1040 Instructions (2024), line 12: Standard Deduction Worksheet for Dependents and the chart for people born before January 2, 1960, or blind

Source: Form 1040 and 1040-SR Instructions, 2024 (IRS). Used for: the dependent worksheet (lines 1-4c, including the $850 test on line 2) and the chart. Excerpt sha256: dc144901d3bc8ba47b201bf1ef881c781bc24372d3501ee8f4d5a97cf878fa3e.

```text
Standard Deduction Worksheet for Dependents—Line 12                                                                                                          Keep for Your Records
Use this worksheet only if someone can claim you, or your spouse if filing jointly, as a dependent.


 1.       Check if:
                               You were born before January 2, 1960.
                               You are blind.                                                                         Total number of boxes
                                                                                                                                                                  1.
                                                                                                                      checked . . . . . . . . . . . . . . . . . .
                               Spouse was born before January 2, 1960.
                          Spouse is blind.
 2.       Is your earned income* more than $850?
                 Yes. Add $450 to your earned income. Enter the total.
                                                                                                                     . . . . . . . . . . . . . . . . . . . . . . . . . . 2.
             No. Enter $1,300.
 3.    Enter the amount shown below for your filing status.
       • Single or married filing separately—$14,600
       • Married filing jointly—$29,200                                                                              . . . . . . . . . . . . . . . . . . . . . . . . . . 3.
       • Head of household—$21,900
 4.    Standard deduction.
    a. Enter the smaller of line 2 or line 3. If born after January 1, 1960, and not blind, stop here and enter this amount on
       Form 1040 or 1040-SR, line 12. Otherwise, go to line 4b . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . 4a.
    b. If born before January 2, 1960, or blind, multiply the number on line 1 by $1,550 ($1,950 if single or head of
       household) . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . 4b.
    c. Add lines 4a and 4b. Enter the total here and on Form 1040 or 1040-SR, line 12 . . . . . . . . . . . . . . . . . . . . . . . . . . 4c.
* Earned income includes wages, salaries, tips, professional fees, and other compensation received for personal services you performed. It also includes any taxable
scholarship or fellowship grant. Generally, your earned income is the total of the amount(s) you reported on Form 1040 or 1040-SR, line 1z, and Schedule 1, lines 3, 6,
8r, 8t, and 8u minus the amount, if any, on Schedule 1, line 15.



Standard Deduction Chart for People Who Were Born Before January 2, 1960, or Were Blind
Don’t use this chart if someone can claim you, or your spouse if filing jointly, as a dependent. Instead, use the worksheet above.

      You were born before January 2, 1960.                                        You are blind.
      Spouse was born before January 2, 1960.                                      Spouse is blind.


Enter the total number of boxes checked . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .                 ▶

IF your filing                                                                        AND the number in                                                            THEN your standard
status is . . .                                                                       the box above is . . .                                                         deduction is . . .
                                                                                                    1                                                                  $16,550
Single
                                                                                                    2                                                                   18,500
                                                                                                    1                                                                  $30,750
                                                                                                    2                                                                   32,300
Married filing jointly
                                                                                                    3                                                                   33,850
                                                                                                    4                                                                   35,400
                                                                                                    1                                                                  $30,750
Qualifying surviving spouse
                                                                                                    2                                                                   32,300
                                                                                                    1                                                                  $16,150
                                                                                                    2                                                                   17,700
Married filing separately*
                                                                                                    3                                                                   19,250
                                                                                                    4                                                                   20,800
                                                                                                    1                                                                  $23,850
Head of household
                                                                                                    2                                                                   25,800
* You can check the boxes for spouse if your filing status is married filing separately and your spouse had no income, isn't filing a return, and can't be claimed as a
dependent on another person's return.
```
