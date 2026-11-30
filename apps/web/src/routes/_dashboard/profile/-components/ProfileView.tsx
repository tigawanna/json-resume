import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useViewer } from "@/data-access-layer/auth/viewer";
import { useAuth } from "@/services/auth/use-auth";
import { Link } from "@tanstack/react-router";
import { BadgeCheck, Calendar, LogOut, Mail, Settings, Sparkles } from "lucide-react";
import { ProfileGroup, ProfileRow, formatWhen } from "./ProfileFields";
import { ProfilePlanCard, profilePlan } from "./ProfilePlanCard";
import { SignedOutProfile } from "./SignedOutProfile";

export function ProfileView() {
  const { viewer, logoutMutation } = useViewer();
  const auth = useAuth();
  const user = viewer.user;
  if (!user) return <SignedOutProfile />;

  const plan = profilePlan({ auth, role: user.role });
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6" data-test="profile-page">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight">Account</h1>
          <p className="text-muted-foreground text-sm">Your profile, plan, and active session.</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit shrink-0"
          disabled={logoutMutation.isPending}
          onClick={() => logoutMutation.mutate()}
        >
          <LogOut className="size-4" />
          {logoutMutation.isPending ? "Signing out…" : "Log out"}
        </Button>
      </header>

      <section className="overflow-hidden rounded-xl bg-base-100 ring-1 ring-base-content/10">
        <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center">
          {user.image ? (
            <img
              src={user.image}
              alt=""
              className="size-16 shrink-0 rounded-full object-cover ring-2 ring-base-content/10"
            />
          ) : (
            <div
              aria-hidden
              className="bg-primary/10 text-primary flex size-16 shrink-0 items-center justify-center rounded-full text-xl font-semibold ring-2 ring-base-content/10"
            >
              {(user.name || user.email || "?").slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-semibold">{user.name || "—"}</h2>
              <Badge variant={plan === "Admin" ? "default" : "secondary"}>{plan}</Badge>
              {user.emailVerified ? (
                <Badge variant="outline" className="gap-1">
                  <BadgeCheck className="size-3" />
                  Verified
                </Badge>
              ) : (
                <Badge variant="outline">Unverified</Badge>
              )}
            </div>
            <p className="text-muted-foreground mt-0.5 truncate text-sm">{user.email}</p>
          </div>
          <Button asChild variant="outline" size="sm" className="w-fit shrink-0">
            <Link to="/settings">
              <Settings className="size-4" />
              Settings
            </Link>
          </Button>
        </div>
      </section>

      <div className="flex flex-col gap-4">
        <ProfileGroup icon={Sparkles} title="Account details">
          <ProfileRow
            icon={user.emailVerified ? BadgeCheck : Mail}
            label="Email"
            value={user.emailVerified ? "Verified" : "Not verified"}
          />
          <ProfileRow
            icon={Calendar}
            label="Joined"
            value={formatWhen({ value: user.createdAt })}
          />
        </ProfileGroup>
        <ProfilePlanCard auth={auth} plan={plan} />
      </div>
    </div>
  );
}
