import type { TViewerLoginPayload } from "@/data-access-layer/auth/viewer";
import { useAppForm } from "@/lib/tanstack/form";
import { formOptions } from "@tanstack/react-form";
import { Link } from "@tanstack/react-router";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { useSignin } from "../-hooks/use-signin";
import { AuthFormHeader } from "./AuthFormHeader";
import { OAuthButtons } from "./OAuthButtons";

const formOpts = formOptions({
  defaultValues: {
    email: "",
    password: "",
  } satisfies TViewerLoginPayload,
});

export function SigninComponent() {
  const [showPassword, setShowPassword] = useState(false);
  const { mutation, googleMutation, githubMutation, search } = useSignin();

  const form = useAppForm({
    ...formOpts,
    onSubmit: ({ value }) => {
      mutation.mutate(value);
    },
  });

  return (
    <div>
      <AuthFormHeader
        eyebrow="Welcome back"
        title="Sign in"
        description="Pick up right where you left off. Your library is waiting."
      />

      <OAuthButtons
        pending={mutation.isPending || googleMutation.isPending || githubMutation.isPending}
        onGoogle={() => googleMutation.mutate()}
        onGithub={() => githubMutation.mutate()}
      />

      <div className="text-muted-foreground my-6 flex items-center gap-3 text-xs">
        <span className="bg-border h-px flex-1" />
        or
        <span className="bg-border h-px flex-1" />
      </div>

      <form
        autoComplete="on"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
        className="flex flex-col gap-5"
      >
        <form.AppField name="email" validators={{ onChange: z.email("Invalid email address") }}>
          {(field) => (
            <field.EmailField
              autoComplete="username"
              inputMode="email"
              placeholder="you@example.com"
            />
          )}
        </form.AppField>

        <div>
          <div className="flex justify-end">
            <button
              type="button"
              data-test="toggle-signin-password-visibility"
              aria-pressed={showPassword}
              onClick={() => setShowPassword((value) => !value)}
              className="text-muted-foreground hover:text-primary inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
            >
              {showPassword ? (
                <EyeOff className="size-3.5" aria-hidden />
              ) : (
                <Eye className="size-3.5" aria-hidden />
              )}
              {showPassword ? "Hide password" : "Show password"}
            </button>
          </div>
          <form.AppField
            name="password"
            validators={{ onChange: z.string().min(8, "Password must be at least 8 characters") }}
          >
            {(field) => (
              <field.PasswordField
                label="Password"
                showPassword={showPassword}
                autoComplete="current-password"
                placeholder="Your password"
              />
            )}
          </form.AppField>
        </div>

        <div className="flex justify-end">
          <Link
            to="/auth/forgot-password"
            search={search}
            data-test="forgot-password-link"
            className="link link-primary text-sm"
          >
            Forgot password?
          </Link>
        </div>

        <form.AppForm>
          <form.SubmitButton label="Sign in" className="w-full" size="lg" />
        </form.AppForm>
      </form>

      <p className="mt-6 text-center text-sm">
        <span className="text-muted-foreground">Don&apos;t have an account? </span>
        <Link to="/auth/signup" search={search} className="link link-primary font-semibold">
          Sign up
        </Link>
      </p>
    </div>
  );
}
