import type { SpendGuardConfig } from "../config.js";

export type BudgetDecision = { shouldDisable: boolean };

export function decodeBudgetNotification({
  body,
  config,
}: {
  body: string;
  config: SpendGuardConfig;
}): BudgetDecision {
  const envelope = requireRecord({
    value: parseJson({ body, label: "Pub/Sub envelope" }),
    label: "Pub/Sub envelope",
  });
  if (envelope.subscription !== config.expectedSubscription) {
    throw new Error("Unexpected Pub/Sub subscription");
  }
  const message = requireRecord({ value: envelope.message, label: "Pub/Sub message" });
  const attributes = requireRecord({ value: message.attributes, label: "Pub/Sub attributes" });
  requireAttribute({ attributes, key: "billingAccountId", expected: config.billingAccountId });
  requireAttribute({ attributes, key: "budgetId", expected: config.budgetId });
  requireAttribute({ attributes, key: "schemaVersion", expected: "1.0" });

  const data = requireString({ value: message.data, label: "Pub/Sub data" });
  const payload = requireRecord({
    value: parseJson({
      body: Buffer.from(data, "base64").toString("utf8"),
      label: "budget payload",
    }),
    label: "budget payload",
  });
  requireNumber({ value: payload.costAmount, label: "costAmount" });
  requireNumber({ value: payload.budgetAmount, label: "budgetAmount" });
  if (payload.currencyCode !== config.currencyCode) throw new Error("Unexpected budget currency");
  // Budgets publish several times a day; the field exists only once a threshold is crossed.
  if (payload.alertThresholdExceeded === undefined) return { shouldDisable: false };
  const threshold = requireNumber({
    value: payload.alertThresholdExceeded,
    label: "alertThresholdExceeded",
  });

  return { shouldDisable: threshold >= config.threshold };
}

function requireAttribute({
  attributes,
  key,
  expected,
}: {
  attributes: Record<string, unknown>;
  key: string;
  expected: string;
}) {
  if (attributes[key] !== expected) throw new Error(`Unexpected budget attribute ${key}`);
}

function parseJson({ body, label }: { body: string; label: string }): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`Invalid ${label}`);
  }
}

function requireRecord({
  value,
  label,
}: {
  value: unknown;
  label: string;
}): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`Invalid ${label}`);
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString({ value, label }: { value: unknown; label: string }) {
  if (typeof value !== "string" || !value) throw new Error(`Invalid ${label}`);
  return value;
}

function requireNumber({ value, label }: { value: unknown; label: string }) {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`Invalid ${label}`);
  return value;
}
