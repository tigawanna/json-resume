import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { AppConfig } from "@/utils/system";
import { AuthSplitShell } from "./-components/AuthSplitShell";
import { SignupComponent } from "./-components/SignupComponent";

const searchparams = z.object({
  returnTo: z.string().optional().catch("/"),
  callbackURL: z.string().optional(),
});
export const Route = createFileRoute("/auth/signup")({
  ssr: false,
  component: SignupPage,
  validateSearch: (search) => searchparams.parse(search),
  head: () => ({
    meta: [
      {
        title: `${AppConfig.name} | Sign up`,
        description: "Create an account to sync your JSON résumé across devices",
      },
    ],
  }),
});

function SignupPage() {
  return (
    <AuthSplitShell>
      <SignupComponent />
    </AuthSplitShell>
  );
}
