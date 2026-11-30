import { DashboardSidebarUser } from "./DashboardSidebarUser";
import { DashboardTheme } from "./DashboardTheme";
import { useSidebar } from "@/components/ui/sidebar";
import { clientEnv } from "@/lib/env/client-env";
import { openConsentSettings } from "@/modules/analytics/consent";
import { Link } from "@tanstack/react-router";

export function DashboardSidebarFooter() {
  const { state, isMobile } = useSidebar();
  const showDev = import.meta.env.DEV && (state === "expanded" || isMobile);

  return (
    <>
      {showDev ? (
        <div className="hidden px-2 md:block">
          <select
            className="select select-bordered select-sm max-w-full"
            onChange={(e) => {
              document.documentElement.dataset.style = e.target.value;
            }}
          >
            <option value="default">Default</option>
            <option value="vertical">Vertical</option>
            <option value="wipe">Wipe</option>
            <option value="angled">Angled</option>
            <option value="flip">Flip</option>
            <option value="slides">Slides</option>
          </select>
        </div>
      ) : null}
      <DashboardTheme />
      <nav
        aria-label="Legal"
        className="flex flex-wrap gap-x-3 px-2 font-mono text-[11px] text-muted-foreground group-data-[collapsible=icon]:hidden"
      >
        <Link to="/privacy" className="transition-colors hover:text-base-content">
          Privacy
        </Link>
        <Link to="/terms" className="transition-colors hover:text-base-content">
          Terms
        </Link>
        {clientEnv.VITE_FIREBASE_ANALYTICS_ENABLED === "true" ? (
          <button
            type="button"
            onClick={openConsentSettings}
            className="transition-colors hover:text-base-content"
          >
            Cookies
          </button>
        ) : null}
      </nav>
      <DashboardSidebarUser />
    </>
  );
}
