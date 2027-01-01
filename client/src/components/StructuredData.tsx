/**
 * The site's structured data, as the app sees it: already there.
 *
 * The page the server sends carries it whole. client/index.html describes ReGen
 * Civics, its website, its main pages, the incubator and the home page's
 * questions, and the server puts a page's own entries beside them
 * (injectCrawlerContent in server/_core/vite.ts). So a reader that runs the app
 * and a reader that does not get the same entries, and this component leaves
 * every one of them as it finds it: it adds none and removes none.
 *
 * A page with something of its own to describe draws it with JsonLD
 * (client/src/components/JsonLD.tsx) and points at ReGen Civics by address.
 * A live series is described nowhere here: a session is an Event only while it
 * has a date and its series runs (client/src/pages/Schedule.tsx).
 *
 * The file and its place in App.tsx stay, because scripts/check-fund-claims.mjs
 * watches this file by name: anything about the cooperative that is ever put
 * here comes from shared/fund.ts. StructuredData.test.tsx holds the rest.
 */
export function StructuredData() {
  return null;
}

export default StructuredData;
