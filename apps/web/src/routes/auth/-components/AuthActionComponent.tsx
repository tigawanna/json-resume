import { useAppForm } from "@/lib/tanstack/form";
import { unwrapUnknownError } from "@/utils/errors";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, MailWarning } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import {
  useApplyEmailVerification,
  useSendEmailVerification,
} from "../-hooks/use-email-verification";
import { useConfirmPasswordReset } from "../-hooks/use-password-reset";
import { AuthFormHeader } from "./AuthFormHeader";

interface AuthActionComponentProps {
  mode: "resetPassword" | "verifyEmail";
  oobCode: string;
  returnTo: string;
}

export function AuthActionComponent({ mode, oobCode, returnTo }: AuthActionComponentProps) {
  return (
    <div>
      <AuthFormHeader
        eyebrow="Email action"
        title={mode === "verifyEmail" ? "Verify your email" : "Choose a new password"}
        description="Finish the email action, then come back to your résumé."
      />
      {mode === "verifyEmail" ? (
        <VerifyEmailPanel oobCode={oobCode} returnTo={returnTo} />
      ) : (
        <ResetPasswordPanel oobCode={oobCode} />
      )}
    </div>
  );
}

function ResetPasswordPanel({ oobCode }: { oobCode: string }) {
  const mutation = useConfirmPasswordReset();
  const [done, setDone] = useState(false);

  const form = useAppForm({
    defaultValues: { newPassword: "", confirmPassword: "" },
    onSubmit: async ({ value }) => {
      if (value.newPassword !== value.confirmPassword) {
        toast.error("Passwords don't match");
        return;
      }
      try {
        await mutation.mutateAsync({ oobCode, newPassword: value.newPassword });
        setDone(true);
      } catch {
        // The mutation toast explains the failure.
      }
    },
  });

  if (done) {
    return (
      <div className="flex flex-col items-center gap-4 text-center" data-test="password-reset-done">
        <CheckCircle2 className="text-primary size-10" aria-hidden />
        <h1 className="text-foreground text-3xl font-bold">Password updated</h1>
        <Link to="/auth" search={{ returnTo: "/" }} className="link link-primary font-semibold">
          Sign in with your new password
        </Link>
      </div>
    );
  }

  return (
    <form
      autoComplete="on"
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void form.handleSubmit();
      }}
      className="flex flex-col gap-5"
    >
      <form.AppField
        name="newPassword"
        validators={{ onChange: z.string().min(8, "Password must be at least 8 characters") }}
      >
        {(field) => (
          <field.PasswordField
            label="New password"
            autoComplete="new-password"
            showPassword={false}
          />
        )}
      </form.AppField>
      <form.AppField
        name="confirmPassword"
        validators={{
          onChange: z.string().min(8, "Password must be at least 8 characters"),
          onChangeListenTo: ["newPassword"],
        }}
      >
        {(field) => (
          <field.PasswordField
            label="Confirm password"
            autoComplete="new-password"
            showPassword={false}
          />
        )}
      </form.AppField>
      <form.AppForm>
        <form.SubmitButton label="Update password" className="w-full" />
      </form.AppForm>
    </form>
  );
}

function VerifyEmailPanel({ oobCode, returnTo }: { oobCode: string; returnTo: string }) {
  const verification = useApplyEmailVerification();
  const resend = useSendEmailVerification();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    verification.mutate({ oobCode });
  }, [oobCode, verification]);

  if (verification.isSuccess) {
    return (
      <div className="flex flex-col items-center gap-4 text-center" data-test="email-verified">
        <CheckCircle2 className="text-primary size-10" aria-hidden />
        <h1 className="text-foreground text-3xl font-bold">Email verified</h1>
        <Link to={returnTo} className="link link-primary font-semibold">
          Continue to the dashboard
        </Link>
      </div>
    );
  }

  if (verification.isError) {
    return (
      <div className="flex flex-col items-center gap-4 text-center" data-test="email-verify-error">
        <MailWarning className="text-destructive size-10" aria-hidden />
        <h1 className="text-foreground text-3xl font-bold">Verification failed</h1>
        <p className="text-muted-foreground text-sm">
          {unwrapUnknownError(verification.error).message}
        </p>
        <button
          type="button"
          className="btn btn-primary"
          disabled={resend.isPending}
          data-test="resend-verification"
          onClick={() => resend.mutate()}
        >
          Send a new verification email
        </button>
      </div>
    );
  }

  return <p className="text-muted-foreground text-sm">Verifying your email…</p>;
}
