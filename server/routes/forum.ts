// server/routes/forum.ts
import { protectedProcedure, publicProcedure, adminProcedure, router } from "../_core/trpc";
import { z } from "zod";
import * as db from "../db";
import { getDb } from "../db";
import { TRPCError } from "@trpc/server";
import { eq, sql, count, and, desc, getTableColumns } from "drizzle-orm";
import { forumPosts, forumReplies, forumCategories, postReactions, bioregions, ForumCategory, forumPerspectives, notifications, forumSubscriptions, forumUserMutes } from "../../drizzle/schema";
import { sanitizeInput } from "../_core/security";
import { getGameVariableOr, citizenshipTierRank } from "../game";
import { assertSafeExternalUrl } from "../_core/ssrf";
import { writingProcedure } from "../lib/mayWrite";
import { otherPersonIn } from "../lib/conversations";
import { cacheGet, cacheSet, cacheDel } from "../cache";
import { generateImage } from "../_core/imageGeneration";
import { logPictureFailure } from "../lib/pictureFailure";
import ogs from "open-graph-scraper";
import { maybePostVideoSummary } from "../lib/videoSummary";
import { pingIndexNow } from "../lib/indexnow";
import { isAdminRole } from "@shared/adminRole";
import { getOrCreateTeamUserId, LAND_PROJECTS_CATEGORY_SLUG, landProjectTeamAttribution } from "../lib/team-user";
import {
  handleForumPostCreated,
  handleForumPostEdited,
  handleForumReplyCreated,
  handleReactionAdded,
  handleGovernanceStage,
} from "../lib/forum-notify";

// In-memory cache for link preview OG data (TTL 24 hours)
const linkPreviewCache = new Map<string, { data: any; timestamp: number }>();
const LINK_PREVIEW_TTL = 86400000; // 24 hours

// In-memory cache for forum categories (refreshed every 5 minutes)
let cachedCategories: Awaited<ReturnType<typeof db.listForumCategories>> | null = null;
let categoriesCachedAt = 0;
const CATEGORIES_TTL = 5 * 60 * 1000; // 5 minutes

async function getCachedCategories() {
  const now = Date.now();
  if (!cachedCategories || now - categoriesCachedAt > CATEGORIES_TTL) {
    cachedCategories = await db.listForumCategories();
    categoriesCachedAt = now;
  }
  return cachedCategories;
}

export const forumRouter = router({
  // List all categories with post counts (cached 5 min)
  categories: publicProcedure.query(async () => {
    const CACHE_KEY = 'forum:categories';
    const cached = await cacheGet<(ForumCategory & { postCount: number })[]>(CACHE_KEY);
    if (cached) return cached;
    const categories = await db.listForumCategories();
    const counts = await db.getForumCategoryPostCounts();
    const result = categories.map(c => ({ ...c, postCount: counts[c.id] || 0 }));
    await cacheSet(CACHE_KEY, result, 300);
    return result;
  }),

  // Fetch Open Graph link preview data for a URL
  fetchLinkPreview: publicProcedure
    .input(z.object({
      url: z.string().url().refine(
        (u) => u.startsWith("http://") || u.startsWith("https://"),
        { message: "URL must start with http:// or https://" }
      ),
    }))
    .query(async ({ input }) => {
      const cached = linkPreviewCache.get(input.url);
      if (cached && Date.now() - cached.timestamp < LINK_PREVIEW_TTL) {
        return cached.data;
      }

      try {
        // SSRF guard: refuse to fetch loopback / private / metadata addresses
        // before handing the URL to open-graph-scraper.
        await assertSafeExternalUrl(input.url);
        const { result } = await ogs({ url: input.url, timeout: 5 });
        const data = {
          title: result.ogTitle || null,
          description: result.ogDescription || null,
          image: result.ogImage?.[0]?.url || null,
          siteName: result.ogSiteName || null,
          url: result.ogUrl || input.url,
        };
        linkPreviewCache.set(input.url, { data, timestamp: Date.now() });
        return data;
      } catch {
        const fallback = { title: null, description: null, image: null, siteName: null, url: input.url };
        linkPreviewCache.set(input.url, { data: fallback, timestamp: Date.now() });
        return fallback;
      }
    }),

  // Admin: create a new forum category
  createCategory: adminProcedure
    .input(z.object({
      name: z.string().min(1).max(100),
      slug: z.string().min(1).max(100).regex(/^[a-z0-9-]+$/, 'Slug must be lowercase letters, numbers, and hyphens only'),
      description: z.string().max(500).optional(),
      icon: z.string().max(50).optional(),
      color: z.string().max(20).optional(),
      imageUrl: z.string().max(500).optional(),
      sortOrder: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const id = await db.createForumCategory(input);
      return { id };
    }),

  // Admin: update a forum category
  updateCategory: adminProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).max(100).optional(),
      description: z.string().max(500).optional(),
      icon: z.string().max(50).optional(),
      color: z.string().max(20).optional(),
      imageUrl: z.string().max(500).optional(),
      sortOrder: z.number().optional(),
      sortMode: z.enum(["activity", "numerical"]).optional(),
    }))
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      await db.updateForumCategory(id, data);
      return { success: true };
    }),

  // Admin: set a thread's explicit sort position (used by boards in numerical mode)
  setPostSortOrder: adminProcedure
    .input(z.object({ id: z.number(), sortOrder: z.number().int() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      await db2.update(forumPosts).set({ sortOrder: input.sortOrder }).where(eq(forumPosts.id, input.id));
      return { success: true };
    }),

  // Admin: delete a forum category
  deleteCategory: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await db.deleteForumCategory(input.id);
      return { success: true };
    }),

  // Get a single category by slug
  categoryBySlug: publicProcedure
    .input(z.object({ slug: z.string() }))
    .query(async ({ input }) => {
      return db.getForumCategoryBySlug(input.slug);
    }),

  // List posts, optionally filtered by category (cursor-based pagination)
  posts: publicProcedure
    .input(z.object({
      categoryId: z.number().optional(),
      // Where the last page ended: the last post's id, or for "latest" the
      // string it handed out ("<activity in seconds>:<id>").
      cursor: z.union([z.number(), z.string().regex(/^\d{1,12}:\d{1,12}$/)]).optional(),
      limit: z.number().min(1).max(100).default(20),
      /**
       * "board": a topic's own order, pinned threads first.
       * "latest": newest activity first, pinned or not. What /community shows
       * visitors. Paging the whole forum in board order repeats pinned threads
       * and never reaches the unpinned ones above the first page's last id.
       * "popular": most replies first, one page only.
       */
      order: z.enum(["board", "latest", "popular"]).default("board"),
    }))
    .query(async ({ input }) => {
      const { categoryId, cursor, limit, order } = input;
      const db2 = await getDb();
      if (!db2) return { posts: [], nextCursor: null };

      // A thread nobody has answered is as fresh as the day it was started.
      const activity = sql<number>`UNIX_TIMESTAMP(COALESCE(${forumPosts.lastReplyAt}, ${forumPosts.createdAt}))`;

      // A board sorts by latest activity (default) or by an explicit numerical
      // position (quest number order). Look up the category's mode when one is
      // named. Cursor pagination is keyed on id; numerical boards are small
      // (quests fit one page), so the id-cursor never engages there in practice.
      const activityOrder = sql`${forumPosts.isPinned} DESC, ${forumPosts.lastReplyAt} DESC, ${forumPosts.createdAt} DESC`;
      const numericalOrder = sql`${forumPosts.isPinned} DESC, ${forumPosts.sortOrder} ASC, ${forumPosts.createdAt} ASC`;
      const orderFor = async () => {
        if (order === "latest") return sql`${activity} DESC, ${forumPosts.id} DESC`;
        if (order === "popular") return sql`${forumPosts.replyCount} DESC, ${activity} DESC, ${forumPosts.id} DESC`;
        if (categoryId === undefined) return activityOrder;
        const [cat] = await db2.select({ sortMode: forumCategories.sortMode })
          .from(forumCategories).where(eq(forumCategories.id, categoryId)).limit(1);
        return cat?.sortMode === "numerical" ? numericalOrder : activityOrder;
      };

      const conditions = [eq(forumPosts.isHidden, false)];
      if (categoryId !== undefined) conditions.push(eq(forumPosts.categoryId, categoryId));
      if (typeof cursor === "number") conditions.push(sql`${forumPosts.id} < ${cursor}`);
      else if (cursor !== undefined) {
        const [seconds, id] = cursor.split(":").map(Number);
        conditions.push(sql`(${activity} < ${seconds} OR (${activity} = ${seconds} AND ${forumPosts.id} < ${id}))`);
      }

      // The bioregion names and the topics are the same for every page of
      // threads, so they are read beside it.
      const [rows, allBioregions, cats] = await Promise.all([
        orderFor().then((orderClause) =>
          db2.select({ ...getTableColumns(forumPosts), activity }).from(forumPosts)
            .where(and(...conditions))
            .orderBy(orderClause)
            // One extra, to tell whether there is a next page
            .limit(limit + 1)),
        db2.select().from(bioregions),
        getCachedCategories(),
      ]);

      const posts = rows.slice(0, limit).map(({ activity: _activity, ...post }) => post);
      const last = rows[limit - 1];
      const nextCursor = rows.length <= limit || !last || order === "popular" ? null
        : order === "latest" ? `${Number(last.activity)}:${last.id}`
        : last.id;

      const bioregionMap = new Map(allBioregions.map(b => [b.id, b]));
      // Batch-fetch all authors in one query (eliminates N+1)
      const authorsMap = await db.getUsersByIds(posts.map(p => p.authorId));
      const slugById = new Map(cats.map((c) => [c.id, c.slug]));
      const enriched = posts.map((post) => {
        const author = authorsMap[post.authorId];
        const team = landProjectTeamAttribution(slugById.get(post.categoryId));
        const bioregionName = post.bioregionId
          ? (bioregionMap.get(post.bioregionId)?.name ?? null)
          : null;
        return {
          ...post,
          authorName: team?.authorName || author?.name || 'Anonymous',
          authorAvatar: team?.authorAvatar ?? null,
          bioregionName,
        };
      });
      return { posts: enriched, nextCursor };
    }),

  // Full-text search across forum posts
  search: publicProcedure
    .input(z.object({ q: z.string().min(1).max(200) }))
    .query(async ({ input }) => {
      // Signs MySQL reads as commands. An email address or a word that ends in a
      // dash was a mistake in them, so that search failed every time. Words in a
      // pair of quotes stay together: "food forest" means the two side by side.
      const plain = (text: string) => text.replace(/[+\-<>()~*"@]/g, " ").replace(/\s+/g, " ").trim();
      const words = input.q.split(/("[^"]*")/)
        .map((part) => (/^"[^"]*"$/.test(part) && plain(part) ? `"${plain(part)}"` : plain(part)))
        .filter(Boolean).join(" ");
      const db2 = await getDb();
      if (!db2 || !words) return [];
      const rows = await db2.select().from(forumPosts)
        .where(and(
          eq(forumPosts.isHidden, false),
          sql`MATCH(${forumPosts.title}, ${forumPosts.content}) AGAINST(${words} IN BOOLEAN MODE)`,
        ))
        .limit(20);
      const authorsMap = await db.getUsersByIds(rows.map(p => p.authorId));
      const cats = await getCachedCategories();
      return rows.map((post) => {
        const category = cats.find(c => c.id === post.categoryId);
        const team = landProjectTeamAttribution(category?.slug);
        return {
          ...post,
          authorName: team?.authorName || authorsMap[post.authorId]?.name || 'Anonymous',
          authorAvatar: team?.authorAvatar ?? null,
          categorySlug: category?.slug || 'general',
          categoryName: category?.name || 'Unknown',
        };
      });
    }),

  // Get a single post with full details
  postById: publicProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const post = await db.getForumPost(input.id, { includeHidden: isAdminRole(ctx.user?.role) });
      if (!post) throw new TRPCError({ code: 'NOT_FOUND', message: 'Post not found' });
      const [author, authorProfile, category] = await Promise.all([
        db.getUserById(post.authorId),
        db.getPlayerProfileByUserId(post.authorId),
        getCachedCategories().then(cats => cats.find(c => c.id === post.categoryId)),
      ]);
      const authorBadges: string[] = (() => {
        try { return JSON.parse(authorProfile?.badges ?? "[]"); } catch { return []; }
      })();
      const team = landProjectTeamAttribution(category?.slug);
      return {
        ...post,
        authorName: team?.authorName || author?.name || 'Anonymous',
        authorHandle: team?.authorHandle || author?.handle || null,
        authorAvatar: team?.authorAvatar || authorProfile?.avatarUrl || null,
        authorBadges: team ? [] : authorBadges,
        authorCitizenshipTier: team ? 'explorer' : (authorProfile?.citizenshipTier || 'explorer'),
        authorContributionTier: team ? 'Seedling' : (authorProfile?.currentTier || 'Seedling'),
        categoryName: category?.name || 'Unknown',
        categorySlug: category?.slug || 'general',
      };
    }),

  // List replies for a post
  replies: publicProcedure
    .input(z.object({ postId: z.number() }))
    .query(async ({ ctx, input }) => {
      const replies = await db.listForumReplies(input.postId, { includeHidden: isAdminRole(ctx.user?.role) });
      // Batch-fetch authors + their player profiles each as a single query
      // (was N+1 across getPlayerProfileByUserId before).
      const authorIds = replies.map(r => r.authorId);
      const [authorsMap, profilesMap] = await Promise.all([
        db.getUsersByIds(authorIds),
        db.getPlayerProfilesByUserIds(authorIds),
      ]);
      const enriched = replies.map((reply) => {
        const author = authorsMap[reply.authorId];
        const authorProfile = profilesMap[reply.authorId];
        const authorBadges: string[] = (() => {
          try { return JSON.parse(authorProfile?.badges ?? "[]"); } catch { return []; }
        })();
        return {
          ...reply,
          authorName: author?.name || 'Anonymous',
          authorHandle: author?.handle || null,
          authorAvatar: authorProfile?.avatarUrl || null,
          authorBadges,
          authorCitizenshipTier: authorProfile?.citizenshipTier || 'explorer',
          authorContributionTier: authorProfile?.currentTier || 'Seedling',
        };
      });
      return enriched;
    }),

  // Get like counts and user's likes for a post
  likes: publicProcedure
    .input(z.object({ postId: z.number(), userId: z.number().optional() }))
    .query(async ({ ctx, input }) => {
      const counts = await db.getForumLikeCounts(input.postId);
      // Whose likes to mark comes from the session. The input's userId is
      // kept for old clients but ignored: anyone could ask what another
      // person had liked.
      const userId = ctx.user?.id;
      const userLikes = userId ? await db.getUserForumLikes(userId, input.postId) : { likedPost: false, likedReplies: [] };
      return { ...counts, ...userLikes };
    }),

  // Get posts by tag (cross-category)
  getTaggedPosts: publicProcedure
    .input(z.object({
      tag: z.enum(["lesson", "seeking-support", "offering-support"]),
      limit: z.number().min(1).max(100).default(50),
      offset: z.number().min(0).default(0),
    }))
    .query(async ({ input }) => {
      const posts = await db.listForumPostsByTag(input.tag, input.limit, input.offset);
      const authorsMap = await db.getUsersByIds(posts.map(p => p.authorId));
      return posts.map((post) => ({
        ...post,
        authorName: authorsMap[post.authorId]?.name || 'Anonymous',
        authorAvatar: null,
      }));
    }),

  // Get all active-project forum threads (for Map pin links)
  activeProjectThreads: publicProcedure.query(async () => {
    const cats = await getCachedCategories();
    // Try multiple slugs that might hold land project threads
    const LAND_SLUGS = ["land-projects", "land-project-spaces", "land-projects-spaces"];
    const cat = cats.find(c => LAND_SLUGS.includes(c.slug));
    if (!cat) return [];
    const posts = await db.listForumPosts(cat.id, 200, 0);
    return posts.map(p => ({ id: p.id, title: p.title }));
  }),

  activeOrganisationThreads: publicProcedure.query(async () => {
    const cats = await getCachedCategories();
    const cat = cats.find(c => c.slug === "alliance-partners");
    if (!cat) return [];
    const posts = await db.listForumPosts(cat.id, 200, 0);
    return posts.map(p => ({ id: p.id, title: p.title }));
  }),

  activeAirThreads: publicProcedure.query(async () => {
    const drizzle = await getDb();
    if (!drizzle) return [];
    const cat = await drizzle.select({ id: forumCategories.id })
      .from(forumCategories)
      .where(eq(forumCategories.slug, 'air-conversations'))
      .limit(1);
    if (!cat[0]) return [];
    return drizzle.select({
      id: forumPosts.id,
      title: forumPosts.title,
      replyCount: forumPosts.replyCount,
      viewCount: forumPosts.viewCount,
      createdAt: forumPosts.createdAt,
    })
      .from(forumPosts)
      .where(and(eq(forumPosts.categoryId, cat[0].id), eq(forumPosts.isHidden, false)))
      .orderBy(sql`${forumPosts.createdAt} DESC`)
      .limit(10);
  }),

  activeQuestThreads: publicProcedure.query(async () => {
    const drizzle = await getDb();
    if (!drizzle) return [];
    const cat = await drizzle.select({ id: forumCategories.id })
      .from(forumCategories)
      .where(eq(forumCategories.slug, 'quests-gameplay'))
      .limit(1);
    if (!cat[0]) return [];
    return drizzle.select({
      id: forumPosts.id,
      title: forumPosts.title,
      replyCount: forumPosts.replyCount,
      viewCount: forumPosts.viewCount,
      createdAt: forumPosts.createdAt,
    })
      .from(forumPosts)
      .where(and(eq(forumPosts.categoryId, cat[0].id), eq(forumPosts.isHidden, false)))
      .orderBy(sql`${forumPosts.createdAt} DESC`)
      .limit(20);
  }),

  activeAlliancePartnerThreads: publicProcedure.query(async () => {
    const drizzle = await getDb();
    if (!drizzle) return [];
    const cat = await drizzle.select({ id: forumCategories.id })
      .from(forumCategories)
      .where(eq(forumCategories.slug, 'alliance-partners'))
      .limit(1);
    if (!cat[0]) return [];
    return drizzle.select({
      id: forumPosts.id,
      title: forumPosts.title,
      replyCount: forumPosts.replyCount,
      viewCount: forumPosts.viewCount,
      createdAt: forumPosts.createdAt,
    })
      .from(forumPosts)
      .where(and(eq(forumPosts.categoryId, cat[0].id), eq(forumPosts.isHidden, false)))
      .orderBy(sql`${forumPosts.createdAt} DESC`)
      .limit(20);
  }),

  communityPulse: publicProcedure.query(async () => {
    const drizzle = await getDb();
    if (!drizzle) return { posts7d: 0, replies7d: 0, activeMembers: 0 };
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const [postsResult] = await drizzle
      .select({ count: count() })
      .from(forumPosts)
      .where(and(sql`${forumPosts.createdAt} >= ${sevenDaysAgo}`, eq(forumPosts.isHidden, false)));
    const [repliesResult] = await drizzle
      .select({ count: count() })
      .from(forumReplies)
      .where(and(sql`${forumReplies.createdAt} >= ${sevenDaysAgo}`, eq(forumReplies.isHidden, false)));
    return {
      posts7d: Number(postsResult?.count ?? 0),
      replies7d: Number(repliesResult?.count ?? 0),
      activeMembers: 0,
    };
  }),

  // Get all posts in a chain (by chainId, returns the idea root + all experiment/result posts linked to it)
  chainPosts: publicProcedure
    .input(z.object({ chainId: z.number() }))
    .query(async ({ input }) => {
      const posts = await db.listForumPostsByChainId(input.chainId);
      const [authorsMap, cats] = await Promise.all([
        db.getUsersByIds(posts.map(p => p.authorId)),
        getCachedCategories(),
      ]);
      return posts.map((post) => {
        const category = cats.find(c => c.id === post.categoryId);
        const team = landProjectTeamAttribution(category?.slug);
        return {
          ...post,
          authorName: team?.authorName || authorsMap[post.authorId]?.name || 'Anonymous',
          categorySlug: category?.slug || 'general',
          categoryName: category?.name || 'Unknown',
        };
      });
    }),

  // Get posts by postType (e.g. "seeking_team", "case_study")
  postsByType: publicProcedure
    .input(z.object({
      postType: z.enum(["case_study", "seeking_team"]),
      limit: z.number().max(100).default(50),
      offset: z.number().default(0),
    }))
    .query(async ({ input }) => {
      const posts = await db.listForumPostsByType(input.postType, input.limit, input.offset);
      const [authorsMap, cats] = await Promise.all([
        db.getUsersByIds(posts.map(p => p.authorId)),
        getCachedCategories(),
      ]);
      return posts.map((post) => {
        const category = cats.find(c => c.id === post.categoryId);
        const team = landProjectTeamAttribution(category?.slug);
        return {
          ...post,
          authorName: team?.authorName || authorsMap[post.authorId]?.name || 'Anonymous',
          categorySlug: category?.slug || 'general',
          categoryName: category?.name || 'Unknown',
        };
      });
    }),

  // Get all thread-chain posts (any post with threadStage set)
  chainFeed: publicProcedure
    .input(z.object({ limit: z.number().max(100).default(50), offset: z.number().default(0) }))
    .query(async ({ input }) => {
      const posts = await db.listForumChainPosts(input.limit, input.offset);
      const [authorsMap, cats] = await Promise.all([
        db.getUsersByIds(posts.map(p => p.authorId)),
        getCachedCategories(),
      ]);
      return posts.map((post) => {
        const category = cats.find(c => c.id === post.categoryId);
        const team = landProjectTeamAttribution(category?.slug);
        return {
          ...post,
          authorName: team?.authorName || authorsMap[post.authorId]?.name || 'Anonymous',
          categorySlug: category?.slug || 'general',
          categoryName: category?.name || 'Unknown',
        };
      });
    }),

  // Create a new post (auth required)
  createPost: writingProcedure
    .input(z.object({
      categoryId: z.number(),
      title: z.string().min(3).max(300),
      content: z.string().min(10).max(10000),
      tags: z.array(z.enum(["lesson", "seeking-support", "offering-support"])).optional(),
      postType: z.enum(["discussion", "case_study", "seeking_team"]).optional(),
      threadStage: z.enum(["idea", "experiment", "result"]).optional(),
      chainId: z.number().optional(),
      bioregionId: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      // Auto-apply #lesson tag when post type is case_study
      let tags = input.tags || [];
      if (input.postType === "case_study" && !tags.includes("lesson")) {
        tags = [...tags, "lesson"];
      }
      const cleanTitle = sanitizeInput(input.title);
      const cleanContent = sanitizeInput(input.content);
      // Admin/import posts in Land Projects are team catalog threads.
      // Community members posting in that category keep their own name.
      let authorId = ctx.user.id;
      if (isAdminRole(ctx.user.role)) {
        const cats = await getCachedCategories();
        const cat = cats.find((c) => c.id === input.categoryId);
        if (cat?.slug === LAND_PROJECTS_CATEGORY_SLUG) {
          const teamAuthorId = await getOrCreateTeamUserId();
          if (teamAuthorId) authorId = teamAuthorId;
        }
      }
      const postId = await db.createForumPost({
        categoryId: input.categoryId,
        authorId,
        title: cleanTitle,
        content: cleanContent,
        tags,
        postType: input.postType,
        threadStage: input.threadStage,
        chainId: input.chainId,
        bioregionId: input.bioregionId,
      });
      // Fire-and-forget notification fan-out (@mentions, author auto-follow).
      handleForumPostCreated({
        postId,
        authorId,
        title: cleanTitle,
        content: cleanContent,
      }).catch((err) => console.error(`[forum.createPost] notify fan-out failed for ${postId}`, err));
      // Fire-and-forget IndexNow ping so Bing (and via Bing, ChatGPT search)
      // discovers the new thread within hours. Community posts are public
      // and in the sitemap by decision (2026-07-15).
      pingIndexNow([`/community/post/${postId}`]);
      // Fire-and-forget image generation -- don't block mutation response
      generateImage({
        contentType: "forum",
        contentId: postId,
        contextText: `${input.title}. ${input.content.slice(0, 150)}`,
      }).then(({ url }) =>
        getDb().then(d => d?.update(forumPosts).set({ generatedImageUrl: url }).where(eq(forumPosts.id, postId)))
      ).catch(err => logPictureFailure(`forum post ${postId}`, err));

      // Fire-and-forget link preview fetch for the first URL in the post content
      const urlMatch = input.content.match(/https?:\/\/[^\s<>"')\]]+/);
      if (urlMatch) {
        const targetUrl = urlMatch[0];
        // SSRF guard runs first; only public URLs reach open-graph-scraper.
        assertSafeExternalUrl(targetUrl)
          .then(() => ogs({ url: targetUrl, timeout: 5 }))
          .then(({ result }) => {
            const preview = {
              title: result.ogTitle || null,
              description: result.ogDescription || null,
              image: result.ogImage?.[0]?.url || null,
              siteName: result.ogSiteName || null,
              url: result.ogUrl || targetUrl,
            };
            return getDb().then(d =>
              d?.update(forumPosts).set({ linkPreviews: JSON.stringify(preview) }).where(eq(forumPosts.id, postId))
            );
          }).catch(err => console.error(`Link preview fetch failed for forum post ${postId}:`, err));
      }

      // Fire-and-forget video summary. If the post contains a YouTube URL with
      // available auto-captions, the ReGen Guide bot will reply with a Claude-
      // drafted summary a few seconds later. Rate-limited and silent on failure.
      // See server/lib/videoSummary.ts for the full flow + rate caps.
      maybePostVideoSummary(postId, input.content, ctx.user.id).catch((err) =>
        console.error(`[forum.createPost] video summary failed for postId=${postId}`, err)
      );

      return { id: postId };
    }),

  // Create a reply (auth required)
  createReply: writingProcedure
    .input(z.object({
      postId: z.number(),
      content: z.string().min(1).max(5000),
      parentReplyId: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const cleanContent = sanitizeInput(input.content);
      const replyId = await db.createForumReply({
        postId: input.postId,
        authorId: ctx.user.id,
        content: cleanContent,
        parentReplyId: input.parentReplyId,
      });
      // Fire-and-forget fan-out: mentions, post author, parent-reply author,
      // thread followers. Never blocks the mutation response.
      handleForumReplyCreated({
        replyId,
        postId: input.postId,
        parentReplyId: input.parentReplyId ?? null,
        authorId: ctx.user.id,
        content: cleanContent,
      }).catch((err) => console.error(`[forum.createReply] notify fan-out failed for ${replyId}`, err));
      // Item 16: if this thread is a ReGen Ship Quest thread, posting proof
      // here awards the action (auto) or opens it for crew approval. Dynamic
      // import avoids a load-time cycle with the ship router; fire-and-forget so
      // it never blocks the reply.
      void import("./ship")
        .then((m) => m.awardQuestFromForumReply(ctx.user.id, input.postId, replyId))
        .catch((err) => console.error(`[forum.createReply] quest award failed for reply ${replyId}`, err));
      return { id: replyId };
    }),

  // Toggle like on post or reply (auth required)
  toggleLike: writingProcedure
    .input(z.object({
      postId: z.number().optional(),
      replyId: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (!input.postId && !input.replyId) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Must specify postId or replyId' });
      }
      const liked = await db.toggleForumLike(ctx.user.id, input.postId, input.replyId);
      return { liked };
    }),

  // Update a post (author or admin)
  updatePost: writingProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().min(1).max(300),
      content: z.string().min(1).max(50000),
      generatedImageUrl: z.string().max(512).nullable().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const post = await db.getForumPost(input.id, { includeHidden: true });
      if (!post) throw new TRPCError({ code: 'NOT_FOUND' });
      const isAdminOrSuper = ctx.user.role === 'admin' || ctx.user.role === 'superadmin';
      if (post.authorId !== ctx.user.id && !isAdminOrSuper) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Not authorized to edit this post' });
      }
      // Same sanitizer chokepoint as createPost (edits previously bypassed it).
      const cleanTitle = sanitizeInput(input.title);
      const cleanContent = sanitizeInput(input.content);
      const updateData: any = { title: cleanTitle, content: cleanContent };
      if (input.generatedImageUrl !== undefined) updateData.generatedImageUrl = input.generatedImageUrl;
      await db.updateForumPost(input.id, updateData);
      // Re-parse mentions; only handles new to this post notify (unique key
      // in forum_mentions makes the re-parse idempotent).
      handleForumPostEdited({
        postId: input.id,
        authorId: post.authorId,
        title: cleanTitle,
        content: cleanContent,
      }).catch((err) => console.error(`[forum.updatePost] notify fan-out failed for ${input.id}`, err));
      return { success: true };
    }),

  // Delete a post (author or admin)
  deletePost: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const post = await db.getForumPost(input.id, { includeHidden: true });
      if (!post) throw new TRPCError({ code: 'NOT_FOUND' });
      const isAdminOrSuper = ctx.user.role === 'admin' || ctx.user.role === 'superadmin';
      if (post.authorId !== ctx.user.id && !isAdminOrSuper) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Not authorized' });
      }
      await db.deleteForumPost(input.id);
      return { success: true };
    }),

  // Delete a reply (author, admin, or moderator)
  deleteReply: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const reply = await db.getForumReply(input.id);
      if (!reply) throw new TRPCError({ code: 'NOT_FOUND' });
      const isMod = await db.isForumModerator(ctx.user.id);
      const isAdminOrSuper = ctx.user.role === 'admin' || ctx.user.role === 'superadmin';
      const isAuthor = reply.authorId === ctx.user.id;
      // Authorization: author OR moderator OR admin/superadmin. Without this
      // explicit check the procedure was a wide-open "delete any reply" hole
      // (any signed-in user could DELETE any other user's reply). Found in
      // 2026-04-25 deep security audit.
      if (!isAuthor && !isMod && !isAdminOrSuper) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Not authorized to delete this reply' });
      }
      await db.deleteForumReply(input.id);
      return { success: true };
    }),

  // Report a post or reply
  report: protectedProcedure
    .input(z.object({
      postId: z.number().optional(),
      replyId: z.number().optional(),
      reason: z.enum(['spam', 'harassment', 'inappropriate', 'misinformation', 'other']),
      details: z.string().max(1000).optional(),
      severity: z.enum(['soft', 'hard']).default('soft'),
    }))
    .mutation(async ({ ctx, input }) => {
      const id = await db.createForumReport({
        reporterId: ctx.user.id,
        postId: input.postId,
        replyId: input.replyId,
        reason: input.reason,
        details: input.details,
        severity: input.severity,
      });
      return { id };
    }),

  // Pin/unpin a post (admin or moderator)
  togglePin: protectedProcedure
    .input(z.object({ postId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const isMod = await db.isForumModerator(ctx.user.id);
      if (!isAdminRole(ctx.user.role) && !isMod) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Only moderators can pin posts' });
      }
      const pinned = await db.togglePinPost(input.postId);
      return { pinned };
    }),

  // Lock/unlock a post (admin or moderator)
  toggleLock: protectedProcedure
    .input(z.object({ postId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const isMod = await db.isForumModerator(ctx.user.id);
      if (!isAdminRole(ctx.user.role) && !isMod) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Only moderators can lock posts' });
      }
      const locked = await db.toggleLockPost(input.postId);
      return { locked };
    }),

  // Check if user is moderator
  isModerator: publicProcedure
    .input(z.object({ userId: z.number() }))
    .query(async ({ input }) => {
      return { isModerator: await db.isForumModerator(input.userId) };
    }),

  // Check if user is banned
  isBanned: publicProcedure
    .input(z.object({ userId: z.number() }))
    .query(async ({ input }) => {
      return { isBanned: await db.isUserBanned(input.userId) };
    }),

  // Get user profile
  userProfile: publicProcedure
    .input(z.object({ userId: z.number() }))
    .query(async ({ input }) => {
      const [user, profile, stats, recentPosts, recentReplies] = await Promise.all([
        db.getUserById(input.userId),
        db.getForumProfile(input.userId), // unified model (playerProfiles) as of 0169
        db.getUserForumStats(input.userId),
        db.getUserRecentPosts(input.userId, 5),
        db.getUserRecentReplies(input.userId, 5),
      ]);
      return {
        user: user ? { id: user.id, name: user.name, createdAt: user.createdAt } : null,
        profile,
        stats,
        recentPosts,
        recentReplies,
      };
    }),

  // Update own profile
  updateProfile: protectedProcedure
    .input(z.object({
      bio: z.string().max(500).optional(),
      location: z.string().max(255).optional(),
      website: z.string().max(500).optional(),
      preferredLanguage: z.string().max(10).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      await db.updateForumProfile(ctx.user.id, input);
      return { success: true };
    }),

  // Increment "I tried this" counter on a reply (auth required)
  incrementTriedThis: writingProcedure
    .input(z.object({ replyId: z.number() }))
    .mutation(async ({ input }) => {
      const count = await db.incrementReplyTriedThis(input.replyId);
      return { count };
    }),

  // C17: Posts filtered by bioregion
  postsByBioregion: publicProcedure
    .input(z.object({ bioregionId: z.number(), limit: z.number().default(50) }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) return [];
      const posts = await db2.select().from(forumPosts)
        .where(and(eq(forumPosts.bioregionId, input.bioregionId), eq(forumPosts.isHidden, false)))
        .orderBy(forumPosts.createdAt)
        .limit(input.limit);
      const authorsMap = await db.getUsersByIds(posts.map(p => p.authorId));
      return posts.map((post) => ({ ...post, authorName: authorsMap[post.authorId]?.name || 'Anonymous' }));
    }),

  reactions: router({
    // Toggle an emoji reaction on a post or reply
    toggle: writingProcedure
      .input(z.object({
        postId: z.number().optional(),
        replyId: z.number().optional(),
        emoji: z.enum(['✔️', '❤️', '🌱', '🔥', '💡', '🌍']),
      }))
      .mutation(async ({ ctx, input }) => {
        if (!input.postId && !input.replyId) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Must specify postId or replyId' });
        }
        const db2 = await getDb();
        if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'DB unavailable' });

        // Check if reaction already exists
        const existing = await db2.select()
          .from(postReactions)
          .where(
            sql`${postReactions.userId} = ${ctx.user.id}
              AND ${input.postId ? sql`${postReactions.postId} = ${input.postId}` : sql`${postReactions.postId} IS NULL`}
              AND ${input.replyId ? sql`${postReactions.replyId} = ${input.replyId}` : sql`${postReactions.replyId} IS NULL`}
              AND ${postReactions.emoji} = ${input.emoji}`
          )
          .limit(1);

        if (existing.length > 0) {
          // Unreact: delete the existing reaction
          await db2.delete(postReactions).where(eq(postReactions.id, existing[0].id));
          return { reacted: false };
        } else {
          // React: insert new reaction with reputation weight
          // Weight = 1.0 + (contribution percentile / 100)
          let weight = 1.0;
          try {
            const [profile] = await db2.execute(
              sql`SELECT contributionScore FROM player_profiles WHERE userId = ${ctx.user.id} LIMIT 1`
            ).then((r: any) => r[0] ?? []);
            if (profile?.contributionScore) {
              weight = 1.0 + (Number(profile.contributionScore) / 100);
            }
          } catch { /* default weight 1.0 */ }

          await db2.insert(postReactions).values({
            userId: ctx.user.id,
            postId: input.postId ?? null,
            replyId: input.replyId ?? null,
            emoji: input.emoji,
            reactionWeight: weight,
          });
          // Milestone notification (1st, 5th, 10th, 25th reaction), computed
          // at toggle time; never one notification per reaction.
          handleReactionAdded({
            actorId: ctx.user.id,
            postId: input.postId ?? null,
            replyId: input.replyId ?? null,
          }).catch((err) => console.error('[forum.reactions] milestone fan-out failed', err));
          return { reacted: true };
        }
      }),

    // Get reaction counts and current user's reactions for a post or reply
    get: publicProcedure
      .input(z.object({
        postId: z.number().optional(),
        replyId: z.number().optional(),
      }))
      .query(async ({ ctx, input }) => {
        const db2 = await getDb();
        if (!db2) return [];

        // Get all reactions for the target
        const rows = await db2.select()
          .from(postReactions)
          .where(
            sql`${input.postId ? sql`${postReactions.postId} = ${input.postId}` : sql`${postReactions.postId} IS NULL`}
              AND ${input.replyId ? sql`${postReactions.replyId} = ${input.replyId}` : sql`${postReactions.replyId} IS NULL`}`
          );

        // Get the current user from session if available
        const currentUserId = ctx.user?.id ?? null;

        // Aggregate by emoji
        const ALLOWED_EMOJIS = ['✔️', '❤️', '🌱', '🔥', '💡', '🌍'];
        const result = ALLOWED_EMOJIS.map(emoji => {
          const matching = rows.filter(r => r.emoji === emoji);
          return {
            emoji,
            count: matching.length,
            userReacted: currentUserId ? matching.some(r => r.userId === currentUserId) : false,
          };
        }).filter(r => r.count > 0);

        return result;
      }),
  }),

  // ─── Governance lifecycle ──────────────────────────────────────────────────

  // Move a thread into the Sensing stage (gated by tier, idempotent).
  enterSensing: protectedProcedure
    .input(z.object({ threadId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const dbd = await getDb();
      if (!dbd) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // Tier gate: read required tier from game_variables. citizenshipTier is
      // an enum STRING — the old compare pitted 'co_creator' against a number.
      const minTier = await getGameVariableOr("governance.sensing_min_citizen_tier", 0);
      const [profileRows] = await dbd.execute(
        sql`SELECT citizenshipTier FROM player_profiles WHERE userId = ${ctx.user.id} LIMIT 1`
      );
      const userTier = citizenshipTierRank((profileRows as any)?.[0]?.citizenshipTier);
      if (userTier < minTier) {
        throw new TRPCError({ code: "FORBIDDEN", message: "You need a higher citizenship tier to enter Sensing." });
      }
      const [updateResult]: any = await dbd.execute(
        sql`UPDATE forumPosts
            SET governanceStage = 'sensing',
                sensingStartedAt = COALESCE(sensingStartedAt, NOW()),
                sensingStartedBy = COALESCE(sensingStartedBy, ${ctx.user.id})
            WHERE id = ${input.threadId} AND governanceStage = 'dialogue'`
      );
      // Notify thread followers only when the stage actually transitioned
      // (the WHERE clause makes repeat calls no-ops).
      if ((updateResult?.affectedRows ?? 0) > 0) {
        handleGovernanceStage({
          postId: input.threadId,
          stage: 'sensing',
          actorId: ctx.user.id,
        }).catch((err) => console.error('[forum.enterSensing] notify fan-out failed', err));
      }
      return { ok: true };
    }),

  // Undo of enterSensing, participation-aware. Silent while the starter is the
  // only voice; once anyone else has set a perspective, the return is recorded
  // as a visible reply on the thread. Only the starter or an admin can return.
  returnToDialogue: protectedProcedure
    .input(z.object({ threadId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const dbd = await getDb();
      if (!dbd) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const post = await db.getForumPost(input.threadId, { includeHidden: true });
      if (!post) throw new TRPCError({ code: "NOT_FOUND", message: "Thread not found" });
      if ((post as any).governanceStage !== "sensing") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Only a thread in Sensing can return to dialogue." });
      }
      const isAdminOrSuper = ctx.user.role === "admin" || ctx.user.role === "superadmin";
      if ((post as any).sensingStartedBy !== ctx.user.id && !isAdminOrSuper) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the person who started Sensing (or an admin) can return this thread to dialogue." });
      }
      // Distinct voices other than the person undoing
      const [otherRows] = await dbd.execute(
        sql`SELECT COUNT(DISTINCT userId) AS others
            FROM forumPerspectives
            WHERE threadId = ${input.threadId} AND userId != ${ctx.user.id}`
      );
      const others = Number((otherRows as any)?.[0]?.others ?? 0);
      await dbd.execute(
        sql`UPDATE forumPosts
            SET governanceStage = 'dialogue',
                sensingStartedAt = NULL,
                sensingStartedBy = NULL
            WHERE id = ${input.threadId} AND governanceStage = 'sensing'`
      );
      // Perspectives are kept; they reappear if Sensing restarts.
      if (others > 0) {
        await db.createForumReply({
          postId: input.threadId,
          authorId: ctx.user.id,
          content: `Returned this thread to dialogue. ${others === 1 ? "One person had" : `${others} people had`} shared a perspective; those perspectives are kept and will show again if sensing restarts.`,
        });
      }
      return { ok: true, logged: others > 0 };
    }),

  // Deterministic convergence snapshot for the Sensing summary panel.
  getSensingSummary: publicProcedure
    .input(z.object({ threadId: z.number() }))
    .query(async ({ input }) => {
      const dbd = await getDb();
      if (!dbd) return { perspectives: [], topReplies: [], openQuestions: [], timeline: null };
      const thread = await db.getForumPostSnapshot(input.threadId);
      if (!thread) return { perspectives: [], topReplies: [], openQuestions: [], timeline: null };

      // Perspective tallies
      const [perspRows] = await dbd.execute(
        sql`SELECT perspective,
                   COUNT(*) AS count,
                   SUM(weight) AS weightedTotal
            FROM forumPerspectives
            WHERE threadId = ${input.threadId}
            GROUP BY perspective`
      );

      // Top 5 replies by weighted reaction total
      const [topReplyRows] = await dbd.execute(
        sql`SELECT fr.id, fr.content, fr.authorId,
                   COALESCE(SUM(pr.reactionWeight), 0) AS weightedReactions
            FROM forumReplies fr
            LEFT JOIN postReactions pr ON pr.targetId = fr.id AND pr.targetType = 'reply'
            WHERE fr.postId = ${input.threadId} AND fr.isHidden = 0
            GROUP BY fr.id, fr.content, fr.authorId
            ORDER BY weightedReactions DESC
            LIMIT 5`
      );

      // Open questions: flagged replies + heuristic (ends with ?)
      const [openQuestionRows] = await dbd.execute(
        sql`SELECT id, content, authorId FROM forumReplies
            WHERE postId = ${input.threadId}
              AND isHidden = 0
              AND (isOpenQuestion = 1 OR content LIKE '%?')
            ORDER BY createdAt ASC
            LIMIT 10`
      );

      // Timeline
      const [timelineRows] = await dbd.execute(
        sql`SELECT
              p.createdAt AS startedAt,
              COUNT(r.id) AS replyCount,
              COUNT(DISTINCT r.authorId) AS participantCount
            FROM forumPosts p
            LEFT JOIN forumReplies r ON r.postId = p.id AND r.isHidden = 0
            WHERE p.id = ${input.threadId} AND p.isHidden = 0
            GROUP BY p.id, p.createdAt`
      );

      return {
        perspectives: (perspRows as any) ?? [],
        topReplies: (topReplyRows as any) ?? [],
        openQuestions: (openQuestionRows as any) ?? [],
        timeline: (timelineRows as any)?.[0] ?? null,
      };
    }),

  // Flag a reply as an open question (author or moderator only).
  setReplyOpenQuestion: protectedProcedure
    .input(z.object({ replyId: z.number(), isOpenQuestion: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const dbd = await getDb();
      if (!dbd) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [replyRows] = await dbd.execute(
        sql`SELECT authorId FROM forumReplies WHERE id = ${input.replyId} LIMIT 1`
      );
      const authorId = (replyRows as any)?.[0]?.authorId;
      const isAdmin = ctx.user.role === "admin" || ctx.user.role === "superadmin";
      if (authorId !== ctx.user.id && !isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the author or an admin can flag this." });
      }
      await dbd.execute(
        sql`UPDATE forumReplies SET isOpenQuestion = ${input.isOpenQuestion ? 1 : 0} WHERE id = ${input.replyId}`
      );
      return { ok: true };
    }),

  // ─── Perspectives sub-router ───────────────────────────────────────────────
  perspectives: router({
    // Upsert the calling user's current perspective on a thread.
    set: protectedProcedure
      .input(z.object({
        threadId: z.number(),
        perspective: z.enum(["support", "can_live_with", "see_differently", "need_to_understand", "serious_concern"]),
      }))
      .mutation(async ({ ctx, input }) => {
        const dbd = await getDb();
        if (!dbd) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        // Reputation weight: use regenBalance as a simple proxy (same source as reaction weight)
        const [profileRows] = await dbd.execute(
          sql`SELECT regenBalance FROM player_profiles WHERE userId = ${ctx.user.id} LIMIT 1`
        );
        const weight = Math.max(1, Math.log1p((profileRows as any)?.[0]?.regenBalance ?? 0));
        await dbd.execute(
          sql`INSERT INTO forumPerspectives (threadId, userId, perspective, weight, createdAt, updatedAt)
              VALUES (${input.threadId}, ${ctx.user.id}, ${input.perspective}, ${weight}, NOW(), NOW())
              ON DUPLICATE KEY UPDATE perspective = ${input.perspective}, weight = ${weight}, updatedAt = NOW()`
        );
        return { ok: true };
      }),

    // Get perspective tallies and the caller's current stance.
    get: publicProcedure
      .input(z.object({ threadId: z.number() }))
      .query(async ({ ctx, input }) => {
        const dbd = await getDb();
        if (!dbd) return { tallies: [], myPerspective: null };
        const [rows] = await dbd.execute(
          sql`SELECT perspective, COUNT(*) AS count, SUM(weight) AS weightedTotal
              FROM forumPerspectives WHERE threadId = ${input.threadId}
              GROUP BY perspective`
        );
        let myPerspective: string | null = null;
        if (ctx.user) {
          const [mine] = await dbd.execute(
            sql`SELECT perspective FROM forumPerspectives
                WHERE threadId = ${input.threadId} AND userId = ${ctx.user.id} LIMIT 1`
          );
          myPerspective = (mine as any)?.[0]?.perspective ?? null;
        }
        return { tallies: (rows as any) ?? [], myPerspective };
      }),
  }),
});

export const moderationRouter = router({
  // Submit a report (any authenticated user)
  submitReport: protectedProcedure
    .input(z.object({
      postId: z.number().optional(),
      replyId: z.number().optional(),
      /** About the other person in one of their private conversations. */
      conversationId: z.number().optional(),
      reason: z.enum(["spam", "harassment", "inappropriate", "misinformation", "other"]).default("inappropriate"),
      details: z.string().max(500).optional(),
      severity: z.enum(["soft", "hard"]).default("soft"),
    }))
    .mutation(async ({ ctx, input }) => {
      let details = input.details;
      if (input.conversationId) {
        const other = await otherPersonIn(input.conversationId, ctx.user.id);
        if (!other) throw new TRPCError({ code: "FORBIDDEN", message: "You can only report a conversation you are in." });
        // The team gets who it is about and what the reporter says, never the messages.
        details = `About ${other.name || "a member"} (user ID ${other.id}), in private messages. ${input.details ?? ""}`.trim();
      }
      await db.createForumReport({
        reporterId: ctx.user.id,
        postId: input.postId,
        replyId: input.replyId,
        reason: input.reason,
        details,
        severity: input.severity,
      });
      return { success: true };
    }),

  // List reports (admin/mod only)
  reports: protectedProcedure
    .input(z.object({ status: z.string().optional() }))
    .query(async ({ ctx, input }) => {
      const isMod = await db.isForumModerator(ctx.user.id);
      if (!isAdminRole(ctx.user.role) && !isMod) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }
      const reports = await db.listForumReports(input.status);
      const authorsMap = await db.getUsersByIds(reports.map(r => r.reporterId));
      return reports.map((r) => ({ ...r, reporterName: authorsMap[r.reporterId]?.name || 'Unknown' }));
    }),

  // Update report status
  updateReport: protectedProcedure
    .input(z.object({
      id: z.number(),
      status: z.enum(['reviewed', 'dismissed', 'actioned']),
    }))
    .mutation(async ({ ctx, input }) => {
      const isMod = await db.isForumModerator(ctx.user.id);
      if (!isAdminRole(ctx.user.role) && !isMod) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }
      await db.updateReportStatus(input.id, input.status, ctx.user.id);
      return { success: true };
    }),

  // Hidden posts and replies. Admins can read them here and put them back.
  hidden: adminProcedure.query(async () => {
    const [posts, replies] = await Promise.all([
      db.listHiddenForumPosts(),
      db.listHiddenForumReplies(),
    ]);
    return {
      posts,
      replies: replies.map((reply) => ({
        ...reply,
        excerpt: reply.content.replace(/\s+/g, " ").trim().slice(0, 160),
      })),
    };
  }),

  setHidden: adminProcedure
    .input(z.object({
      target: z.enum(["post", "reply"]),
      id: z.number().int().positive(),
      hidden: z.boolean(),
    }))
    .mutation(async ({ input }) => {
      await db.setForumHidden(input.target, input.id, input.hidden);
      return { ok: true };
    }),

  // List moderators (admin only)
  moderators: adminProcedure.query(async () => {
    const mods = await db.listForumModerators();
    const usersMap = await db.getUsersByIds(mods.map(m => m.userId));
    return mods.map((m) => ({ ...m, userName: usersMap[m.userId]?.name || 'Unknown', userEmail: usersMap[m.userId]?.email || '' }));
  }),

  // Add moderator (admin only)
  addModerator: adminProcedure
    .input(z.object({ userId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await db.addForumModerator(input.userId, ctx.user.id);
      return { success: true };
    }),

  // Remove moderator (admin only)
  removeModerator: adminProcedure
    .input(z.object({ userId: z.number() }))
    .mutation(async ({ input }) => {
      await db.removeForumModerator(input.userId);
      return { success: true };
    }),

  // Ban user (admin/mod)
  banUser: protectedProcedure
    .input(z.object({
      userId: z.number(),
      reason: z.string().max(500).optional(),
      days: z.number().optional(), // null = permanent
    }))
    .mutation(async ({ ctx, input }) => {
      const isMod = await db.isForumModerator(ctx.user.id);
      if (!isAdminRole(ctx.user.role) && !isMod) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }
      // A ban stops somebody from writing until it is lifted, so nobody sets
      // one on the people who would have to lift it.
      if (ctx.user.role !== "superadmin" && isAdminRole((await db.getUserById(input.userId))?.role)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the owner can ban an admin." });
      }
      const expiresAt = input.days ? new Date(Date.now() + input.days * 86400000) : undefined;
      await db.banUser(input.userId, ctx.user.id, input.reason, expiresAt);
      return { success: true };
    }),

  // Unban user (admin/mod)
  unbanUser: protectedProcedure
    .input(z.object({ userId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const isMod = await db.isForumModerator(ctx.user.id);
      if (!isAdminRole(ctx.user.role) && !isMod) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }
      await db.unbanUser(input.userId);
      return { success: true };
    }),

  // List banned users
  bannedUsers: protectedProcedure.query(async ({ ctx }) => {
    const isMod = await db.isForumModerator(ctx.user.id);
    if (!isAdminRole(ctx.user.role) && !isMod) {
      throw new TRPCError({ code: 'FORBIDDEN' });
    }
    const bans = await db.listBannedUsers();
    const allIds = bans.flatMap(b => [b.userId, b.bannedBy]);
    const usersMap = await db.getUsersByIds(allIds);
    return bans.map((b) => ({ ...b, userName: usersMap[b.userId]?.name || 'Unknown', bannedByName: usersMap[b.bannedBy]?.name || 'Unknown' }));
  }),
});

/** A notification as served to the client: the raw row plus actor identity
 * and grouping ("3 new replies on X" collapses to one item). */
export interface NotificationListItem {
  id: number;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  isRead: number;
  postId: number | null;
  replyId: number | null;
  createdAt: Date;
  actor: { id: number; name: string; avatarUrl: string | null } | null;
  /** Total collapsed events (1 = not grouped). */
  groupCount: number;
  /** Up to 3 distinct actors across the group, newest first. */
  actors: { id: number; name: string; avatarUrl: string | null }[];
}

/** Types that collapse into one bell item per (type, postId) within a page. */
const GROUPABLE_TYPES = new Set(["thread_followed_activity", "forum_reply"]);
const GROUP_WINDOW_MS = 24 * 60 * 60 * 1000;

export const notificationsRouter = router({
  // Cursor-paginated notifications, actor-enriched and grouped.
  list: protectedProcedure
    .input(z.object({
      cursor: z.number().optional(), // last notification ID seen
      limit: z.number().min(1).max(100).default(20),
      unreadOnly: z.boolean().optional(),
      types: z.array(z.string()).optional(), // filter chips on /notifications
    }).optional())
    .query(async ({ ctx, input }) => {
      const limit = input?.limit ?? 20;
      const db2 = await getDb();
      if (!db2) return { items: [] as NotificationListItem[], nextCursor: null as number | null };

      const conditions = [eq(notifications.userId, ctx.user.id)];
      if (input?.cursor !== undefined) conditions.push(sql`${notifications.id} < ${input.cursor}`);
      if (input?.unreadOnly) conditions.push(eq(notifications.isRead, 0));
      if (input?.types && input.types.length > 0) {
        conditions.push(sql`${notifications.type} IN (${sql.join(input.types.map(t => sql`${t}`), sql`, `)})`);
      }

      const rows = await db2.select().from(notifications)
        .where(and(...conditions))
        .orderBy(desc(notifications.id))
        .limit(limit + 1);

      const hasMore = rows.length > limit;
      const page = hasMore ? rows.slice(0, limit) : rows;
      const nextCursor = hasMore && page.length > 0 ? page[page.length - 1].id : null;

      // Actor enrichment in two batch queries.
      const actorIds = [...new Set(page.map(r => r.actorId).filter((x): x is number => !!x))];
      const [actorsMap, profilesMap] = await Promise.all([
        db.getUsersByIds(actorIds),
        db.getPlayerProfilesByUserIds(actorIds),
      ]);
      const actorOf = (actorId: number | null) => {
        if (!actorId) return null;
        const u = actorsMap[actorId];
        if (!u) return null;
        return { id: actorId, name: u.name || 'Someone', avatarUrl: profilesMap[actorId]?.avatarUrl ?? null };
      };

      // Collapse same-(type, postId) rows within 24h into one item.
      const items: NotificationListItem[] = [];
      const groupIndex = new Map<string, number>();
      for (const r of page) {
        const actor = actorOf(r.actorId);
        const groupable = GROUPABLE_TYPES.has(r.type) && r.postId;
        const key = groupable ? `${r.type}:${r.postId}` : null;
        if (key && groupIndex.has(key)) {
          const item = items[groupIndex.get(key)!];
          if (new Date(item.createdAt).getTime() - new Date(r.createdAt).getTime() < GROUP_WINDOW_MS) {
            item.groupCount += 1;
            if (actor && item.actors.length < 3 && !item.actors.some(a => a.id === actor.id)) {
              item.actors.push(actor);
            }
            if (!r.isRead) item.isRead = 0;
            continue;
          }
        }
        const item: NotificationListItem = {
          id: r.id,
          type: r.type,
          title: r.title,
          body: r.body,
          link: r.link,
          isRead: r.isRead,
          postId: r.postId,
          replyId: r.replyId,
          createdAt: r.createdAt,
          actor,
          groupCount: 1,
          actors: actor ? [actor] : [],
        };
        if (key) groupIndex.set(key, items.length);
        items.push(item);
      }

      return { items, nextCursor };
    }),

  // Get unread count
  unreadCount: protectedProcedure.query(async ({ ctx }) => {
    return await db.getUnreadNotificationCount(ctx.user.id);
  }),

  // Mark notification as read
  markRead: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await db.markNotificationAsRead(input.id, ctx.user.id);
      return { success: true };
    }),

  // Mark all notifications as read
  markAllRead: protectedProcedure.mutation(async ({ ctx }) => {
    await db.markAllNotificationsAsRead(ctx.user.id);
    return { success: true };
  }),

  // Mark every notification for one thread as read (used when a grouped
  // bell item is opened).
  markThreadRead: protectedProcedure
    .input(z.object({ postId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db2 = await getDb();
      if (!db2) return { success: false };
      await db2.update(notifications)
        .set({ isRead: 1 })
        .where(and(eq(notifications.userId, ctx.user.id), eq(notifications.postId, input.postId)));
      return { success: true };
    }),

  // Delete notification
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await db.deleteNotification(input.id, ctx.user.id);
      return { success: true };
    }),

  // ─── Thread subscriptions (follow / mute a thread) ─────────────────────────
  subscriptions: router({
    // Follow or unfollow-by-mute a thread. Upserts the subscription row:
    // following=true subscribes (reason manual), muted=true keeps the row but
    // silences thread_followed_activity (direct mentions still notify).
    set: protectedProcedure
      .input(z.object({ postId: z.number(), muted: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        const db2 = await getDb();
        if (!db2) return { success: false };
        await db2.insert(forumSubscriptions)
          .values({ userId: ctx.user.id, postId: input.postId, reason: 'manual', muted: input.muted ? 1 : 0 })
          .onDuplicateKeyUpdate({ set: { muted: input.muted ? 1 : 0 } });
        return { success: true };
      }),

    // The caller's subscription for one thread (null when not following).
    forThread: protectedProcedure
      .input(z.object({ postId: z.number() }))
      .query(async ({ ctx, input }) => {
        const db2 = await getDb();
        if (!db2) return null;
        const rows = await db2.select().from(forumSubscriptions)
          .where(and(eq(forumSubscriptions.userId, ctx.user.id), eq(forumSubscriptions.postId, input.postId)))
          .limit(1);
        return rows[0] ?? null;
      }),

    listMine: protectedProcedure.query(async ({ ctx }) => {
      const db2 = await getDb();
      if (!db2) return [];
      const rows = await db2.select({
        id: forumSubscriptions.id,
        postId: forumSubscriptions.postId,
        reason: forumSubscriptions.reason,
        muted: forumSubscriptions.muted,
        createdAt: forumSubscriptions.createdAt,
        postTitle: forumPosts.title,
      }).from(forumSubscriptions)
        .leftJoin(forumPosts, eq(forumPosts.id, forumSubscriptions.postId))
        .where(eq(forumSubscriptions.userId, ctx.user.id))
        .orderBy(desc(forumSubscriptions.createdAt))
        .limit(200);
      return rows;
    }),
  }),

  // ─── Person-level mutes ────────────────────────────────────────────────────
  mutes: router({
    set: protectedProcedure
      .input(z.object({
        mutedUserId: z.number(),
        scope: z.enum(['notifications', 'feed', 'both']).default('both'),
      }))
      .mutation(async ({ ctx, input }) => {
        if (input.mutedUserId === ctx.user.id) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'You cannot mute yourself' });
        }
        const db2 = await getDb();
        if (!db2) return { success: false };
        await db2.insert(forumUserMutes)
          .values({ userId: ctx.user.id, mutedUserId: input.mutedUserId, scope: input.scope })
          .onDuplicateKeyUpdate({ set: { scope: input.scope } });
        return { success: true };
      }),

    remove: protectedProcedure
      .input(z.object({ mutedUserId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const db2 = await getDb();
        if (!db2) return { success: false };
        await db2.delete(forumUserMutes)
          .where(and(eq(forumUserMutes.userId, ctx.user.id), eq(forumUserMutes.mutedUserId, input.mutedUserId)));
        return { success: true };
      }),

    listMine: protectedProcedure.query(async ({ ctx }) => {
      const db2 = await getDb();
      if (!db2) return [];
      const rows = await db2.select().from(forumUserMutes)
        .where(eq(forumUserMutes.userId, ctx.user.id))
        .orderBy(desc(forumUserMutes.createdAt));
      const usersMap = await db.getUsersByIds(rows.map(r => r.mutedUserId));
      return rows.map(r => ({
        ...r,
        mutedUserName: usersMap[r.mutedUserId]?.name || 'Unknown',
        mutedUserHandle: usersMap[r.mutedUserId]?.handle || null,
      }));
    }),
  }),

  // ─── Web push subscriptions (Phase 1B) ─────────────────────────────────────
  push: router({
    // VAPID public key for pushManager.subscribe. Public: the key is not a
    // secret, and the client needs it before sign-in state settles.
    publicKey: publicProcedure.query(async () => {
      const { getVapidPublicKey, isPushConfigured } = await import("../lib/push");
      return { key: getVapidPublicKey(), enabled: isPushConfigured() };
    }),

    subscribe: protectedProcedure
      .input(z.object({
        endpoint: z.string().url().max(500),
        p256dh: z.string().min(1).max(255),
        auth: z.string().min(1).max(255),
        userAgent: z.string().max(255).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { saveSubscription } = await import("../lib/push");
        await saveSubscription({ userId: ctx.user.id, ...input });
        return { success: true };
      }),

    unsubscribe: protectedProcedure
      .input(z.object({ endpoint: z.string().url().max(500) }))
      .mutation(async ({ ctx, input }) => {
        const { removeSubscription } = await import("../lib/push");
        await removeSubscription(ctx.user.id, input.endpoint);
        return { success: true };
      }),

    status: protectedProcedure.query(async ({ ctx }) => {
      const { countSubscriptions, isPushConfigured } = await import("../lib/push");
      return {
        configured: isPushConfigured(),
        subscriptions: await countSubscriptions(ctx.user.id),
      };
    }),
  }),

  // ─── Notification preferences ─────────────────────────────────────────────
  // Stored on the player profile, or on the users row for an account with no
  // profile. Read and written only through getStoredNotificationPrefs and
  // saveNotificationPrefs (server/lib/notification-email.ts).
  prefs: router({
    get: protectedProcedure.query(async ({ ctx }) => {
      const { resolvePrefs, getStoredNotificationPrefs } = await import("../lib/notification-email");
      const profile = (await db.getPlayerProfileByUserId(ctx.user.id)) ?? null;
      return {
        ...resolvePrefs(await getStoredNotificationPrefs(ctx.user.id, profile)),
        emailDigestFrequency: profile?.emailDigestFrequency ?? 'monthly',
      };
    }),

    set: protectedProcedure
      .input(z.object({
        mentionsEmail: z.enum(['immediate', 'daily', 'off']).optional(),
        repliesEmail: z.enum(['immediate', 'daily', 'off']).optional(),
        gratitudeEmail: z.enum(['daily', 'off']).optional(),
        forumInApp: z.boolean().optional(),
        campaignsEmail: z.enum(['immediate', 'daily', 'off']).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { saveNotificationPrefs } = await import("../lib/notification-email");
        // Anyone signed in can save, profile or not. The merge keeps the
        // legacy toggles (communityUpdates, questAnnouncements,
        // governanceUpdates) and the *Push keys. A failed save throws, never
        // { success: false }: the page shows "Saved" on any non-error answer.
        const merged = await saveNotificationPrefs(ctx.user.id, input);
        return { success: true, prefs: merged };
      }),
  }),
});

export const projectJoinRequestsRouter = router({
  // Public: anyone can submit a join request (comes from /connect form)
  create: publicProcedure
    .input(z.object({
      submitterName: z.string().min(1),
      submitterEmail: z.string().email(),
      submitterMessage: z.string().optional(),
      targetType: z.enum(["land_project", "alliance_org"]),
      targetId: z.string().min(1),
      targetName: z.string().min(1),
      connectInquiryId: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      // Find approved steward for this org (if any)
      const claims = await db.getAllOrgClaims();
      const approved = claims.find(
        c => c.orgId === input.targetId && c.status === 'approved'
      );
      const id = await db.createProjectJoinRequest({
        ...input,
        stewardUserId: approved?.userId ?? null,
      });
      return { id };
    }),

  // Steward: see requests routed to them
  myRequests: protectedProcedure.query(async ({ ctx }) => {
    return db.getJoinRequestsForSteward(ctx.user.id);
  }),

  // Admin: see all requests
  listAll: adminProcedure.query(async () => {
    return db.getAllJoinRequests();
  }),

  updateStatus: protectedProcedure
    .input(z.object({
      id: z.number(),
      status: z.enum(["pending", "reviewed", "accepted", "rejected"]),
    }))
    .mutation(async ({ ctx, input }) => {
      // Allow admin or the steward assigned to the request
      const all = await db.getAllJoinRequests();
      const req = all.find(r => r.id === input.id);
      if (!req) throw new TRPCError({ code: "NOT_FOUND" });
      if (!isAdminRole(ctx.user.role) && req.stewardUserId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      await db.updateJoinRequestStatus(input.id, input.status);
      return { ok: true };
    }),
});
