import { CREDIT_POLICY } from "@/config/credits";
import { nextCreditsResetAt } from "@/data-access-layer/credits/credits-fallback";
import { clientEnv } from "@/lib/env/client-env";
import { classifyCreditsAccess } from "@/modules/credits/access";
import { authService } from "@/services/auth";
import { creditsControllerCheck } from "@/services/nest/client";

/** Fired when a creation is blocked, so the dashboard can show one shared dialog. */
export const OUT_OF_CREDITS_EVENT = "credits:out-of-credits";
export const PREMIUM_REQUIRED_EVENT = "credits:premium-required";

export type CreditAction = "create" | "clone" | "import" | "tailor";

export type CreditDenial = {
  action: CreditAction;
  available: number;
  resetsAt: string;
};

export type CreditGuardResult =
  | { ok: true }
  | ({ ok: false; reason: "insufficient" } & CreditDenial)
  | { ok: false; reason: "premium-required"; action: CreditAction };

/** Thrown by the shared write helpers so local data is not written at 0 credits. */
export class InsufficientCreditsClientError extends Error {
  readonly denial: CreditDenial;

  constructor({ denial }: { denial: CreditDenial }) {
    const resetDate = new Date(denial.resetsAt).toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
    });
    // AI tool handlers throw this; @tanstack/ai relays the message to the model.
    super(
      `You've used your ${CREDIT_POLICY.monthlyCredits} résumés this month. Credits reset on ${resetDate}. Editing existing résumés is free.`,
    );
    this.name = "InsufficientCreditsClientError";
    this.denial = denial;
  }
}

export function isCreditDenial(err: unknown): err is InsufficientCreditsClientError {
  return err instanceof InsufficientCreditsClientError;
}

export class PremiumRequiredCreditsClientError extends Error {
  readonly action: CreditAction;

  constructor({ action }: { action: CreditAction }) {
    super(
      "Premium is required for online résumé creation. Join the waitlist from Credits to activate promotional Pro access. Editing existing résumés is free.",
    );
    this.name = "PremiumRequiredCreditsClientError";
    this.action = action;
  }
}

export function isPremiumRequiredDenial(err: unknown): err is PremiumRequiredCreditsClientError {
  return err instanceof PremiumRequiredCreditsClientError;
}

export function dispatchOutOfCredits({ denial }: { denial: CreditDenial }): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OUT_OF_CREDITS_EVENT, { detail: denial }));
}

export function dispatchPremiumRequired({ action }: { action: CreditAction }): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PREMIUM_REQUIRED_EVENT, { detail: { action } }));
}

function creditsBypassed(): boolean {
  return clientEnv.VITE_CREDITS_ENABLED !== "true" || clientEnv.VITE_DESKTOP === "true";
}

/**
 * Pre-flight before a local résumé insert. Anonymous/loading sessions stay
 * local-only and never ping credits. Signed-in free accounts are denied;
 * premium accounts keep offline and RPC-failure fail-open behavior so the
 * server can record a spend or overdraft without losing local work.
 */
export async function ensureResumeCredit(input: {
  action: CreditAction;
  notify?: boolean;
}): Promise<CreditGuardResult> {
  if (creditsBypassed()) return { ok: true };
  const snapshot = authService.getSnapshot();
  const access = classifyCreditsAccess({ snapshot });
  if (access === "free") {
    if (input.notify !== false) dispatchPremiumRequired({ action: input.action });
    return { ok: false, reason: "premium-required", action: input.action };
  }
  if (access === "loading" || access === "anonymous") return { ok: true };
  // Fast claim check: no `creditsAvailable` claim means no credits and no RPC.
  if (!snapshot.claims.creditsAvailable) {
    const denial: CreditDenial = {
      action: input.action,
      available: 0,
      resetsAt: nextCreditsResetAt(),
    };
    if (input.notify !== false) dispatchOutOfCredits({ denial });
    return { ok: false, reason: "insufficient", ...denial };
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) return { ok: true };

  try {
    const { available, resetsAt } = await creditsControllerCheck({
      body: { action: input.action },
    });
    if (available >= CREDIT_POLICY.resumeCost) return { ok: true };

    const denial: CreditDenial = { action: input.action, available, resetsAt };
    if (input.notify !== false) dispatchOutOfCredits({ denial });
    return { ok: false, reason: "insufficient", ...denial };
  } catch {
    return { ok: true };
  }
}

/** Guard for shared write helpers: throws before any local insert on a denial. */
export async function requireResumeCredit(input: {
  action: CreditAction;
  notify?: boolean;
}): Promise<void> {
  const result = await ensureResumeCredit(input);
  if (!result.ok && result.reason === "premium-required") {
    throw new PremiumRequiredCreditsClientError({ action: result.action });
  }
  if (!result.ok) throw new InsufficientCreditsClientError({ denial: result });
}
