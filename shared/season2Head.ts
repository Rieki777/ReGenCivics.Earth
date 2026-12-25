/**
 * The head of /season2: the title and the description the page sets once it
 * has loaded (client/src/pages/Season2.tsx), which the server serves with the
 * page's words (server/_core/crawler-season.ts). Typed once, so the tab and a
 * search result read the same before and after the page loads.
 *
 * The description is the page's opening two sentences. It says nothing about
 * the cooperative: every sentence about the cooperative comes from
 * shared/fund.ts.
 */
export const SEASON2_HEAD = {
  /** The page's title. The site's name is added where a title is shown (client/src/components/SEO.tsx). */
  title: "Season Two: Show Us Your Play in the Infinite Game",
  description:
    "Season Two selects thirteen regenerative land projects across every stage, scale, and approach. We build your models together, then launch the whole cohort, with every community project that's ready, into one shared crowdpooling campaign.",
} as const;

/** The title as a browser tab and a search result show it. */
export const SEASON2_FULL_TITLE = `${SEASON2_HEAD.title} | ReGen Civics`;
