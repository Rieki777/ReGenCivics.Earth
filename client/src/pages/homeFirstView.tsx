/**
 * The home page's frame and its signed-out first screen, shared by Home.tsx
 * and the server's first paint (server/_core/hub-first-paint.tsx, ADR-86).
 *
 * The server renders these same components for a visitor without a session,
 * so its copy and the app's first frame cannot drift apart. Anything this
 * module imports must load and render without a browser: no window, document
 * or storage at import or during render (effects are fine, the server never
 * runs them). server/hubFirstPaint.test.tsx renders it in Node to hold that.
 */
import type { ReactNode } from "react";
import { HeroPageLoader } from "@/components/HeroPageLoader";
import { PageWrapper } from "@/components/PageWrapper";
import PageBackground from "@/components/PageBackground";
import { SEO, pageSEO } from "@/components/SEO";
import { JsonLD, schemas } from "@/components/JsonLD";
import { BannerDisplay } from "@/components/BannerDisplay";
import { ImagePreloader } from "@/components/ImagePreloader";
import { ProgressiveOnboarding } from "@/components/ProgressiveOnboarding";

export const HOME_BG = "/images/backgrounds/home-desktop.webp?v=14";
export const HOME_BG_MOBILE = "/images/backgrounds/home-mobile.webp?v=14";
// The top of each painting (92 KB and 206 KB, against 747 KB and 1.77 MB),
// shown until the whole one arrives. Re-cut them if the paintings change.
export const HOME_BG_TOP = "/images/backgrounds/home-desktop-top.webp";
export const HOME_BG_MOBILE_TOP = "/images/backgrounds/home-mobile-top.webp";
const HERO_IMAGES = [HOME_BG, HOME_BG_MOBILE];

/** Everything around the home page's content: quote screen, wrapper, painting, SEO, banner. */
export function HomeFrame({ loading, children }: { loading: boolean; children: ReactNode }) {
  return (
    <HeroPageLoader images={HERO_IMAGES} dataLoading={loading}>
    <PageWrapper>
    <PageBackground
      backgroundImage={HOME_BG}
      mobileBackgroundImage={HOME_BG_MOBILE}
      blurPlaceholder={HOME_BG}
      mobileBlurPlaceholder={HOME_BG_MOBILE}
      topImage={HOME_BG_TOP}
      mobileTopImage={HOME_BG_MOBILE_TOP}
      overlayOpacity={0}
      theme="cosmos-forest"
      blendColor="18, 45, 28"
      scrollWithPage={true}
      backgroundFit="tile-vertical"
      glassOverlay={0.22}
      sectionOverlays={[
        { id: "hero", opacity: 0 },
        { id: "four-paths", opacity: 0 },
        { id: "scarcity", opacity: 0 },
        { id: "who-are-you", opacity: 0 },
        { id: "fund-game", opacity: 0 },
        { id: "newsletter", opacity: 0 },
      ]}
    >
      <SEO {...pageSEO.home} breadcrumbs={[{ name: "Home", url: "/" }]} />
      {/* Brand entity structured data for search (Organization + WebSite). */}
      <JsonLD data={schemas.organization()} />
      <JsonLD data={schemas.website()} />

      {/* Editable Banner */}
      <BannerDisplay bannerKey="main-banner" />
      {children}
    </PageBackground>
    </PageWrapper>
    </HeroPageLoader>
  );
}

/**
 * Progressive Onboarding: the 4-paths card selector. Shows to every
 * logged-out visitor (so first-time + returning both see the same
 * card-driven entry point) and to returning logged-in visitors who
 * haven't dismissed the onboarding. The full landing page is one tap away
 * via "View Full Landing Page" inside ProgressiveOnboarding.
 */
export function HomeWelcome({ onShowFullPage }: { onShowFullPage: () => void }) {
  return (
    <ImagePreloader>
      <div className="relative">
        <ProgressiveOnboarding onShowFullPage={onShowFullPage} />
      </div>
    </ImagePreloader>
  );
}
