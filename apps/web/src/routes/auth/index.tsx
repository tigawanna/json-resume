import { returnToNavigate } from "@/services/auth/return-to";
import { AppConfig } from "@/utils/system";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { AuthSplitShell } from "./-components/AuthSplitShell";
import { SigninComponent } from "./-components/SigninComponent";

const searchparams = z.object({
  returnTo: z.string().default("/"),
  callbackURL: z.string().optional(),
});
export const Route = createFileRoute("/auth/")({
  ssr: false,
  component: SigninPage,
  validateSearch: (search) => searchparams.parse(search),
  async beforeLoad(ctx) {
    const viewer = ctx.context?.viewer;
    const returnTo = ctx.search?.returnTo ?? "/";
    if (viewer?.user) {
      throw redirect(returnToNavigate({ value: returnTo }));
    }
  },
  head: () => ({
    meta: [
      {
        title: `${AppConfig.name} | Sign in`,
        description: "Sign in to sync your JSON résumé across devices",
      },
    ],
  }),
});

function SigninPage() {
  return (
    <AuthSplitShell>
      <SigninComponent />
    </AuthSplitShell>
  );
}
