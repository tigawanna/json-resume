import type { TViewerLoginPayload } from "@/data-access-layer/auth/viewer";
import { useAppForm } from "@/lib/tanstack/form";
import { formOptions } from "@tanstack/react-form";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Github } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { useSignin } from "../-hooks/use-signin";
import { AuthBrandPanel, AuthLocalKicker } from "./AuthBrandPanel";

interface SigninComponentProps {
  onBackToSessions?: () => void;
}

const formOpts = formOptions({
  defaultValues: {
    email: "",
    password: "",
  } satisfies TViewerLoginPayload,
});

export function SigninComponent({ onBackToSessions }: SigninComponentProps) {
  const [showPassword, setShowPassword] = useState(false);
  const { mutation, githubMutation, search } = useSignin();

  const form = useAppForm({
    ...formOpts,
    onSubmit: async ({ value }) => {
      mutation.mutate(value);
    },
  });

  return (
    <div className="flex h-full w-full items-center justify-evenly gap-2 p-5">
      <AuthBrandPanel
        kicker="This computer"
        caption="Your library stays here until you enable sync."
      />
      <form
        autoComplete="on"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();

          void form.handleSubmit();
        }}
        className="border-border/40 bg-card/30 flex h-full w-[90%] flex-col items-center justify-center gap-6 rounded-lg border p-[2%] shadow-sm md:w-[70%] lg:w-[40%]"
      >
        <div className="flex w-full flex-col items-center justify-center gap-4">
          {onBackToSessions && (
            <button
              type="button"
              onClick={onBackToSessions}
              className="text-muted-foreground hover:text-foreground flex items-center gap-1 self-start text-sm transition-colors"
            >
              <ArrowLeft className="size-4" />
              Back to accounts
            </button>
          )}
          <AuthLocalKicker label="This computer · local until sync" />
          <h1 className="text-foreground text-4xl font-bold">Sign in</h1>

          <form.AppField
            name="email"
            validators={{
              onChange: z.string().min(1, "Email is required"),
            }}
          >
            {(field) => (
              <field.TextField label="Email or username" name="username" autoComplete="username" />
            )}
          </form.AppField>

          <form.AppField
            name="password"
            validators={{
              onChange: z.string().min(8, "Password must be at least 8 characters"),
            }}
          >
            {(field) => (
              <field.PasswordField
                label="Password"
                showPassword={showPassword}
                autoComplete="current-password"
              />
            )}
          </form.AppField>

          <div className="w-full">
            <div className="flex w-full items-center justify-center gap-3">
              <label htmlFor="showPassword" className="text-sm">
                Show password
              </label>
              <input
                type="checkbox"
                id="showPassword"
                name="showPassword"
                autoComplete="off"
                className="checkbox-primary checkbox ring-primary ring-1"
                checked={showPassword}
                onChange={() => setShowPassword(!showPassword)}
              />
            </div>
          </div>
        </div>

        <form.AppForm>
          <form.SubmitButton label="Sign in to sync" className="w-full" />
        </form.AppForm>

        <div className="flex w-full items-center gap-3">
          <div className="via-border h-px flex-1 bg-linear-to-r from-transparent to-transparent" />
          <span className="text-muted-foreground text-xs font-medium">OR</span>
          <div className="via-border h-px flex-1 bg-linear-to-r from-transparent to-transparent" />
        </div>

        <button
          type="button"
          disabled={githubMutation.isPending || mutation.isPending}
          onClick={() => githubMutation.mutate()}
          className="btn bg-primary/20 text-foreground w-full gap-2"
        >
          <Github className="size-5" />
          <span className="font-semibold">Continue with GitHub</span>
        </button>

        <div className="flex w-full flex-col items-center justify-center gap-4">
          <div className="flex items-center justify-center gap-1 text-sm">
            <span className="text-muted-foreground">Don&apos;t have an account?</span>
            <Link to="/auth/signup" search={search} className="link link-primary font-semibold">
              Sign up to sync
            </Link>
          </div>
        </div>
      </form>
    </div>
  );
}
