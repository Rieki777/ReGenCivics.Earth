/**
 * The picture behind the first words of a page, by the page's path.
 *
 * The server names it in the page's own head (server/_core/vite.ts), so the
 * browser asks for it along with the page. Found only once the app had run, it
 * came last: after 14 seconds on /ship, with a mid-range phone on a slow line
 * (2026-12-25). The page draws it with firstPicture(path), so the two can't
 * ask for different files.
 *
 * "/", /fund, /land, /play and /ally open on a painting instead, which
 * client/index.html asks for (PageBackground.tsx), and a blog post on its own
 * picture (scripts/prerender-blog.mjs).
 */
import { pictureSet, type Drawn } from "./pictureAddress";

// These stand behind words, under a dark tint, so on phones two thirds of the
// size they are drawn at looks the same and weighs half.
const FIRST_PICTURES: Record<string, { address: string; drawn: Drawn; signedOut?: true }> = {
  "/ship": { address: "/images/ship/ship-zion-redrock-hero.jpg", drawn: { phone: "520px", computer: "100vw" } },
  "/ship/galley": { address: "/images/ship/ship-galley-table.webp", drawn: { phone: "420px", computer: "100vw" } },
  "/ship/quest": { address: "/images/ship/ship-quest-banner.jpg", drawn: { phone: "520px", computer: "100vw" } },
  "/ship/theme": { address: "/images/ship/ship-sanctuary-of-love-hero.jpg", drawn: { phone: "520px", computer: "100vw" } },
  "/season2": { address: "/season2/hero.jpg", drawn: { phone: "640px", computer: "100vw" } },
  "/custom-games": { address: "/season2/hero.jpg", drawn: { phone: "640px", computer: "100vw" } },
  // Members see the form there, without a picture.
  "/apply": { address: "/season2/your-team.webp", drawn: { phone: "640px", computer: "100vw" }, signedOut: true },
  "/team": { address: "https://assets.regencivics.earth/PPEoXqTcNBKerkDe.jpg", drawn: { phone: "420px", computer: "100vw" } },
  "/schedule": { address: "https://assets.regencivics.earth/MnRHvgPyBDbKYbay.jpg", drawn: { phone: "400px", computer: "100vw" } },
};

/** A blog post's own picture, behind its title. */
export const POST_PICTURE_DRAWN: Drawn = { phone: "560px", computer: "100vw" };

export const FIRST_PICTURE_PATHS = Object.keys(FIRST_PICTURES);

/** Spread on the <img>: the picture at every width, asked for at once and before the rest. */
export function firstPicture(path: string) {
  const first = FIRST_PICTURES[path];
  if (!first) throw new Error(`No first picture for ${path}`);
  return { ...pictureSet(first.address, first.drawn), loading: "eager", fetchPriority: "high", decoding: "async" } as const;
}

const attribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The line in the head that asks for a picture. The browser picks the same file from it as the <img> would. */
export function askForPicture({ src, srcSet, sizes }: { src: string; srcSet?: string; sizes?: string }): string {
  const set = srcSet && sizes ? ` imagesrcset="${attribute(srcSet)}" imagesizes="${attribute(sizes)}"` : "";
  // No fetchpriority: before the app has run there is nothing to put the
  // picture in, so the app's own files go first and this fills the gaps.
  return `<link rel="preload" as="image" href="${attribute(src)}"${set} />`;
}

/** The same for a page, or nothing for a page that doesn't open on one. */
export function firstPictureTag(path: string, { signedIn = false } = {}): string {
  const first = Object.hasOwn(FIRST_PICTURES, path) ? FIRST_PICTURES[path] : undefined;
  return first && !(first.signedOut && signedIn) ? askForPicture(firstPicture(path)) : "";
}
