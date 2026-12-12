# C07: rule text the reading relies on, verbatim

Earned income credit, tax year 2024 (candidate C07, the EITC extraction; reading py/C07-reading-eitc.py, calc_table)

Round 29 item 9A, Claude chat (Anthropic, Claude Opus 5.5). Built by `python3 -I scripts/relay-audit-py-spec-excerpts.py <sources dir>`: every passage below is cut mechanically from the official file named above it (sha256 pinned), never retyped. US Code: United States Code, 2023 Edition (the text in force for tax year 2024; later amendments, such as the 2025 change to section 24, are not in it). PDF text: `pdftotext -layout` (pdftotext version 24.02.0), so column layout, dot leaders and page numbers are as that tool gives them. US Government works: free to quote.

## Sources

- Form 1040 and 1040-SR Instructions, 2024 (IRS): https://www.irs.gov/pub/irs-prior/i1040gi--2024.pdf (sha256 0ae53ed5020d69e6571d40cd7955b7735f44a28df483626d128628d2810e93d4)
- Rev. Proc. 2023-34 (IRS): https://www.irs.gov/pub/irs-drop/rp-23-34.pdf (sha256 544ba41c7ba64f77da521e0d174a7b7394dc72b5c7c73d10adb19952d5aaae57)
- 26 U.S.C. 32 (United States Code, 2023 Edition, GPO): https://www.govinfo.gov/content/pkg/USCODE-2023-title26/html/USCODE-2023-title26-subtitleA-chap1-subchapA-partIV-subpartC-sec32.htm (sha256 bc1d0b27eff7f43af3e846e4c675132ddadd0d6bc173e0af6f00fe77b36346b4)

## 26 U.S.C. 32(a)-(b)

Source: 26 U.S.C. 32 (United States Code, 2023 Edition, GPO). Used for: the credit and its limitation (a)(1)-(2); the percentages (b)(1); the base amounts (b)(2), indexed under (j). Excerpt sha256: 6db298410a22d6c4de1db60b28dd7be7d062a5eedf8ad4df818fdb54d1396bd9.

```text
(a) Allowance of credit
(1) In general
In the case of an eligible individual, there shall be allowed as a credit against the tax imposed by this subtitle for the taxable year an amount equal to the credit percentage of so much of the taxpayer's earned income for the taxable year as does not exceed the earned income amount.
(2) Limitation
The amount of the credit allowable to a taxpayer under paragraph (1) for any taxable year shall not exceed the excess (if any) of—
(A) the credit percentage of the earned income amount, over
(B) the phaseout percentage of so much of the adjusted gross income (or, if greater, the earned income) of the taxpayer for the taxable year as exceeds the phaseout amount.
(b) Percentages and amounts
For purposes of subsection (a)—
(1) Percentages
The credit percentage and the phaseout percentage shall be determined as follows:
In the case of an eligible individual with:The credit percentage is:The phaseout
percentage
is:
1 qualifying child
34
15.98
2 qualifying children
40
21.06
3 or more qualifying children
45
21.06
No qualifying children
7.65
7.65
(2) Amounts
(A) In general
Subject to subparagraph (B), the earned income amount and the phaseout amount shall be determined as follows:
In the case of an eligible individual with:The earned income amount is:The phaseout
amount is:
1 qualifying child
$6,330
$11,610
2 or more qualifying children
$8,890
$11,610
No qualifying children
$4,220
$5,280
(B) Joint returns
In the case of a joint return filed by an eligible individual and such individual's spouse, the phaseout amount determined under subparagraph (A) shall be increased by $5,000.
```

## 26 U.S.C. 32(c)(1)(A)-(B)

Source: 26 U.S.C. 32 (United States Code, 2023 Edition, GPO). Used for: eligibility: the age test 25 to under 65 and the dependent test (no qualifying child); a qualifying child of another taxpayer is not eligible. Excerpt sha256: ee737b6bf0cd9b298f4aa2e3353bb293c5085ccd3239dd967a8ef43233275dff.

```text
(1) Eligible individual
(A) In general
The term "eligible individual" means—
(i) any individual who has a qualifying child for the taxable year, or
(ii) any other individual who does not have a qualifying child for the taxable year, if—
(I) such individual's principal place of abode is in the United States for more than one-half of such taxable year,
(II) such individual (or, if the individual is married, either the individual or the individual's spouse) has attained age 25 but not attained age 65 before the close of the taxable year, and
(III) such individual is not a dependent for whom a deduction is allowable under section 151 to another taxpayer for any taxable year beginning in the same calendar year as such taxable year.
(B) Qualifying child ineligible
If an individual is the qualifying child of a taxpayer for any taxable year of such taxpayer beginning in a calendar year, such individual shall not be treated as an eligible individual for any taxable year of such individual beginning in such calendar year.
```

## 26 U.S.C. 32(d)

Source: 26 U.S.C. 32 (United States Code, 2023 Edition, GPO). Used for: married filing separately: no credit unless the separated-spouse rule applies (undecided by these inputs). Excerpt sha256: 038834152bd1af20167c414f2ef963b55530451efbf0008ca7018c880d622b46.

```text
(d) Married individuals
(1) In general
In the case of an individual who is married, this section shall apply only if a joint return is filed for the taxable year under section 6013.
(2) Determination of marital status
For purposes of this section—
(A) In general
Except as provided in subparagraph (B), marital status shall be determined under section 7703(a).
(B) Special rule for separated spouse
An individual shall not be treated as married if such individual—
(i) is married (as determined under section 7703(a)) and does not file a joint return for the taxable year,
(ii) resides with a qualifying child of the individual for more than one-half of such taxable year, and
(iii)(I) during the last 6 months of such taxable year, does not have the same principal place of abode as the individual's spouse, or
(II) has a decree, instrument, or agreement (other than a decree of divorce) described in section 121(d)(3)(C) with respect to the individual's spouse and is not a member of the same household with the individual's spouse by the end of the taxable year.
```

## 26 U.S.C. 32(f)

Source: 26 U.S.C. 32 (United States Code, 2023 Edition, GPO). Used for: the table method that DL-0106 makes the counted reading; brackets of not greater than $50. Excerpt sha256: 7764177ed0690b31c0f31c6c53e956a7b4cc70b3c797afaf728beb2d5a3ee4d5.

```text
(f) Amount of credit to be determined under tables
(1) In general
The amount of the credit allowed by this section shall be determined under tables prescribed by the Secretary.
(2) Requirements for tables
The tables prescribed under paragraph (1) shall reflect the provisions of subsections (a) and (b) and shall have income brackets of not greater than $50 each—
(A) for earned income between $0 and the amount of earned income at which the credit is phased out under subsection (b), and
(B) for adjusted gross income between the dollar amount at which the phaseout begins under subsection (b) and the amount of adjusted gross income at which the credit is phased out under subsection (b).
```

## 26 U.S.C. 32(i)(1)

Source: 26 U.S.C. 32 (United States Code, 2023 Edition, GPO). Used for: the investment income limit, indexed under (j). Excerpt sha256: 5c0d69d42933de77bac4826a9a21083e6f14cc5f7b3b6a986b8b7b3fb177e48d.

```text
(i) Denial of credit for individuals having excessive investment income
(1) In general
No credit shall be allowed under subsection (a) for the taxable year if the aggregate amount of disqualified income of the taxpayer for the taxable year exceeds $10,000.
```

## Rev. Proc. 2023-34, section 3.06

Source: Rev. Proc. 2023-34 (IRS). Used for: the 2024 amounts: earned income amounts, maximum credits, threshold and completed phaseout amounts, $11,600. Excerpt sha256: 6958449a03c69220d38e5207f9d74ed648341b967e383ba67d42ce79223d34f0.

```text
   .06 Earned Income Credit.

     (1) In general. For taxable years beginning in 2024, the following amounts are used to

determine the earned income credit under § 32(b). The “earned income amount” is the

amount of earned income at or above which the maximum amount of the earned income

credit is allowed. The “threshold phaseout amount” is the amount of adjusted gross income

(or, if greater, earned income) above which the maximum amount of the credit begins to

phase out. The “completed phaseout amount” is the amount of adjusted gross income (or, if

greater, earned income) at or above which no credit is allowed. The threshold phaseout

amounts and the completed phaseout amounts shown in the table below for married

                                                  9


taxpayers filing a joint return include the increase provided in § 32(b)(2)(B), as adjusted for

inflation for taxable years beginning in 2024. The threshold phaseout amounts and the

completed phaseout amounts shown in the table below for taxpayers with all other filing

statuses also apply to married taxpayers who are not filing a joint return and satisfy the

special rules for separated spouses in § 32(d).

                                               Number of Qualifying Children

 Item                                       One        Two      Three or More      None

 Earned Income Amount                    $12,390      $17,400      $17,400         $8,260
 Maximum Amount of Credit                  $4,213     $6,960        $7,830          $632
 Threshold Phaseout Amount               $29,640      $29,640      $29,640        $17,250
 (Married Filing Jointly)
 Completed Phaseout Amount               $56,004      $62,688      $66,819        $25,511
 (Married Filing Jointly)
 Threshold Phaseout Amount (All          $22,720      $22,720      $22,720        $10,330
 other filing statuses)
 Completed Phaseout Amount (All          $49,084      $55,768      $59,899        $18,591
 other filing statuses)

The instructions for the Form 1040 series provide tables showing the amount of the earned

income credit for each type of taxpayer.

     (2) Excessive Investment Income. For taxable years beginning in 2024, the earned

income tax credit is not allowed under § 32(i) if the aggregate amount of certain investment

income exceeds $11,600.
```

## Form 1040 Instructions (2024), Worksheet A-2024 EIC, lines 1-6

Source: Form 1040 and 1040-SR Instructions, 2024 (IRS). Used for: the table lookup for earned income (line 2) and for AGI (line 5), the threshold test (line 5), the smaller of the two (line 6). Excerpt sha256: c6e95624b835fe9f6708828bbe4572acab0f50f9b85d0666412f3edc32be8185.

```text
  Worksheet      A—2024 EIC—Line 27                                                                         Keep for Your Records

  Before you begin:           Be sure you are using the correct worksheet. Use this worksheet only if you
                              answered “No” to Step 5, question 2. Otherwise, use Worksheet B.



     Part 1              1.   Enter your earned income from Step 5.                        1

    All Filers Using     2.   Look up the amount on line 1 above in the EIC Table (right after
    Worksheet A               Worksheet B) to find the credit. Be sure you use the correct column
                                                                                                                      2
                              for your filing status and the number of qualifying children you have who
                              have a valid SSN as defined earlier. Enter the credit here.
                                                STOP
                              If line 2 is zero,       You can’t take the credit.
                              Enter “No” on the dotted line next to Form 1040 or 1040-SR, line 27.


                         3.   Enter the amount from Form 1040 or 1040-SR, line 11.         3


                         4.   Are the amounts on lines 3 and 1 the same?

                                 Yes. Skip line 5; enter the amount from line 2 on line 6.

                                 No.     Go to line 5.


                         5.   If you have:
     Part 2                   ● No qualifying children who have a valid SSN, is the amount on
                                  line 3 less than $10,330 ($17,250 if married filing jointly)?
    Filers Who                ● 1 or more qualifying children who have a valid SSN, is the amount

    Answered                      on line 3 less than $22,720 ($29,640 if married filing jointly)?
    “No” on                      Yes. Leave line 5 blank; enter the amount from line 2 on line 6.
    Line 4
                                 No. Look up the amount on line 3 in the EIC Table to find the
                                     credit. Be sure you use the correct column for your filing
                                     status and the number of qualifying children you have who                        5
                                     have a valid SSN. Enter the credit here.
                                     Look at the amounts on lines 5 and 2.
```
