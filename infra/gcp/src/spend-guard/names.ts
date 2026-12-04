/** Physical GCP ids for the budget circuit breaker. Match `infra/experimental-gcp-pulumi/lib/names.ts`. */

export const GCP_PROJECT_ID = "cravfted";
/** Numeric id for `service-{n}@gcp-sa-billing` / Pub/Sub agents. Not a lookup. */
export const GCP_PROJECT_NUMBER = "1039119674459";

/** Linked billing account (`Pulumi.dev.yaml` `cravfted:budgetBillingAccount`). */
export const BILLING_ACCOUNT_ID = "01D028-3B28FF-914AF4";
export const BUDGET_DISPLAY_NAME = "CraVfted monthly project budget";
/** Cloud Billing budget id. Not an Alchemy resource: created once by `pnpm --filter @repo/gcp budget:setup`. */
export const BUDGET_ID = "966b454c-9ccb-4add-905d-bdd7974e5d6b";

export const BUDGET_AMOUNT_USD = "2";
export const BUDGET_CURRENCY = "USD";
/** Fraction of the monthly cap that fires the guard (`1` = 100%). */
export const SPEND_GUARD_THRESHOLD = 1;

export const SPEND_GUARD_SERVICE_ID = "cravfted-spend-guard";
export const SPEND_GUARD_AUDIENCE = "https://cravfted-spend-guard";
export const SPEND_GUARD_SUBSCRIPTION_ID = "cravfted-budget-spend-guard";
export const BUDGET_ALERTS_TOPIC_ID = "cravfted-budget-alerts";
export const SPEND_GUARD_ACCOUNT_ID = "cravfted-spend-guard";
export const BUDGET_PUSH_ACCOUNT_ID = "cravfted-budget-push";
export const SPEND_GUARD_ROLE_ID = "cravftedSpendGuard";

export const spendGuardCustomRole = `projects/${GCP_PROJECT_ID}/roles/${SPEND_GUARD_ROLE_ID}`;

/**
 * Least-privilege custom role (no re-enable). Alchemy cannot create IAM
 * custom roles; adopt the existing one or create once with these verbs.
 */
export const SPEND_GUARD_PERMISSIONS = [
  "run.services.get",
  "run.services.update",
  "run.operations.get",
  "cloudscheduler.jobs.get",
  "cloudscheduler.jobs.pause",
  "serviceusage.services.use",
  "serviceusage.services.get",
  "serviceusage.services.disable",
] as const;
