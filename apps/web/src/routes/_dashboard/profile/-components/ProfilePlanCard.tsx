import { clientEnv } from "@/lib/env/client-env";
import { classifyCreditsAccess, hasPremium } from "@/modules/credits/access";
import { AuthSnapshot } from "@/services/auth/types";
import { Link } from "@tanstack/react-router";
import { Coins, KeyRound, Layers3, Mailbox, Sparkles } from "lucide-react";
import { ProfileGroup, ProfileRow } from "./ProfileFields";
import { ProfileWaitlistInvite } from "./ProfileWaitlistInvite";

export function profilePlan({
  auth,
  role,
}: {
  auth: AuthSnapshot;
  role: string | null;
}): "Admin" | "Premium" | "Free" {
  if (auth.claims.appRole === "admin" || role === "admin") return "Admin";
  if (hasPremium({ snapshot: auth })) return "Premium";
  return "Free";
}

export function ProfilePlanCard({ auth, plan }: { auth: AuthSnapshot; plan: string }) {
  const premium = hasPremium({ snapshot: auth });
  const creditsState = readCreditsState({ auth });
  const canJoin =
    clientEnv.VITE_CREDITS_ENABLED === "true" &&
    auth.status === "authenticated" &&
    !premium &&
    !auth.claims.waitlist;

  return (
    <>
      <ProfileGroup icon={Sparkles} title="Plan & credits">
        <ProfileRow icon={Sparkles} label="Plan" value={plan} />
        <ProfileRow
          icon={KeyRound}
          label="Premium source"
          value={formatPremiumSource({ source: auth.claims.premium?.source ?? null })}
        />
        <ProfileRow icon={Layers3} label="Premium tier" value={auth.claims.premium?.tier ?? "—"} />
        <ProfileRow
          icon={Mailbox}
          label="Waitlist"
          value={waitlistLabel({ waitlisted: auth.claims.waitlist, premium })}
        />
        <ProfileRow
          icon={Coins}
          label="Credits"
          value={creditsState}
          action={
            clientEnv.VITE_CREDITS_ENABLED === "true" ? (
              <span className="ml-auto flex items-center gap-3 text-sm">
                <span className="text-muted-foreground">{creditsState}</span>
                <Link className="text-primary underline" to="/credits">
                  View →
                </Link>
              </span>
            ) : undefined
          }
        />
      </ProfileGroup>
      {canJoin ? <ProfileWaitlistInvite emailVerified={auth.user?.emailVerified === true} /> : null}
    </>
  );
}

function readCreditsState({ auth }: { auth: AuthSnapshot }): string {
  if (clientEnv.VITE_CREDITS_ENABLED !== "true") return "Not enabled";
  const access = classifyCreditsAccess({ snapshot: auth });
  if (access === "premium") return "Premium wallet available";
  if (access === "loading") return "Checking access";
  if (access === "anonymous") return "Sign in required";
  if (auth.claims.waitlist) return "Activation pending";
  return "Premium required";
}

function waitlistLabel({ waitlisted, premium }: { waitlisted: boolean; premium: boolean }): string {
  if (!waitlisted) return "Not joined";
  if (premium) return "Joined · Pro active";
  return "Joined · pending";
}

function formatPremiumSource({
  source,
}: {
  source: "waitlist" | "purchase" | "admin" | null;
}): string {
  if (source === "waitlist") return "Waitlist";
  if (source === "purchase") return "Purchase";
  if (source === "admin") return "Admin";
  return "—";
}
