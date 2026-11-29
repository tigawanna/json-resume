import { useAppForm } from "@/lib/tanstack/form";
import { formOptions } from "@tanstack/react-form";
import { Link } from "@tanstack/react-router";
import { Github } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { useSignup, type SignupUserPayload } from "../-hooks/use-signup";
import { AuthBrandPanel, AuthLocalKicker } from "./AuthBrandPanel";

const formOpts = formOptions({
  defaultValues: {
    name: "",
    email: "",
    password: "",
    passwordConfirm: "",
    image: undefined,
  } satisfies SignupUserPayload,
});

export function SignupComponent() {
  const [showPassword, setShowPassword] = useState(false);
  const { mutation, githubMutation, destination } = useSignup();

  const form = useAppForm({
    ...formOpts,
    onSubmit: async ({ value }) => {
      if (value.password !== value.passwordConfirm) {
        throw new Error("Passwords don't match");
      }
      try {
        await mutation.mutateAsync(value);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        toast.error("Something went wrong", { description: message, position: "top-center" });
      }
    },
  });

  return (
    <div className="flex h-full w-full items-center justify-evenly gap-2 p-5">
      <AuthBrandPanel
        kicker="This computer"
        caption="Create an account when you want the same library on other devices."
      />
      <form
        autoComplete="on"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();

          void form.handleSubmit();
        }}
        className="bg-card/40 border-border/50 flex h-full w-[90%] flex-col items-center justify-center gap-6 rounded-lg border p-[2%] shadow-sm md:w-[70%] lg:w-[40%]"
      >
        <div className="flex h-full w-full flex-col items-center justify-center gap-4">
          <AuthLocalKicker label="This computer · local until sync" />
          <h1 className="text-foreground text-4xl font-bold">Sign up</h1>

          <form.AppField
            name="name"
            validators={{
              onChange: z.string().min(1, "Name is required"),
            }}
          >
            {(field) => (
              <field.TextField label="Username" name="username" autoComplete="username" />
            )}
          </form.AppField>

          <form.AppField
            name="email"
            validators={{
              onChange: z.email("Invalid email address"),
            }}
          >
            {(field) => <field.EmailField autoComplete="section-signup email" inputMode="email" />}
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
                autoComplete="section-signup new-password"
              />
            )}
          </form.AppField>

          <form.AppField
            name="passwordConfirm"
            validators={{
              onChange: z.string().min(8, "Password must be at least 8 characters"),
              onChangeListenTo: ["password"],
            }}
          >
            {(field) => (
              <field.PasswordField
                label="Confirm password"
                showPassword={showPassword}
                autoComplete="section-signup new-password"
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
          <form.SubmitButton label="Create an account to sync" className="w-full" />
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

        <div className="flex items-center justify-center gap-1 text-sm">
          <span className="text-muted-foreground">Already have an account?</span>
          <Link
            to="/auth"
            search={{ returnTo: destination }}
            className="link link-primary font-semibold"
          >
            Sign in to sync
          </Link>
        </div>
      </form>
    </div>
  );
}
