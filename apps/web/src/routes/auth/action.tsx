import { sanitizeReturnTo } from "@/services/auth/return-to";
import { AppConfig } from "@/utils/system";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AuthActionComponent } from "./-components/AuthActionComponent";
import { AuthFormHeader } from "./-components/AuthFormHeader";
import { AuthSplitShell } from "./-components/AuthSplitShell";
import { authActionSearchSchema } from "./-utils/auth-action-search";

export const Route = createFileRoute("/auth/action")({
  ssr: false,
  component: AuthActionPage,
  validateSearch: (search) => authActionSearchSchema.parse(search),
  head: () => ({
    meta: [
      {
        title: `${AppConfig.name} | Email action`,
        description: "Complete your password reset or email verification",
      },
    ],
  }),
});

function AuthActionPage() {
  const { mode, oobCode, returnTo } = Route.useSearch();

  if (!mode || !oobCode) {
    return (
      <AuthSplitShell>
        <AuthFormHeader
          title="This link can't be used"
          description="The email action link is missing or invalid. Request a fresh link to continue."
        />
        <div className="flex flex-wrap justify-center gap-3">
          <Link to="/auth/forgot-password" className="btn btn-primary">
            Request a new reset link
          </Link>
          <Link to="/auth" search={{ returnTo: "/" }} className="btn btn-ghost">
            Back to sign in
          </Link>
        </div>
      </AuthSplitShell>
    );
  }

  return (
    <AuthSplitShell>
      <AuthActionComponent
        mode={mode}
        oobCode={oobCode}
        returnTo={sanitizeReturnTo({ value: returnTo })}
      />
    </AuthSplitShell>
  );
}
