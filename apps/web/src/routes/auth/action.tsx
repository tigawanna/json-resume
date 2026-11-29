import { sanitizeReturnTo } from "@/services/auth/return-to";
import { AppConfig } from "@/utils/system";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { AuthActionComponent } from "./-components/AuthActionComponent";
import { AuthSplitShell } from "./-components/AuthSplitShell";

const searchparams = z.object({
  mode: z.enum(["resetPassword", "verifyEmail"]),
  oobCode: z.string().min(1),
  returnTo: z.string().optional(),
});

export const Route = createFileRoute("/auth/action")({
  ssr: false,
  component: AuthActionPage,
  validateSearch: (search) => searchparams.parse(search),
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
