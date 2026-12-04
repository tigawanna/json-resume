import { execFileSync } from "node:child_process";
import {
  BILLING_ACCOUNT_ID,
  BUDGET_ALERTS_TOPIC_ID,
  BUDGET_AMOUNT_USD,
  BUDGET_DISPLAY_NAME,
  GCP_PROJECT_ID,
} from "../spend-guard/names.ts";

type BudgetRow = {
  name?: string;
  displayName?: string;
  thresholdRules?: unknown[];
  notificationsRule?: { pubsubTopic?: string };
};

function gcloud(args: string[]) {
  return execFileSync("gcloud", args, { encoding: "utf8" }).trim();
}

function budgetIdFromName({ name }: { name: string }) {
  return name.split("/").at(-1) ?? "";
}

function listBudgets() {
  const listed = gcloud([
    "billing",
    "budgets",
    "list",
    `--billing-account=${BILLING_ACCOUNT_ID}`,
    `--billing-project=${GCP_PROJECT_ID}`,
    "--format=json",
  ]);
  return JSON.parse(listed) as BudgetRow[];
}

function updateBudget({ budgetId, args }: { budgetId: string; args: string[] }) {
  gcloud([
    "billing",
    "budgets",
    "update",
    budgetId,
    `--billing-account=${BILLING_ACCOUNT_ID}`,
    `--billing-project=${GCP_PROJECT_ID}`,
    ...args,
  ]);
}

/**
 * Laptop-only, run via `scripts/budget-setup.ts`. Alchemy Billing Budgets
 * has no quota-project header, so the stack does not own the budget.
 * Create is amount-only; filter/threshold/Pub/Sub are separate updates
 * (`projects/PROJECT_ID` not number; Pub/Sub after topic IAM).
 */
export function ensureMonthlyProjectBudget() {
  const existing = listBudgets().find((row) => row.displayName === BUDGET_DISPLAY_NAME);
  if (existing?.name) {
    const budgetId = budgetIdFromName({ name: existing.name });
    updateBudget({
      budgetId,
      args: [`--filter-projects=projects/${GCP_PROJECT_ID}`],
    });
    updateBudget({
      budgetId,
      args: [`--budget-amount=${BUDGET_AMOUNT_USD}`],
    });
    if (!existing.thresholdRules?.length) {
      updateBudget({ budgetId, args: ["--add-threshold-rule=percent=1.0"] });
    }
    return budgetId;
  }

  const created = gcloud([
    "billing",
    "budgets",
    "create",
    `--billing-account=${BILLING_ACCOUNT_ID}`,
    `--display-name=${BUDGET_DISPLAY_NAME}`,
    `--budget-amount=${BUDGET_AMOUNT_USD}`,
    "--calendar-period=month",
    `--billing-project=${GCP_PROJECT_ID}`,
    "--format=value(name)",
  ]);
  const budgetId = budgetIdFromName({ name: created });
  updateBudget({ budgetId, args: [`--filter-projects=projects/${GCP_PROJECT_ID}`] });
  updateBudget({ budgetId, args: ["--add-threshold-rule=percent=1.0"] });
  return budgetId;
}

export function connectBudgetPubsub({ budgetId }: { budgetId: string }) {
  updateBudget({
    budgetId,
    args: [
      `--notifications-rule-pubsub-topic=projects/${GCP_PROJECT_ID}/topics/${BUDGET_ALERTS_TOPIC_ID}`,
    ],
  });
}
