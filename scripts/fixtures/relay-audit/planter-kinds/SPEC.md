# planter-kinds (TEST ONLY, NOT FOR SCORING)

A made-up rule used only to test the fault planter (scripts/test-relay-audit-planter.mjs).

1. The fee is the amount times the rate, divided by 100, rounded to the nearest whole number (halves up).
   The rate is 25 for premium and 10 otherwise.
2. Code 3 adds 7 to the fee. Any code other than 5 adds 1. A non-member adds 5.
3. The total is the amount less the fee, never below 0.
4. A total above 500 is reduced by 2.
