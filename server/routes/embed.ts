/**
 * Embeddable widget routes.
 * Lightweight HTML pages for external sites to embed via iframe.
 * No React, no heavy JS. Just styled HTML with live data.
 */
import type { Express, Request, Response } from "express";
import { getCampaignProgressInputs, getDb } from "../db";
import { campaigns, applications, events } from "../../drizzle/schema";
import { eq, desc, sql } from "drizzle-orm";
import { isPublicCampaign } from "../lib/project-steward";
import { decodeBasicEntities, escapeHtml } from "../../shared/htmlText";
import { computeCampaignProgress, progressBars, progressLines } from "../../shared/campaignProgress";
import { campaignRedirectTarget } from "../../shared/projectKey";
import { serverCurrencyFormatter } from "../lib/currency-format";
import { LIVE_PAUSE_NOTICE, LIVE_PAUSE_ONE } from "../../shared/livePause";
import { readLiveSessions, type SeasonStanding } from "../_core/crawler-content";
import { SEASON2_PAGE_WORDS } from "../_core/crawler-season";

const BASE_URL = "https://regencivics.earth";

/**
 * Every value that reaches these pages from a query string, a route param or a
 * campaign row is escaped before it goes into the HTML. The badge routes read
 * ?name=, ?player= and ?org= from the link itself, so an unescaped value let
 * anyone build a regencivics.earth link that rendered their own markup (a
 * <meta refresh> to another site, a fake form). The CSP nonce stops injected
 * scripts in current browsers; escaping stops the markup. Query values are
 * also capped, since a badge line has no use for more.
 */
const MAX_QUERY_TEXT = 80;
export function queryText(value: unknown, fallback: string): string {
  const text = typeof value === "string" ? value.trim().slice(0, MAX_QUERY_TEXT) : "";
  return escapeHtml(text || fallback);
}

function widgetShell(title: string, body: string, accentColor = "#7dd87d"): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} - ReGen Civics</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#1a472a;color:#fff;padding:16px;min-height:100vh;display:flex;flex-direction:column}
a{color:${accentColor};text-decoration:none}
a:hover{text-decoration:underline}
.widget{flex:1;display:flex;flex-direction:column;gap:12px}
.footer{margin-top:auto;padding-top:12px;border-top:1px solid rgba(255,255,255,0.1);display:flex;align-items:center;gap:6px;font-size:11px;color:rgba(255,255,255,0.4)}
.footer svg{width:14px;height:14px;fill:${accentColor}}
.bar-bg{height:8px;background:rgba(255,255,255,0.1);border-radius:4px;overflow:hidden}
.bar-fill{height:100%;border-radius:4px;transition:width 0.5s}
.badge{display:inline-block;padding:3px 10px;border-radius:20px;font-size:11px;font-weight:700}
</style>
</head>
<body>
<div class="widget">${body}</div>
<div class="footer">
<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 6v6l4 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
<a href="${BASE_URL}" target="_blank" rel="noopener">Powered by ReGen Civics</a>
</div>
</body>
</html>`;
}

function errorWidget(msg: string): string {
  return widgetShell("Error", `<p style="color:rgba(255,255,255,0.5);font-size:14px">${escapeHtml(msg)}</p>`);
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * The Season widget, for one reading of where the Season stands: its session
 * rows and its pause switch (readLiveSessions). "Live" is written only while
 * the reading says the sessions run, and the countdown only while a first
 * session has a date ahead. Through a pause the widget says so and points to
 * the recordings. With no answer it names the Season and nothing about its
 * sessions.
 */
export function seasonWidgetBody(season: Pick<SeasonStanding, "phase" | "next"> | null, now: Date): string {
  const phase = season?.phase ?? "unknown";
  const badge = (text: string) =>
    `<div class="badge" style="background:#7dd87d;color:#1a472a;font-size:14px;padding:6px 16px">${escapeHtml(text)}</div>`;
  const line = (text: string) => `<div style="font-size:14px;color:rgba(255,255,255,0.85)">${escapeHtml(text)}</div>`;

  let standing = "";
  let button = { href: "/seasons", label: "Learn More" };
  const recordings = { href: LIVE_PAUSE_NOTICE.recordingsHref, label: LIVE_PAUSE_NOTICE.recordingsLabel };
  if (phase === "running") {
    standing = badge("Season 2 is Live");
    button = { href: "/seasons", label: "Join Now" };
  } else if (phase === "before" && season?.next) {
    const hoursLeft = Math.max(0, Math.floor((season.next.start.getTime() - now.getTime()) / HOUR_MS));
    const cell = (n: number, unit: string) =>
      `<div style="text-align:center"><div style="font-size:28px;font-weight:700;color:#7dd87d">${n}</div><div style="font-size:10px;color:rgba(255,255,255,0.4)">${unit}</div></div>`;
    standing = `
<div style="display:flex;gap:12px;justify-content:center">
${cell(Math.floor(hoursLeft / 24), "days")}
${cell(hoursLeft % 24, "hours")}
</div>`;
  } else if (phase === "paused") {
    standing = line(LIVE_PAUSE_ONE.season2);
    button = recordings;
  } else if (phase === "between") {
    standing = line(`${SEASON2_PAGE_WORDS.betweenDates}.`);
    button = recordings;
  } else if (phase === "finished") {
    standing = line(`${SEASON2_PAGE_WORDS.finished}.`);
    button = recordings;
  }

  return `
<div style="text-align:center">
<div style="font-size:11px;color:#7dd87d;letter-spacing:2px;text-transform:uppercase;margin-bottom:8px">ReGen Civics</div>
<div style="font-size:18px;font-weight:700;margin-bottom:12px">Season 2 Incubator</div>
${standing}
<div style="margin-top:12px">
<a href="${BASE_URL}${button.href}" target="_blank" style="display:inline-block;padding:8px 20px;background:#7dd87d;color:#1a472a;border-radius:8px;font-weight:700;font-size:13px;text-decoration:none">
${escapeHtml(button.label)}
</a>
</div>
</div>`;
}

export function registerEmbedRoutes(app: Express) {

  // Campaign widget: the two-line reading (build spec 2026-09-25, section
  // 8.8), from the same helper as every other surface. In-kind first, then
  // money, each with a thin bar; one link to the project page. Stored
  // campaign text is entity-encoded once, so it is decoded before it is
  // escaped (no "&amp;amp;"), and a raw value can never become markup.
  app.get("/embed/campaign/:id", async (req: Request, res: Response) => {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.send(errorWidget("Invalid campaign ID"));

    const database = await getDb();
    if (!database) return res.send(errorWidget("Service unavailable"));

    const [campaign] = await database.select().from(campaigns).where(eq(campaigns.id, id)).limit(1);
    // Embeds are public: an unpublished campaign reads as not found.
    if (!campaign || !isPublicCampaign(campaign)) return res.send(errorWidget("Campaign not found"));

    const title = decodeBasicEntities(campaign.title || "Regenerative land project");
    const location = campaign.location ? decodeBasicEntities(campaign.location) : "";
    const input = (await getCampaignProgressInputs([campaign.id])).get(campaign.id) ?? { items: [], rows: [], lends: [], routes: [] };
    const progress = computeCampaignProgress({ campaign, ...input });
    const bars = progressBars(progress, serverCurrencyFormatter(campaign.currency), "compact");
    const href = `${BASE_URL}${campaignRedirectTarget(campaign, "", "")}`;
    const color = "#7dd87d";

    const bar = (b: { label: string; now: number; text: string }, fill: string) => `
<div style="font-size:13px;color:rgba(255,255,255,0.8)">${escapeHtml(b.text)}</div>
<div class="bar-bg" role="progressbar" aria-label="${escapeHtml(b.label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.max(0, Math.min(100, b.now))}" aria-valuetext="${escapeHtml(b.text)}"><div class="bar-fill" style="width:${Math.max(0, Math.min(100, b.now))}%;background:${fill}"></div></div>`;

    const body = `
<div style="font-size:18px;font-weight:700;line-height:1.3">${escapeHtml(title)}</div>
${location ? `<div style="font-size:13px;color:rgba(255,255,255,0.5)">${escapeHtml(location)}</div>` : ""}
${bar(bars.inKind, color)}
${bars.money ? bar(bars.money, "#d4a574") : `<div style="font-size:13px;color:rgba(255,255,255,0.8)">${escapeHtml(progressLines(progress, serverCurrencyFormatter(campaign.currency)).moneyShort)}</div>`}
<a href="${escapeHtml(href)}" target="_blank" rel="noopener" style="display:inline-block;padding:8px 20px;background:${color};color:#1a472a;border-radius:8px;font-weight:700;font-size:14px;text-align:center;text-decoration:none">See what's needed</a>`;

    res.set({ "Content-Type": "text/html", "Cache-Control": "public, max-age=3600" });
    res.send(widgetShell(title, body, color));
  });

  // Quest badge widget
  app.get("/embed/badge/quest/:questId", async (req: Request, res: Response) => {
    const questId = String(req.params.questId ?? "").slice(0, 16);
    const playerName = queryText(req.query.player, "A ReGen Player");
    const questName = queryText(req.query.name, `Quest ${questId}`);

    const body = `
<div style="text-align:center">
<div style="font-size:11px;color:#7dd87d;letter-spacing:2px;text-transform:uppercase;margin-bottom:8px">Quest Complete</div>
<div style="font-size:22px;font-weight:700;margin-bottom:6px">${questName}</div>
<div style="font-size:13px;color:rgba(255,255,255,0.6);margin-bottom:12px">Completed by ${playerName}</div>
<a href="${BASE_URL}/quest" target="_blank" style="display:inline-block;padding:8px 20px;background:#7dd87d;color:#1a472a;border-radius:8px;font-weight:700;font-size:13px;text-decoration:none">
Start Your Own Quest
</a>
</div>`;

    res.set({ "Content-Type": "text/html", "Cache-Control": "public, max-age=604800" });
    res.send(widgetShell("Quest Badge", body));
  });

  // Alliance partner badge widget
  app.get("/embed/badge/alliance", async (req: Request, res: Response) => {
    const orgName = queryText(req.query.org, "Alliance Partner");

    const body = `
<div style="text-align:center">
<div style="width:48px;height:48px;margin:0 auto 12px;border-radius:50%;background:#7dd87d20;display:flex;align-items:center;justify-content:center">
<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#7dd87d" stroke-width="2" stroke-linecap="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
</div>
<div style="font-size:11px;color:#7dd87d;letter-spacing:2px;text-transform:uppercase;margin-bottom:6px">Alliance Partner</div>
<div style="font-size:18px;font-weight:700;margin-bottom:4px">${orgName}</div>
<div style="font-size:12px;color:rgba(255,255,255,0.5);margin-bottom:12px">Building the ReGenerative Renaissance together</div>
<a href="${BASE_URL}/ally" target="_blank" style="display:inline-block;padding:8px 20px;background:#7dd87d;color:#1a472a;border-radius:8px;font-weight:700;font-size:13px;text-decoration:none">
Learn About the Alliance
</a>
</div>`;

    res.set({ "Content-Type": "text/html", "Cache-Control": "public, max-age=86400" });
    res.send(widgetShell("Alliance Partner", body));
  });

  // Season widget: the countdown before a Season, and where it stands after.
  app.get("/embed/season", async (_req: Request, res: Response) => {
    const { season } = await readLiveSessions();
    const body = seasonWidgetBody(season, new Date());

    // Five minutes, the time the reading itself is kept, so a page that embeds
    // this follows the pause switch soon after it is flipped.
    res.set({ "Content-Type": "text/html", "Cache-Control": "public, max-age=300" });
    res.send(widgetShell("Season 2", body));
  });

  // Embed code generator page (for admin to copy embed codes)
  app.get("/embed", (_req: Request, res: Response) => {
    const body = `
<div style="max-width:600px;margin:0 auto">
<h1 style="font-size:24px;font-weight:700;margin-bottom:8px">Embeddable Widgets</h1>
<p style="color:rgba(255,255,255,0.6);font-size:14px;margin-bottom:24px">Copy these embed codes to put ReGen Civics widgets on other websites.</p>

<h2 style="font-size:16px;font-weight:700;margin-bottom:8px;color:#7dd87d">Campaign Progress</h2>
<code style="display:block;background:rgba(0,0,0,0.3);padding:12px;border-radius:8px;font-size:12px;margin-bottom:20px;word-break:break-all">&lt;iframe src="${BASE_URL}/embed/campaign/1" width="320" height="240" frameborder="0"&gt;&lt;/iframe&gt;</code>

<h2 style="font-size:16px;font-weight:700;margin-bottom:8px;color:#7dd87d">Quest Badge</h2>
<code style="display:block;background:rgba(0,0,0,0.3);padding:12px;border-radius:8px;font-size:12px;margin-bottom:20px;word-break:break-all">&lt;iframe src="${BASE_URL}/embed/badge/quest/0?name=Fire&player=YourName" width="320" height="200" frameborder="0"&gt;&lt;/iframe&gt;</code>

<h2 style="font-size:16px;font-weight:700;margin-bottom:8px;color:#7dd87d">Alliance Badge</h2>
<code style="display:block;background:rgba(0,0,0,0.3);padding:12px;border-radius:8px;font-size:12px;margin-bottom:20px;word-break:break-all">&lt;iframe src="${BASE_URL}/embed/badge/alliance?org=YourOrg" width="320" height="220" frameborder="0"&gt;&lt;/iframe&gt;</code>

<h2 style="font-size:16px;font-weight:700;margin-bottom:8px;color:#7dd87d">Season Countdown</h2>
<code style="display:block;background:rgba(0,0,0,0.3);padding:12px;border-radius:8px;font-size:12px;margin-bottom:20px;word-break:break-all">&lt;iframe src="${BASE_URL}/embed/season" width="320" height="200" frameborder="0"&gt;&lt;/iframe&gt;</code>
</div>`;

    res.set({ "Content-Type": "text/html" });
    res.send(widgetShell("Embed Widgets", body));
  });
}
