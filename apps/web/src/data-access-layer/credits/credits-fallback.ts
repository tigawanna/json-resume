import { CREDIT_POLICY } from "@/config/credits";
import type { CreditLedgerPageDto, CreditsResponseDto } from "@/services/nest/generated/models";

export function nextCreditsResetAt({ now = new Date() }: { now?: Date } = {}): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
}

function currentPeriodKey({ now = new Date() }: { now?: Date } = {}): string {
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${now.getUTCFullYear()}-${month}`;
}

/**
 * Silent zero-credit response. A Nest outage or an ineligible Firebase session
 * means "no credits" for the UI, never a toast or a crashed route.
 */
export function unavailableWallet(): CreditsResponseDto {
  return {
    monthly: 0,
    bonus: 0,
    available: 0,
    monthlyPeriodKey: null,
    resetsAt: nextCreditsResetAt(),
    waitlistJoined: false,
    policy: {
      monthlyCredits: CREDIT_POLICY.monthlyCredits,
      resumeCost: CREDIT_POLICY.resumeCost,
      requireWaitlist: CREDIT_POLICY.requireWaitlist,
    },
  };
}

export function unavailableLedger({
  page,
  perPage,
}: {
  page: number;
  perPage: number;
}): CreditLedgerPageDto {
  return {
    items: [],
    pagination: { page, perPage, total: 0, totalPages: 1 },
    periodKey: currentPeriodKey(),
  };
}
