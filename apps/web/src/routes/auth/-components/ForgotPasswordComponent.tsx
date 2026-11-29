import { useAppForm } from "@/lib/tanstack/form";
import { formOptions } from "@tanstack/react-form";
import { Link } from "@tanstack/react-router";
import { MailCheck } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { useForgotPassword } from "../-hooks/use-password-reset";
import { AuthFormHeader } from "./AuthFormHeader";

const formOpts = formOptions({ defaultValues: { email: "" } });

export function ForgotPasswordComponent() {
  const mutation = useForgotPassword();
  const [submitted, setSubmitted] = useState(false);

  const form = useAppForm({
    ...formOpts,
    onSubmit: async ({ value }) => {
      try {
        await mutation.mutateAsync({ email: value.email });
        setSubmitted(true);
      } catch {
        // The mutation toast explains the failure.
      }
    },
  });

  return (
    <div>
      <AuthFormHeader
        eyebrow="Account recovery"
        title="Reset password"
        description="Enter your email and we'll send you a link to choose a new password."
      />

      {submitted ? (
        <div className="flex flex-col items-center gap-4 text-center" data-test="reset-sent">
          <MailCheck className="text-primary size-10" aria-hidden />
          <p className="text-muted-foreground text-sm">
            If an account exists for that email, a reset link is on its way. The link expires
            shortly, so use it soon.
          </p>
          <Link to="/auth" search={{ returnTo: "/" }} className="link link-primary font-semibold">
            Back to sign in
          </Link>
        </div>
      ) : (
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
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
              />
            )}
          </form.AppField>
          <form.AppForm>
            <form.SubmitButton label="Send reset link" className="w-full" size="lg" />
          </form.AppForm>
          <Link to="/auth" search={{ returnTo: "/" }} className="link link-primary text-sm">
            Back to sign in
          </Link>
        </form>
      )}
    </div>
  );
}
