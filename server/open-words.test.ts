/**
 * Blog posts, forum posts and /village-os with their words in the page itself
 * (ADR-106), read over HTTP through the page handler (serveStatic in
 * server/_core/vite.ts).
 *
 * The shell is the site's own client/index.html and the posts' files are the
 * ones scripts/prerender-blog.mjs writes, so this needs no build. The forum is
 * a handful of posts below. That the words are the page's own is held by
 * BlogPost, CommunityPost and VillageOs.words.test.tsx in client/src/pages,
 * and what a browser draws by scripts/check-page-words.mjs.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { get as httpGet, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/mysql-proxy";
// @ts-expect-error jsdom carries no types here
import { JSDOM } from "jsdom";
import { COOKIE_NAME } from "@shared/const";
import { VILLAGE_OS_HEAD } from "@shared/villageOsOffer";
import { blogPosts } from "../client/src/data/blogPosts";

type Post = { title: string; content: string; hidden?: boolean; replies?: { content: string; hidden?: boolean }[] };
const NONCE = "nonce-of-this-request";
/** What a template, a replacement or a parser could take for its own. */
const SAID = `{{NONCE}} {{{NONCE}}} $' $& $\` "quoted" & done`;
const forum = vi.hoisted(() => ({
  posts: {} as Record<number, unknown>,
  /** How long the forum's database takes, and whether it answers at all. */
  takes: 0,
  gone: false,
  /** Posts whose words were saved on the page. */
  edited: [] as string[],
  editsFail: false,
  /** How often a post was read for its words. */
  read: 0,
}));
const posts = forum.posts as Record<number, Post>;

vi.mock("./db", async (importOriginal) => {
  const visible = (id: number) => {
    const post = posts[id];
    return post && !post.hidden ? post : undefined;
  };
  return {
    ...(await importOriginal<typeof import("./db")>()),
    // What the forum's own functions give for a visitor who is no admin.
    getForumPostSnapshot: async (id: number) => {
      forum.read += 1;
      // Read as it stands now, and answered later.
      const post = visible(id);
      await new Promise((done) => setTimeout(done, forum.takes));
      if (forum.gone) throw Object.assign(new Error("gone"), { code: "ECONNRESET" });
      return post ? { id, title: post.title, content: post.content, authorId: 1, categoryId: 1, createdAt: new Date(0) } : null;
    },
    listForumReplies: async (id: number) =>
      (posts[id]?.replies ?? []).map((r, i) => ({ ...r, id: id * 1_000 + i, postId: id, authorId: 2, createdAt: new Date(0) })).filter((r) => !r.hidden),
    // What the forum's own buttons change.
    isUserBanned: async () => false,
    isForumModerator: async () => false,
    getForumPost: async (id: number) => (posts[id] ? { id, authorId: 1 } : null),
    getForumReply: async (id: number) => ({ id, postId: Math.floor(id / 1_000), authorId: 2 }),
    setForumHidden: async (target: "post" | "reply", id: number, hidden: boolean) => {
      const at = target === "post" ? posts[id]! : posts[Math.floor(id / 1_000)]!.replies![id % 1_000]!;
      at.hidden = hidden;
    },
    updateForumPost: async (id: number, data: { title: string; content: string }) => void Object.assign(posts[id]!, data),
    deleteForumPost: async (id: number) => void delete posts[id],
    deleteForumReply: async (id: number) => void posts[Math.floor(id / 1_000)]!.replies!.splice(id % 1_000, 1),
    getUsersByIds: async () => ({ 1: { id: 1, name: "Ana Ribeiro" }, 2: { id: 2, name: "Kai Moana" } }),
    listForumCategories: async () => [{ id: 1, name: "General", slug: "general" }],
    // The real questions, answered at the driver's edge.
    getDb: async () =>
      drizzle(async (sql, params) => {
        if (/ from `blogEdits`$/.test(sql)) {
          if (forum.editsFail) throw Object.assign(new Error("gone"), { code: "ECONNRESET" });
          return { rows: forum.edited.map((slug) => [slug]) };
        }
        // United Planet's edited words, which every server reads as it starts.
        if (sql.includes("`up_word_versions`")) return { rows: [] };
        if (!/ from `forumPosts` where /.test(sql) || forum.gone) throw new Error(`no such question here: ${sql}`);
        const post = posts[Number(params[0])];
        return { rows: post ? [[Number(params[0]), post.hidden ? 1 : 0]] : [] };
      }),
  };
});
import { serveStatic } from "./_core/vite";
import { MARKS_DRAWN } from "../client/src/utils/forumText";
import { blogPostWords } from "./_core/blog-words";
import { getForumPostContent } from "./_core/crawler-content";
import { keepBraces } from "./_core/page-words";
import { forgetEditedPosts } from "./lib/editedPosts";
import { forumRouter, moderationRouter } from "./routes/forum";
// @ts-expect-error plain .mjs module, typed loosely on purpose
import { buildPostHtml, loadPosts } from "../scripts/prerender-blog.mjs";
// @ts-expect-error plain .mjs module, typed loosely on purpose
import { checkPage, measurePage } from "../scripts/llm-audit/lib.mjs";

const ROOT = path.resolve(__dirname, "..");
const SITE = "https://regencivics.earth";
const GPTBOT = { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)" };
const CHROME = {
  "sec-fetch-mode": "navigate",
  "sec-fetch-dest": "document",
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36",
};
const SESSION = { ...CHROME, cookie: `${COOKIE_NAME}=someone` };
const BLOG = blogPosts.map((post) => `/blog/${post.slug}`);

let server: Server;
let port = 0;
let buildDir = "";
/** A post's file as it goes out: with this request's nonce, also on the app's own script. */
const fileOf = (address: string) =>
  fs.readFileSync(path.join(buildDir, address, "index.html"), "utf8").replaceAll("{{NONCE}}", NONCE).replace('<script type="module"', `<script nonce="${NONCE}" type="module"`);

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("PAGE_WORDS", "");
  buildDir = fs.mkdtempSync(path.join(os.tmpdir(), "open-words-"));
  const shell = fs.readFileSync(path.join(ROOT, "client/index.html"), "utf8");
  fs.writeFileSync(path.join(buildDir, "index.html"), shell);
  for (const post of await loadPosts()) {
    fs.mkdirSync(path.join(buildDir, "blog", post.slug), { recursive: true });
    fs.writeFileSync(path.join(buildDir, "blog", post.slug, "index.html"), buildPostHtml(shell, post));
  }
  const app = express();
  app.use((_req, res, next) => {
    res.locals.nonce = NONCE;
    next();
  });
  serveStatic(app, buildDir);
  await new Promise<void>((done) => {
    server = app.listen(0, "127.0.0.1", () => done());
  });
  port = (server.address() as AddressInfo).port;
}, 60_000);

/** A number for each post made here, so nothing held of one reaches another. */
let n = 100;
const made = (post: Post): string => {
  posts[(n += 1)] = post;
  return `/community/post/${n}`;
};

beforeEach(() => {
  Object.assign(forum, { takes: 0, gone: false, edited: [], editsFail: false, read: 0 });
  forgetEditedPosts();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.stubEnv("PAGE_WORDS", "");
  vi.restoreAllMocks();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  if (server) await new Promise<void>((done) => server.close(() => done()));
  if (buildDir) fs.rmSync(buildDir, { recursive: true, force: true });
});

function get(pathname: string, headers: Record<string, string> = GPTBOT): Promise<{ status: number; body: string; ms: number }> {
  const from = performance.now();
  return new Promise((done, fail) => {
    httpGet({ host: "127.0.0.1", port, path: pathname, agent: false, headers: { host: "regencivics.earth", ...headers } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => {
        body += chunk;
      });
      res.on("end", () => done({ status: res.statusCode ?? 0, body, ms: performance.now() - from }));
    }).on("error", fail);
  });
}
async function getOff(pathname: string, headers?: Record<string, string>) {
  vi.stubEnv("PAGE_WORDS", "off");
  const answer = await get(pathname, headers);
  vi.stubEnv("PAGE_WORDS", "");
  return answer;
}

const count = (text: string, part: string) => text.split(part).length - 1;
const inTheOpen = (html: string) => html.includes("words-wait");
/** From the block's first byte to the app's root. */
const blockOf = (html: string) => html.slice(html.indexOf("<style>#__crawler_content__"), html.indexOf('<div id="root">'));
const { limits } = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/llm-audit/facts.json"), "utf8"));
/** The daily audit's own reading of one page: the characters it counts as the page's, and what it finds. */
const audit = (address: string, html: string): { own: number; found: string[] } => {
  const measure = measurePage(html, SITE + address);
  return {
    own: measure.chars.own,
    found: checkPage({ url: SITE + address, isHome: false, noIndex: false, mayBePrivate: false, measure }, null, limits).map((f: { check: string }) => f.check),
  };
};

const PLAIN: Post = {
  title: "Seed swap this spring",
  content: `We gather **seeds** from every bed. Bring what you saved and take what you need.\n\n- squash\n- beans\n\nMore at https://example.org/swap. ${"The tables stand by the barn from ten until the last jar has a home. ".repeat(3)}`,
  replies: [{ content: "We'll bring beans." }, { content: "A reply that was hidden.", hidden: true }],
};

describe("who gets the words in the open", () => {
  it("the nineteen blog posts, /village-os and a thread: in the page itself, as the daily audit counts them", async () => {
    expect(BLOG).toHaveLength(19);
    for (const address of [...BLOG, "/village-os", made(PLAIN)]) {
      const [bot, off] = [await get(address), await getOff(address)];
      expect(bot.status, address).toBe(200);
      expect(audit(address, bot.body).found, address).toEqual([]);
      expect(audit(address, bot.body).own, address).toBeGreaterThan(300);
      // The wrapping fails the same check, so the check can fail.
      expect(audit(address, off.body), address).toEqual({ own: 0, found: ["hidden-words"] });
    }
  });

  it("GPTBot and Chrome the same block, once, in front of the app's root", async () => {
    for (const address of [BLOG[0]!, BLOG[5]!, "/village-os", made(PLAIN)]) {
      const [bot, chrome] = [(await get(address, GPTBOT)).body, (await get(address, CHROME)).body];
      expect(blockOf(bot).length, address).toBeGreaterThan(1_000);
      expect(blockOf(chrome), address).toBe(blockOf(bot));
      for (const html of [bot, chrome]) {
        expect(count(html, 'id="__crawler_content__"'), address).toBe(1);
        expect(html, address).not.toContain("__prerendered_blog_post__");
        expect(count(html, "<h1>"), address).toBe(1);
        expect(html, address).toContain(`<script nonce="${NONCE}">document.documentElement.classList.add("words-wait")</script>`);
        expect(html, address).not.toContain("{{NONCE}}");
      }
    }
  });

  it("somebody signed in gets the wrapping, and so does everybody with PAGE_WORDS=off", async () => {
    for (const address of ["/village-os", made(PLAIN)]) {
      const words = (await get(address)).body.match(/<div id="__crawler_content__">([\s\S]*?)<\/div>/)![1]!;
      for (const { body } of [await get(address, SESSION), await get(address, { ...GPTBOT, cookie: SESSION.cookie }), await getOff(address), await getOff(address, CHROME)]) {
        expect(inTheOpen(body), address).toBe(false);
        expect(body, address).toContain(`<noscript>${words}</noscript>`);
      }
    }
    for (const address of BLOG) {
      const file = fileOf(address);
      expect(inTheOpen(file)).toBe(false);
      expect((await get(address, { ...GPTBOT, cookie: SESSION.cookie })).body, address).toBe(file);
      expect((await getOff(address)).body, address).toBe(file);
    }
  });
});

describe("a blog post", () => {
  it("carries its own words and nothing else of the file's two copies", async () => {
    for (const post of blogPosts) {
      const { body } = await get(`/blog/${post.slug}`);
      expect(body, post.slug).toContain(`<div id="__crawler_content__">${keepBraces(blogPostWords(post.slug)!)}</div><div id="root">`);
      // The head, the structured data and the app's own part are the file's.
      const file = fileOf(`/blog/${post.slug}`);
      const from = file.search(/<noscript>\s*<article>/);
      expect(body.startsWith(file.slice(0, from)), post.slug).toBe(true);
      expect(body.endsWith(file.slice(file.indexOf('<div id="root">'))), post.slug).toBe(true);
    }
  });

  it("keeps its file while it shows words saved on the page, and while nobody knows whether it does", async () => {
    const [saved, other] = [BLOG[0]!, BLOG[1]!];
    forum.edited = [saved.replace("/blog/", "")];
    for (const headers of [GPTBOT, CHROME]) {
      // The app asks a browser for more than a reader, so the file is held to GPTBot's answer alone.
      if (headers === GPTBOT) expect((await get(saved, headers)).body).toBe(fileOf(saved));
      expect(inTheOpen((await get(saved, headers)).body)).toBe(false);
      expect(inTheOpen((await get(other, headers)).body)).toBe(true);
    }
    forgetEditedPosts();
    forum.editsFail = true;
    expect((await get(other)).body).toBe(fileOf(other));
  });

  it("is asked about once for the whole blog, and again after five minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      expect(inTheOpen((await get(BLOG[1]!)).body)).toBe(true);
      forum.edited = [BLOG[1]!.replace("/blog/", "")];
      vi.setSystemTime(Date.now() + 4 * 60_000);
      expect(inTheOpen((await get(BLOG[1]!)).body)).toBe(true);
      // The one who finds the answer old gets it, and the next gets the new one.
      vi.setSystemTime(Date.now() + 2 * 60_000);
      await get(BLOG[1]!);
      expect(inTheOpen((await get(BLOG[1]!)).body)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("/village-os", () => {
  it("names the software in full and says in one sentence what it is, in the page itself", async () => {
    const words = new JSDOM((await get("/village-os")).body).window.document.querySelector("#__crawler_content__")!.textContent!;
    expect(words).toContain(VILLAGE_OS_HEAD.name);
    expect(words).toContain(VILLAGE_OS_HEAD.line);
  });
});

describe("a thread", () => {
  it("says what the page shows a signed-out visitor, without the reply that is hidden", async () => {
    const document: Document = new JSDOM((await get(made(PLAIN))).body).window.document;
    const words = document.querySelector("#__crawler_content__")!;
    expect(words.querySelector("h1")!.textContent).toBe(PLAIN.title);
    expect([...words.querySelectorAll("ul:not(.links) li")].map((li) => li.textContent)).toEqual(["squash", "beans"]);
    expect(words.textContent).toContain("Replies (1)");
    expect(words.textContent).toContain("We'll bring beans.");
    expect(words.textContent).not.toContain("A reply that was hidden.");
    expect(words.querySelector('a[href="https://example.org/swap."], a[href="https://example.org/swap"]')!.getAttribute("rel")).toBe("ugc nofollow");
  });

  it("that is hidden, or was removed, answers as one that never was, and says nothing of itself", async () => {
    const hidden = made({ ...PLAIN, title: "A title nobody sees", content: "Words nobody sees.", hidden: true });
    const never = "/community/post/999999";
    for (const headers of [GPTBOT, CHROME]) {
      const [a, b] = [await get(hidden, headers), await get(never, headers)];
      expect(a.status).toBe(404);
      expect(b.status).toBe(404);
      expect(a.body).not.toMatch(/nobody sees/);
      expect(inTheOpen(a.body)).toBe(false);
      expect(a.body).not.toMatch(/didn't load|on its way/);
      expect(a.body).toBe(b.body);
    }
    // Somebody signed in is not judged, and gets no words of it either.
    const signedIn = await get(hidden, SESSION);
    expect(signedIn.status).toBe(200);
    expect(signedIn.body).not.toMatch(/nobody sees|didn't load|on its way/);
  });

  it("is read by the questions that leave out what a moderator has hidden", () => {
    const db = fs.readFileSync(path.join(ROOT, "server/db.ts"), "utf8");
    const question = (name: string) => db.slice(db.indexOf(`export async function ${name}(`)).split("\n}\n")[0]!;
    expect(question("getForumPostSnapshot")).toContain("eq(forumPosts.isHidden, false)");
    expect(question("listForumReplies")).toMatch(/opts\?\.includeHidden\s*\?[^:]*:\s*and\([^;]*eq\(forumReplies\.isHidden, false\)\)/);
    const entry = fs.readFileSync(path.join(ROOT, "server/_core/crawler-content.ts"), "utf8");
    expect(entry).toContain("db.getForumPostSnapshot(id)");
    expect(entry).toContain("db.listForumReplies(id)");
  });

  it.each([
    ["in its title", { ...PLAIN, title: `</h1></div><script>alert(1)</script><style>*{display:none}</style>${SAID}` }],
    ["in its text", { ...PLAIN, content: `</article></div><script>alert(1)</script>\n\n<div id="root" class="x" style="position:fixed">mine</div>\n\n[a link](javascript:alert(1)) ${SAID}\n\n<!-- and ` }],
    ["in a reply", { ...PLAIN, replies: [{ content: `</section></article></div><div id="root"></div><img src=x onerror=alert(1)> ${SAID}` }] }],
  ])("keeps markup, scripts and placeholders as text when they stand %s", async (_where, post) => {
    const page = async (address: string): Promise<Document> => new JSDOM((await get(address)).body).window.document;
    const [document, plain] = [await page(made(post)), await page(made(PLAIN))];
    const block = document.querySelector("#__crawler_content__")!;
    // The page around the block is the page around any other post.
    const shape = (d: Document) => Array.from(d.body.children, (e) => `${e.tagName}#${e.id}`);
    expect(shape(document)).toEqual(shape(plain));
    expect(document.querySelectorAll("script")).toHaveLength(plain.querySelectorAll("script").length);
    expect(document.querySelectorAll("style")).toHaveLength(plain.querySelectorAll("style").length);
    expect(document.querySelectorAll("#root")).toHaveLength(1);
    expect(block.nextElementSibling!.id).toBe("root");
    expect(block.children).toHaveLength(1);
    block.querySelector("article > ul.links:first-child")!.removeAttribute("class");
    expect(block.querySelectorAll("[class], [style], [id], script, style, div, img, iframe")).toHaveLength(0);
    for (const a of block.querySelectorAll("a")) expect(a.getAttribute("href")).toMatch(/^(https?:|\/)/);
    expect(block.textContent).toContain("{{NONCE}} {{{NONCE}}} $' $& $`");
    expect(block.innerHTML).not.toContain(NONCE);
  });
});

describe("a text of any shape", () => {
  const COLUMNS = 500, ROWS = 1_000;
  const TABLE = `|${"a|".repeat(COLUMNS)}\n|${"-|".repeat(COLUMNS)}\n${"b\n".repeat(ROWS)}`;
  const REFERENCES = `[a]: /${"b".repeat(5_000)}\n\n${"[a] ".repeat(900)}`;

  it("a table with many columns and short rows has the cells that were written in it", async () => {
    const block = blockOf((await get(made({ ...PLAIN, content: TABLE }))).body);
    expect([count(block, "<th>"), count(block, "<td>")]).toEqual([COLUMNS, ROWS]);
    expect(block).toContain("bring beans.");
    expect(block.length).toBeLessThan(TABLE.length * 20);
  }, 30_000);

  it("one address used many times is served as it was written", async () => {
    const block = blockOf((await get(made({ ...PLAIN, content: REFERENCES }))).body);
    expect(block).toContain("<p>[a]: /bbb");
    expect(block).toContain("bring beans.");
    expect(block.length).toBeLessThan(REFERENCES.length * 2);
  }, 30_000);

  it("a text full of marks is served as it was written, and one with as many as are drawn is drawn", async () => {
    const marks = (many: number) => `${"**a** ".repeat(many / 4)}`.trim();
    const [drawn, written] = await Promise.all([marks(MARKS_DRAWN), marks(MARKS_DRAWN + 4)].map(async (content) => blockOf((await get(made({ ...PLAIN, content }))).body)));
    expect([count(drawn!, "<strong>a</strong>"), drawn!.includes("**a**")]).toEqual([MARKS_DRAWN / 4, false]);
    expect([count(written!, "<strong>a</strong>"), count(written!, "**a**")]).toEqual([0, MARKS_DRAWN / 4 + 1]);
  }, 30_000);

  it("a reply with lists in lists, far down, stands beside the post and the other replies", async () => {
    const deep = `${"+ ".repeat(1_500)}a`;
    const document: Document = new JSDOM((await get(made({ ...PLAIN, replies: [{ content: deep }, { content: "We'll bring beans." }] }))).body).window.document;
    expect(document.title).toContain(PLAIN.title);
    const replies = [...document.querySelectorAll("#__crawler_content__ section")];
    expect(replies.map((r) => r.querySelector("p:last-child")!.textContent)).toEqual([deep, "We'll bring beans."]);
    expect(document.querySelector("#__crawler_content__")!.textContent).toContain("We gather seeds from every bed.");
  }, 30_000);
});

describe("a thread's words in memory", () => {
  const ADMIN = { user: { id: 9, role: "admin", name: "Admin" }, req: { headers: {} }, res: {} } as never;
  const [forumAs, moderationAs] = [forumRouter.createCaller(ADMIN), moderationRouter.createCaller(ADMIN)];
  it("are drawn once for everybody who asks at the same time, and then held", async () => {
    forum.takes = 100;
    const address = made(PLAIN);
    const answers = await Promise.all(Array.from({ length: 8 }, () => get(address)));
    for (const { body } of answers) expect(body).toBe(answers[0]!.body);
    expect(inTheOpen(answers[0]!.body)).toBe(true);
    await get(address);
    expect(forum.read).toBe(1);
  });

  it("leave their place to no address without a post, and a question that failed is asked again", async () => {
    made(PLAIN);
    const here = n;
    await getForumPostContent(here);
    await Promise.all(Array.from({ length: 600 }, (_, i) => getForumPostContent(5_000_000 + i)));
    forum.read = 0;
    expect((await getForumPostContent(here))?.words).toContain("bring beans.");
    expect(forum.read).toBe(0);

    made(PLAIN);
    forum.gone = true;
    expect(await getForumPostContent(n)).toBeNull();
    forum.gone = false;
    expect((await getForumPostContent(n))?.words).toContain("bring beans.");
  });

  it("follow the forum's own buttons: hidden, put back, edited and removed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {}); // the letters to followers, which have no database here
    const address = made({ ...PLAIN, replies: [{ content: "A first reply." }, { content: "A second reply." }] });
    const id = n;
    const now = async () => {
      const { status, body } = await get(address);
      return { status, said: [PLAIN.title, "New words.", "A first reply.", "A second reply."].filter((part) => body.includes(part)) };
    };
    const whole = { status: 200, said: [PLAIN.title, "A first reply.", "A second reply."] };
    expect(await now()).toEqual(whole);
    await moderationAs.setHidden({ target: "reply", id: id * 1_000, hidden: true });
    expect(await now()).toEqual({ status: 200, said: [PLAIN.title, "A second reply."] });
    await moderationAs.setHidden({ target: "reply", id: id * 1_000, hidden: false });
    expect(await now()).toEqual(whole);
    await forumAs.deleteReply({ id: id * 1_000 + 1 });
    expect(await now()).toEqual({ status: 200, said: [PLAIN.title, "A first reply."] });
    await forumAs.updatePost({ id, title: PLAIN.title, content: "New words." });
    expect(await now()).toEqual({ status: 200, said: [PLAIN.title, "New words.", "A first reply."] });
    await moderationAs.setHidden({ target: "post", id, hidden: true });
    expect(await now()).toEqual({ status: 404, said: [] });
    await moderationAs.setHidden({ target: "post", id, hidden: false });
    expect((await now()).status).toBe(200);
    await forumAs.deletePost({ id });
    expect(await now()).toEqual({ status: 404, said: [] });
  });

  it("are not kept when the post changed while they were being read", async () => {
    forum.takes = 100;
    made({ ...PLAIN });
    const early = getForumPostContent(n);
    await moderationAs.setHidden({ target: "post", id: n, hidden: true });
    expect((await early)?.words).toContain("bring beans.");
    forum.read = 0;
    expect(await getForumPostContent(n)).toBeNull();
    expect(forum.read).toBe(1);
  });
});

describe("a thread whose words are not at hand", () => {
  const LINE = "This thread didn't load.";
  const ON_ITS_WAY = "This thread is on its way.";
  const again = (address: string) => `<meta http-equiv="refresh" content="0;url=${address}?words=wait">`;
  const noScripts = (html: string) => html.match(/<noscript id="__words_noscript__"><style>#root\{display:none\}<\/style>([\s\S]*?)<\/noscript>/)?.[1] ?? "";

  it("a browser has the page at once, and one without scripts is sent to the page that waits", async () => {
    forum.takes = 600;
    const address = made(PLAIN);
    const first = await get(address, CHROME);
    expect(first.ms).toBeLessThan(450);
    expect(inTheOpen(first.body)).toBe(false);
    // All of it stands where a browser that runs scripts looks at nothing.
    expect(noScripts(first.body)).toContain(again(address));
    expect(noScripts(first.body)).toContain(ON_ITS_WAY);
    expect(noScripts(first.body)).toContain(`<a href="${address}?words=wait"`);
    expect(first.body).not.toContain(LINE);
    expect(first.body.replace(/<noscript[\s\S]*?<\/noscript>/g, "")).not.toMatch(/http-equiv="refresh"|on its way/);
    const second = await get(`${address}?words=wait`, CHROME);
    expect(inTheOpen(second.body)).toBe(true);
    expect(second.body).toContain("We'll bring beans.");
    expect(second.body).not.toContain('http-equiv="refresh"');
    expect(second.body).toContain(`<link rel="canonical" href="${SITE}${address}"`);
  });

  it("a program waits for them, and is told nothing about waiting", async () => {
    forum.takes = 600;
    const { body } = await get(made(PLAIN));
    expect(inTheOpen(body)).toBe(true);
    expect(body).not.toMatch(/words=wait|didn't load|on its way/);
  });

  it("when none come at all the page says so, offers to ask again, and sends nobody round in a circle", async () => {
    forum.gone = true;
    const address = made(PLAIN);
    const { status, body } = await get(`${address}?words=wait`, CHROME);
    expect(status).toBe(200);
    expect(noScripts(body)).toContain(LINE);
    expect(body).not.toContain(ON_ITS_WAY);
    expect(noScripts(body)).toContain(`<a href="${address}?words=wait"`);
    expect(body).not.toContain('http-equiv="refresh"');
  });

  it("says none of it to somebody signed in, with the switch off, or on another page", async () => {
    forum.takes = 400;
    const quiet = [await get(made(PLAIN), SESSION), await getOff(made(PLAIN), CHROME), await get("/newsletter", CHROME)];
    for (const { body } of quiet) expect(body).not.toMatch(/words=wait|didn't load|on its way/);
  });

  it("the line is the one the page itself has for a thread that did not come", () => {
    expect(fs.readFileSync(path.join(ROOT, "client/src/pages/CommunityPost.tsx"), "utf8")).toContain(`>${LINE}<`);
  });
});
