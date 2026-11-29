import { AppConfig } from "@/utils/system";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { AuthSplitShell } from "./-components/AuthSplitShell";
import { ForgotPasswordComponent } from "./-components/ForgotPasswordComponent";

const searchparams = z.object({
  returnTo: z.string().optional(),
  callbackURL: z.string().optional(),
});

export const Route = createFileRoute("/auth/forgot-password")({
  ssr: false,
  component: ForgotPasswordPage,
  validateSearch: (search) => searchparams.parse(search),
  head: () => ({
    meta: [
      {
        title: `${AppConfig.name} | Reset password`,
        description: "Send a password reset link to your email",
      },
    ],
  }),
});

function ForgotPasswordPage() {
  return (
    <AuthSplitShell>
      <ForgotPasswordComponent />
    </AuthSplitShell>
  );
}
