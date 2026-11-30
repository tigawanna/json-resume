import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { Mail } from "lucide-react";

export function SignedOutProfile() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6" data-test="profile-page">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">Account</h1>
        <p className="text-muted-foreground text-sm">Your profile, plan, and active session.</p>
      </header>
      <section className="rounded-xl bg-base-100 px-6 py-12 text-center ring-1 ring-base-content/10">
        <span
          aria-hidden
          className="bg-primary/10 text-primary mx-auto grid size-12 place-items-center rounded-full"
        >
          <Mail className="size-5" />
        </span>
        <p className="mt-4 text-base font-semibold">Not signed in</p>
        <p className="text-muted-foreground mx-auto mt-1 max-w-sm text-sm">
          Sign in to see your account details, manage your plan, and sync across devices.
        </p>
        <Button asChild className="mt-5">
          <Link to="/auth" search={{ returnTo: "/profile" }}>
            Sign in
          </Link>
        </Button>
      </section>
    </div>
  );
}
