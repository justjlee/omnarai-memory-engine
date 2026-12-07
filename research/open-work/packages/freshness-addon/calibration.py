"""Calibration of p in the power model ($0, numpy). Claude's review 5a3c77dd re-derived the power two ways:
 (M) p = MARGINAL per-instance rate: b solved so that E[logistic(b + off_c + tau*z_q + sigma*u_qc)] = p   <- what power2.py does
 (C) p = CONDITIONAL rate at zero random effects: b = logit(p)
Prints, for Option B (24 questions x 3 re-asks, flip test, alpha 0.05, exchangeable consumers), the power under both readings, and checks
that the simulated pooled win rate equals p under (M). Seeds: power2.SEED = 20261206."""
import numpy as np, json, power2 as P
NSIM = 6000
rows = []
for p, tau, sigma in [(0.6, 0.5, 0), (0.6, 0.5, 1.0), (0.6, 1.0, 0), (0.6, 0.0, 0), (0.55, 0.5, 1.0)]:
    marg = P.P(p, tau, sigma, 3, 24, 'flip', 0.05, 'exchangeable', NSIM)
    # conditional reading: replace the solved intercept by logit(p)
    b_saved = P.solve_b
    P.solve_b = lambda pbar, s, off: float(np.log(pbar / (1 - pbar)))
    P._b.clear()
    cond = P.P(p, tau, sigma, 3, 24, 'flip', 0.05, 'exchangeable', NSIM)
    P.solve_b = b_saved; P._b.clear()
    # realised pooled rate under the marginal reading
    w, l, m = P.draw(p, tau, sigma, 3, 24, NSIM, 'exchangeable')
    pooled = float(w.sum() / (w.sum() + l.sum()))
    rows.append({'p': p, 'tau': tau, 'sigma': sigma, 'power_marginal_reading': round(marg, 3), 'power_conditional_reading': round(cond, 3), 'realised_pooled_rate_marginal': round(pooled, 3)})
print(json.dumps(rows, indent=1))
