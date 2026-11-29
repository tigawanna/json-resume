import { useAppForm } from "@/lib/tanstack/form";
import { formOptions } from "@tanstack/react-form";
import { Link } from "@tanstack/react-router";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { useSignup } from "../-hooks/use-signup";
import { AuthFormHeader } from "./AuthFormHeader";
import { OAuthButtons } from "./OAuthButtons";

const formOpts = formOptions({
  defaultValues: {
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    passwordConfirm: "",
  },
});

export function SignupComponent() {
  const [showPassword, setShowPassword] = useState(false);
  const { mutation, googleMutation, githubMutation, destination } = useSignup();

  const form = useAppForm({
    ...formOpts,
    onSubmit: ({ value }) => {
      mutation.mutate({
        name: `${value.firstName} ${value.lastName}`.trim(),
        email: value.email,
        password: value.password,
        passwordConfirm: value.passwordConfirm,
        image: undefined,
      });
    },
  });

  return (
    <div>
      <AuthFormHeader
        eyebrow="Get started"
        title="Create an account"
        description="Free to start. Your résumé stays here until you're ready to sync."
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
        <div className="grid gap-4 sm:grid-cols-2">
          <form.AppField
            name="firstName"
            validators={{ onChange: z.string().min(1, "First name is required") }}
          >
            {(field) => (
              <field.TextField label="First name" autoComplete="given-name" placeholder="Ada" />
            )}
          </form.AppField>
          <form.AppField
            name="lastName"
            validators={{ onChange: z.string().min(1, "Last name is required") }}
          >
            {(field) => (
              <field.TextField
                label="Last name"
                autoComplete="family-name"
                placeholder="Lovelace"
              />
            )}
          </form.AppField>
        </div>

        <form.AppField name="email" validators={{ onChange: z.email("Invalid email address") }}>
          {(field) => (
            <field.EmailField
              autoComplete="email"
              inputMode="email"
              placeholder="you@example.com"
            />
          )}
        </form.AppField>

        <div className="flex justify-end">
          <button
            type="button"
            data-test="toggle-signup-password-visibility"
            aria-pressed={showPassword}
            onClick={() => setShowPassword((value) => !value)}
            className="text-muted-foreground hover:text-primary inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
          >
            {showPassword ? (
              <EyeOff className="size-3.5" aria-hidden />
            ) : (
              <Eye className="size-3.5" aria-hidden />
            )}
            {showPassword ? "Hide passwords" : "Show passwords"}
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
              autoComplete="new-password"
              placeholder="At least 8 characters"
            />
          )}
        </form.AppField>

        <form.AppField
          name="passwordConfirm"
          validators={{
            onChange: ({ value, fieldApi }) => {
              if (value.length < 8) return "Password must be at least 8 characters";
              if (value !== fieldApi.form.state.values.password) return "Passwords don't match";
              return undefined;
            },
            onChangeListenTo: ["password"],
          }}
        >
          {(field) => (
            <field.PasswordField
              label="Confirm password"
              showPassword={showPassword}
              autoComplete="new-password"
              placeholder="Repeat your password"
            />
          )}
        </form.AppField>

        <form.AppForm>
          <form.SubmitButton label="Create an account" className="w-full" size="lg" />
        </form.AppForm>
      </form>

      <p className="text-muted-foreground mt-4 text-center text-xs leading-relaxed">
        By signing up, you agree to our{" "}
        <Link to="/privacy" className="link link-primary">
          Privacy policy
        </Link>{" "}
        and{" "}
        <Link to="/terms" className="link link-primary">
          Terms of service
        </Link>
        .
      </p>
      <p className="mt-6 text-center text-sm">
        <span className="text-muted-foreground">Already have an account? </span>
        <Link
          to="/auth"
          search={{ returnTo: destination }}
          className="link link-primary font-semibold"
        >
          Log in
        </Link>
      </p>
    </div>
  );
}
