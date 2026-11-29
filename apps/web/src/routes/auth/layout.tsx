import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/auth")({
  component: AuthLayout,
  ssr: false,
});

function AuthLayout() {
  return (
    <div className="bg-base-100 min-h-screen w-full">
      <Outlet />
    </div>
  );
}
