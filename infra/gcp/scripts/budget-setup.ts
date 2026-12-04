import { connectBudgetPubsub, ensureMonthlyProjectBudget } from "../src/billing/budget-setup.ts";

/**
 * One-time (idempotent) budget setup. Run after the first `alchemy deploy`
 * created the `cravfted-budget-alerts` topic, then paste the printed id into
 * `BUDGET_ID` in `src/spend-guard/names.ts` if it differs.
 */
const budgetId = ensureMonthlyProjectBudget();
connectBudgetPubsub({ budgetId });
process.stdout.write(`BUDGET_ID=${budgetId}\n`);
