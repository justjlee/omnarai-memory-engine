// TEST ONLY. NOT FOR SCORING. A tiny made-up fee rule written to carry one site of every planter-0.2 fault kind
// (round 25: / and *, === and !==, ! dropped, Math.round to Math.ceil, two adjacent steps swapped, table values).
// It encodes no real rule and must never be planted for a run.
const RATES = { low: 10, high: 25 };
const BANDS = [100, 500];
export function calc(input) {
  let total = input.amount;
  const rate = input.premium ? RATES.high : RATES.low;
  let fee = Math.round((total * rate) / 100);
  if (input.code === 3) fee = fee + 7;
  if (input.code !== 5) fee = fee + 1;
  if (!input.member) fee = fee + 5;
  total = total - fee;
  total = Math.max(total, 0);
  if (total > BANDS[1]) total = total - 2;
  return { total, fee };
}
