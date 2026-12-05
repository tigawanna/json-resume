import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_dashboard/public-resumes/")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/public-resumes" });
  },
});
