import { z } from "zod";

export const CLAIM_VERSION = 1;

const premiumClaim = z.object({
  source: z.enum(["waitlist", "purchase", "admin"]),
  tier: z.string().min(1).nullable(),
});

export const appClaims = z.object({
  entitlements: z.array(z.string()),
  premium: premiumClaim.nullable(),
  waitlist: z.boolean(),
  creditsAvailable: z.boolean(),
  claimVersion: z.number().int().positive(),
  appRole: z.string().nullable(),
});

export type AppClaims = z.infer<typeof appClaims>;
export type PremiumClaim = z.infer<typeof premiumClaim>;

export function hasPremiumClaim({ claims }: { claims: AppClaims }) {
  return claims.entitlements.includes("premium");
}

export function assertClaimsSize({ claims }: { claims: AppClaims }) {
  const bytes = Buffer.byteLength(JSON.stringify(claims), "utf8");
  if (bytes > 1_000) throw new Error(`Firebase custom claims exceed 1000 bytes (${bytes})`);
}
