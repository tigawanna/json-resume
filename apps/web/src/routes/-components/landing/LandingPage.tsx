import { LandingContext } from "./LandingContext";
import { LandingFaq } from "./LandingFaq";
import { LandingFinalCta } from "./LandingFinalCta";
import { LandingFooter } from "./LandingFooter";
import { LandingGraph } from "./LandingGraph";
import { LandingGovern } from "./LandingGovern";
import { LandingHero } from "./LandingHero";
import { LandingNavbar } from "./LandingNavbar";
import { LandingPricing } from "./LandingPricing";
import { LandingProblem } from "./LandingProblem";
import { LandingWorkbench } from "./LandingWorkbench";

export function LandingPage() {
  return (
    <div data-test="landing-page" className="landing min-h-dvh bg-base-100">
      <LandingNavbar />
      <main>
        <LandingHero />
        <LandingProblem />
        <LandingGraph />
        <LandingContext />
        <LandingWorkbench />
        <LandingGovern />
        <LandingPricing />
        <LandingFaq />
        <LandingFinalCta />
      </main>
      <LandingFooter />
    </div>
  );
}
