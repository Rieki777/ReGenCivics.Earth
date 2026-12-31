# AI Visibility Log

Record of whether AI answer engines and search surfaces cite ReGen Civics and describe it correctly. Until 2026-08-15 a scheduled task wrote it. That task no longer exists. Each entry from 2026-12-23 on names the instrument that produced it. The plan behind it is `docs/planning/LLM_DISCOVERABILITY_PLAN.md`, section 8.

Read this newest-first. Each entry: results table (query | cited? | position/notes | who dominates), trend note vs the previous entry, and accuracy problems in how engines describe ReGen Civics.

**Status, 2026-12-23:** the scheduled task no longer exists and nothing was logged between 2026-08-15 and 2026-12-23. Version 2 of the plan (section 8, ADR-96) replaces the instrument with a daily audit of every host and a model panel scored against a facts source. From here on each entry names the instrument that produced it. The fifteen queries below continue on the same instrument as their own series. The new panel starts a separate one.

---

## 2026-12-31: Two readings after the generated `llms.txt`. 381 failing checks, twice

Instrument: `scripts/llm-audit/audit.mjs`, run by hand against the live sites on 2026-12-26 at 07:51 UTC (797 requests), 80 minutes after pull requests 358 and 359 went live, and again on 2026-12-31 at 21:44 UTC (801 requests). The daily run on GitHub counted 381 as well on its first day, 2026-12-26.

**Failing checks, by test of the plan.** Each cell is failing checks of checks run.

| Test | 2026-12-25, 21:03 UTC | 2026-12-26, 07:51 UTC | 2026-12-31, 21:44 UTC |
|---|---|---|---|
| A, readable | 338 of 2,334 | 348 of 2,465 | 348 of 2,491 |
| B, understandable | 28 of 720 | 18 of 756 | 18 of 759 |
| C, accurate | 20 of 17,391 | 12 of 19,666 | 12 of 19,717 |
| D, current | 18 of 2,147 | 3 of 2,392 | 3 of 2,413 |
| All four | 404 | 381 | 381 |

**By host on 2026-12-31.**

| Host | A | B | C | D |
|---|---|---|---|---|
| regencivics.earth | 310 | 18 | 2 | 2 |
| up.regencivics.earth | 25 | 0 | 1 | 0 |
| core.regencivics.earth | 9 | 0 | 0 | 1 |
| multiplayer.earth | 0 | 0 | 9 | 0 |
| The Village OS repository | 0 | no check | 0 | 0 |
| The one village on the hub's public list (the platform's own documents only) | 4 | 0 | no check | no check |

### What moved

1. **No check fails on an `llms` file, on any host.** Each of the three hosts answers `/llms.txt` with a file of its own, written by the server when it is asked. What the hub's file says about live sessions follows the pause switches, so D went from 18 to 3.
2. **The hub's file names what we run.** It says "Village OS by ReGen Civics" in full, links multiplayer.earth, and since 2026-12-28 carries the links to the code, the setup guide and the starter kit at release 1.7.0. B went from 28 to 18 and C from 20 to 12.
3. **A rose by ten, because more pages are measured.** The hub's file leads to `/map`, `/land` and `/bounties`, and United Planet's own sitemap lists its 41 public pages, 16 of them Council pages that give a plain reader no words. On the church's host A went from 17 to 9 as it began to answer for its own pages.
4. **One rule passes over one sentence.** The rule about a percentage in front of the word return matched a sentence on multiplayer.earth that speaks of a forest's yearly growth. A rule can now name the words it passes over and why (`except` in `facts.json`). The same figure anywhere else is a finding as before.

Between the two readings the count stood still at 381: the pass-over took one finding away, and one more address on multiplayer.earth names Village OS without its full name.

### The change drill (plan section 4.5, row 7.5)

The first two kinds of change, each timed on a real change.

| Kind of change | The change | When the served file showed it | Hand copy |
|---|---|---|---|
| A fact changed in a shared module | Pull request 359 merged on 2026-12-26 at 06:25 UTC: the hub's `llms.txt` gains the land projects | Its release was live at 06:30 UTC, and the file was read with the new lines at 06:38 UTC | None |
| A Village OS release | Release 1.7.0 was live on its first village on 2026-12-27 at 06:11 UTC | The hub's page and its `llms.txt` carried the 1.7.0 links on 2026-12-28 at 19:45 UTC, 37 hours later | One, by rule: the hub's pin moves by a commit, after a person has read the setup guide at the release's commit |

The first passes. The second took longer than the one day the drill allows, and its one step is a person's by rule. Still to be timed, each on its first real change: a pause flipped in the admin, a new post, a field added to a public feed, a tool added to the connector.

### The largest kinds left

- 155 pages keep their words inside `noscript` or a hidden block (row 2.11b), and 100 give a plain reader no words (rows 2.5a and 2.5b). `/map` is the first of them to be built.
- 64 pages answer with the home page's title (row 2.13).
- 21 made-up addresses in families such as `/blog/:slug` answer as if the page exists (row 2.12).
- 17 checks on the things we run fail: the two Learn articles that say what ReGen Civics is and how to integrate do not exist yet, and five official pages have no words in the page itself (rows 3.1, 3.2, 3.8 and 4.6).
- Two identity addresses are missing from the home page's structured data, and one structured data block that 227 addresses carry still tells people to join sessions that are paused (rows 3.4 and 1.14).
- Ten addresses name Village OS without "Village OS by ReGen Civics" or a link to its page: nine on multiplayer.earth and one on United Planet's host.
---

## 2026-12-25, evening: A third reading, after pull request 347. 404 failing checks

Instrument: `scripts/llm-audit/audit.mjs`, run by hand against the live sites on 2026-12-25 at 21:03 UTC (751 requests), a quarter of an hour after pull request 347 went live. The reading before it is the morning's, below.

**Failing checks, by test of the plan.** Each cell is failing checks of checks run.

| Test | 2026-12-25, 10:33 UTC | 2026-12-25, 21:03 UTC |
|---|---|---|
| A, readable | 345 of 2,338 | 338 of 2,334 |
| B, understandable | 30 of 720 | 28 of 720 |
| C, accurate | 27 of 17,391 | 20 of 17,391 |
| D, current | 18 of 2,147 | 18 of 2,147 |
| All four | 420 | 404 |

**By host at 21:03 UTC.**

| Host | A | B | C | D |
|---|---|---|---|---|
| regencivics.earth | 310 | 24 | 3 | 7 |
| up.regencivics.earth | 7 | 3 | 3 | 5 |
| core.regencivics.earth | 17 | 1 | 2 | 6 |
| multiplayer.earth | 0 | 0 | 9 | 0 |
| The Village OS repository | 0 | no check | 3 | 0 |
| The one village on the hub's public list (the platform's own documents only) | 4 | 0 | no check | no check |

### What moved

1. **An example campaign says it is one.** The five pages that named an example campaign without saying so (the four example pages and `/campaigns`) now say it, and `/campaigns` no longer tells a reader that campaigns are open while every one listed is an example. Under C the hub went from 10 failing checks to 3.
2. **Six pages carry a title of their own**: `/season2`, `/season-schedule`, `/showcase`, `/plays`, `/village-os` and `/village-os/host` each answered with the home page's title until today.
3. **`/village-os` names the software in full and carries its software node.** Three pages that gave a plain reader no words now give them: `/village-os`, `/village-os/host` and `/season-schedule`. Their words sit in the same hidden block as every other page's, so they move from "no words" to "words where some readers drop them" (plan row 2.11b).

The same day's change also took an invented project type and a doubled country off 22 real project pages. The audit holds no check for either, so the count does not show it. A hand reading of all 22 on the live site found none left.

### The largest kinds left

- 151 pages keep their words inside `noscript` or a hidden block (row 2.11b), and 84 give a plain reader no words (rows 2.5a and 2.5b).
- 22 made-up addresses in families such as `/blog/:slug` answer as if the page exists (row 2.12).
- 18 places say something the live state no longer backs. Most are the Season 2 lines in the two `llms` files, which the generated file replaces (rows 1.2, 1.14 and 4.1).
- The Village OS repository's README says the software speaks English only. Its correction is in the repository's next release.

---

## 2026-12-25: The audit's first two readings. 521 failing checks, then 420

Instrument: `scripts/llm-audit/audit.mjs`, run by hand by the llm-discoverability session against the live sites on 2026-12-24 (01:27 UTC, 735 requests) and on 2026-12-25 (10:33 UTC, 751 requests). It fetches every public address of six hosts the way a reader that runs no JavaScript does, and a fixed sample of pages under each assistant's crawler name. It asks no assistant a question. So it measures what machines can read on our sites and whether that is true and current. What assistants answer about us is the model panel's to measure, and the panel has not run yet.

**Failing checks, by test of the plan.** Each cell is failing checks of checks run.

| Test | 2026-12-24 | 2026-12-25 |
|---|---|---|
| A, readable | 397 of 2,275 | 345 of 2,338 |
| B, understandable | 35 of 720 | 30 of 720 |
| C, accurate | 65 of 17,383 | 27 of 17,391 |
| D, current | 24 of 2,105 | 18 of 2,147 |
| All four | 521 | 420 |

**By host on 2026-12-25.**

| Host | A | B | C | D |
|---|---|---|---|---|
| regencivics.earth | 317 | 26 | 10 | 7 |
| up.regencivics.earth | 7 | 3 | 3 | 5 |
| core.regencivics.earth | 17 | 1 | 2 | 6 |
| multiplayer.earth | 0 | 0 | 9 | 0 |
| The Village OS repository | 0 | no check | 3 | 0 |
| The one village on the hub's public list (the platform's own documents only) | 4 | 0 | no check | no check |

### What moved between the two readings

1. **multiplayer.earth reads as a site of its own.** Under A it went from 42 failing checks to 0, and under B from 5 to 0. Its pages carry their words, titles and canonical addresses in the page itself, and it serves its own `llms.txt` (plan row 2.10, with the site audit session's work on the pages). Of the 42 pages that named Village OS with no full name and no link, 8 are left.
2. **Every address our `llms.txt` points to is open in robots.txt** (6 failing checks to 0), and a made-up address under `/.well-known/` or `/embed/` answers 404 on all three hub hosts (pull request 341).
3. **Four blog posts are served with their sentences filled in** (pull request 329). The feed and the sitemap list the same posts (pull request 331), and on all three hub hosts the sitemap's dates differ from page to page.

### The largest kinds left on 2026-12-25

- 149 pages keep their words inside `noscript` or a hidden block, where some AI readers drop them (plan row 2.11b).
- 87 pages give a reader without JavaScript no words (rows 2.5a and 2.5b).
- 21 made-up addresses in families such as `/blog/:slug` and `/project/:key` answer as if the page exists (row 2.12).
- 18 places say something the live state no longer backs. Most are the Season 2 lines in the two `llms` files (rows 1.2 and 1.14).
- 9 of the things we run have no words on their official page, and 5 pages name an example campaign without saying it is one. Pull request 347 is the change for the second.
- The Village OS repository's README says the software speaks English only. Its correction is in the repository's next release.

### New since the first reading

- Four on United Planet's host: two new pages with their words in hidden blocks, one public page marked noindex, and one page that names Village OS without its full name.
- One on the hub: `/up` names the United Planet host as its own address.
- One on multiplayer.earth, of a kind the public report counts and does not print. A person read it: it is an example inside an essay's argument.

### What this reading does not say

Nothing here measures an assistant's answer. The fifteen queries of the entries below were not run again, and the model panel waits on a key (plan section 11, item 22). Until it runs, these numbers say how much of our sites a machine can read and trust, and the monthly hand check in the real apps is our only reading of what assistants say.

---

## 2026-12-23: One-off re-run for the plan rewrite. 0 of 15, and the instrument is the outlier

Instrument: the same WebSearch tool as August, one run per query, plus the same brand question put to Bing, DuckDuckGo and Brave directly. The llm-discoverability session ran it by hand while rewriting the plan. No schedule ran it.

**Cited count: 0 of 15, from 1 of 15 on 2026-08-15.** One run per query is a weak measurement, so read this as "no better than August".

**The brand query depends on who you ask.**

| Instrument | "what is ReGen Civics" | What else is on the page |
|---|---|---|
| WebSearch tool | regencivics.earth absent from 20 links | A Google Doc litepaper, a Google Slides guide, two Notion sites, then civic-education pages |
| Bing | 1st and 2nd (home, /game), 7th (a church page) | SEEDS pages, a Hypha page, a 2026 gathering listing, two YouTube playlists, one Odysee upload |
| DuckDuckGo | same order as Bing | same |
| Brave | 1st, and 18 of 20 results | Two SEEDS pages |

Bing and Brave are the indexes behind several assistants, so the August "regression" on this query was at least partly the tool. The 2022 layer around our own pages is real on every instrument.

Google was not measured. It needs Search Console or a signed-in browser, and Google's index is the one behind Gemini and AI Overviews.

### Web search results (WebSearch tool)

| Query | Cited? | Who dominates |
|---|---|---|
| what is ReGen Civics | No | Litepaper, slide guide, Notion sites, civic education |
| how to start an ecovillage | No | ic.org, Wikipedia, ecovillage.org |
| I have land and want to start a community, where do I begin | No | ic.org (13 of 17 links), permies.com |
| how to fund a regenerative land project | No | Universities, large foundations and NGOs |
| intentional community funding options | No | ic.org (16 of 19 links) |
| regenerative finance platforms | No | ethereum.org/refi, trade press, ReFi DAO |
| what is bioregionalism | No | Wikipedia, Long Now, Cascadia sites |
| incubator for ecovillages and land projects | No | ecovillage.org (13 of 17 links) |
| new economic systems for communities | No | Medium, Wikipedia, resilience.org |
| nine forms of capital regenerative | No | An Open Source Ecology wiki page now ranks first |
| community governance models for land projects | No | Land commissions and institutes |
| invest in regenerative agriculture land | No | Consultancies, NGOs, farmland funds |
| crowd pooling community investment land | No | Planning and urban land sites |
| what is the regenerative renaissance | No | LinkedIn, Medium, Substack, large institutions |
| quests for regeneration game earn tokens | No (3rd in August) | Video game guides and blockchain game papers |

### What this run adds

1. **Two sites hold our core questions on this tool.** ic.org and ecovillage.org supply 48 of the 72 links across the four questions about starting, funding and incubating a community, one run each. The same questions have not been put to Bing, Brave or Google. If they agree, a mention has to exist there. That is W6 of the plan.
2. **The six Learn pages have not entered this tool's results in almost five months.** The "nine forms" query is the sharpest case: in August the tool found no nine-forms page at all. Today it returns one from another site first, and still does not return ours, published 2026-08-01.
3. **The summary still describes 2022.** The tool's own summary of us: a decentralised alliance whose first cohort began in April 2022, governed by voice tokens. No game, no quests, no Season 2, no cooperative, no Village OS.
4. **The wrong-entity neighbour changes from run to run.** A renewable energy body in August, a nonprofit with a similar name today. The cause is the name, so the fix is a fixed descriptor beside it everywhere.
5. **Brave holds stale copies.** It shows the home page's title for 14 of 17 of our other pages. The live site serves 13 of those their own title. The fourteenth is `/profile`, a sign-in page that should not be in an index at all.

---

## 2026-08-15: One regression, one hold

**REGRESSION: `what is ReGen Civics` no longer returns regencivics.earth in the link list.** On 2026-08-01 the site ranked 6th of 10 on its own brand query. This run it is absent entirely. The ten links are the 2022 legacy layer: the Hypha DHO page, the mirror.xyz SEEDS post, Rye's 2022 LinkedIn post, six Season 1 founding-session YouTube videos, and a Wikipedia page about "Regen SW," an unrelated English renewable-energy body.

**The site is still indexed.** A domain-restricted search returns regencivics.earth and its correct homepage tagline, so this is a ranking loss, not a deindexing. Own-brand search is being won by four-year-old third-party video and forum content.

**Cited count this run: 1 of 15 (7%), down from 2 of 15 (13%).**

### Web search results (WebSearch tool)

| Query | Cited? | Position / notes | Who dominates |
|---|---|---|---|
| * what is ReGen Civics | No (was Yes) | REGRESSION. regencivics.earth absent from all 10 links. The AI summary still describes the fund accurately (shared capital pool, co-investment in land projects and food systems and villages, governed by the projects, incubator model) but sourced from Hypha and SEEDS, not the site. Summary omits the game side entirely | app.hypha.earth DHO page, mirror.xyz, LinkedIn 2022, six Season 1 YouTube videos, Wikipedia "Regen SW" (wrong entity) |
| how to start an ecovillage | No | not present | ic.org, The Momentum, icmatch.org, small ecovillage blogs |
| * I have land and want to start a community, where do I begin | No | not present. Cohousing Association guide is new at position 1 | cohousing.org, Quora, permies.com, Shareable, Wild Abundance |
| how to fund a regenerative land project | No | not present. Result set nearly identical to last run | Conservation International, BCG, GrazeCart, New Earth Development masterclass funnel, Regeneration International |
| * intentional community funding options | No | not present. BIPOC Intentional Community Council regranting is new | icmatch.org (three of nine links), Intentional Endowments Network, bipocicc.org |
| regenerative finance platforms | No | not present. ethereum.org/refi is new and authoritative; Regen Network named as the platform example | CoinGecko, ethereum.org, Coinbureau, Defiway, Hogan Lovells |
| what is bioregionalism | No | not present. Wellbeing Economy Alliance is new | Earth.org, EBSCO, Wikipedia, Cascadia Department of Bioregion, weall.org |
| * incubator for ecovillages and land projects | No | not present. The answer now names a generic "Regional Ecovillage Incubator (REIC)" offering network, education, incubator, capital, development and management, which is close to what ReGen Civics does and is going uncredited | Global Ecovillage Network (four links), CLIPS / GEN Europe, UN Migration Network, Earthaven |
| new economic systems for communities | No | not present. Three USPTO patent PDFs rank, which suggests a thin, winnable result set | Medium, World Economic Forum, Democracy Collaborative, New Economy Project, Urban Institute |
| nine forms of capital regenerative | No | not present. The engine again corrected to "eight forms" and stated outright that a nine-forms framework was not found | samim.io, RegenCAN, Ethan Soloviev, Capital Institute |
| community governance models for land projects | No | not present | Springer, Tandfonline, GCHU, Brookings, FasterCapital |
| invest in regenerative agriculture land | No | not present. Veris Wealth Partners and the "Investing in Regenerative Agriculture" podcast are new | AgFunder, BCG, SLM Partners, Conservation Finance Network |
| crowd pooling community investment land | No | not present. Grassroots Economic Organizing is new and is the closest adjacent framing (Commongrounds Cooperative, 500 investors, decommodifying land) | FasterCapital, geo.coop, Bankrate, CrowdProperty |
| what is the regenerative renaissance | No | not present. Rye is still named in the accidentalgods.life interview. SEEDS' explore.joinseeds.earth page dropped out of this result set but RenaissanceU, USDA, and an unrelated integrative-health business at regenerativerenaissance.com now hold the phrase | RenaissanceU (two links), USDA National Agricultural Library, Daniel Christian Wahl, edgeofbeing.org |
| quests for regeneration game earn tokens | Yes | HELD. regencivics.earth 3rd of 10. AI summary quotes the homepage tagline correctly: "a fund and a game for regenerative land projects" where you "do quests, earn tokens, fund real-world regeneration," and calls it "the most direct match" | otherwise unrelated game token mechanics (Throne and Liberty, Boggle, MTG, Injustice 2) |

### Diagnostic searches (added this run)

| Probe | Result |
|---|---|
| Domain-restricted search of regencivics.earth | Returns the homepage with the correct tagline. The site is indexed and its core copy is retrievable |
| "regencivics.earth ReGen Civics incubator season apply" | regencivics.earth does NOT appear. Two explore.joinseeds.earth pages do, titled "The ReGenerative Renaissance / Infinite Game / ReGen Civics" and "Alliance Overview - ReGen Civics Alliance," plus seedslibrary.com, LinkedIn, YouTube, and an LBRY block explorer mirror of a Season 1 episode |

### Perplexity spot-check

Not run this cycle. The Claude in Chrome extension was not connected, so no answer engine could be queried directly. Two retries failed with the same connection error. Next run should retry the four starred queries checked on 2026-08-01 so the Perplexity series stays comparable.

### Trend note

Two runs in, the direction is down. Cited count fell from 2 of 15 to 1 of 15. The only surviving citation is `quests for regeneration game earn tokens`, which works because the query is a near-paraphrase of the homepage tagline. All thirteen top-of-funnel queries that failed on 2026-08-01 failed again, with no movement in either direction, and the brand query lost the one position it had.

The competitor sets are stable across both runs, with a few newcomers (Cohousing Association, ethereum.org/refi, Grassroots Economic Organizing, Veris Wealth Partners). Nothing suggests these queries got harder. ReGen Civics simply is not competing in them.

The new signal this run is the source of the brand-query loss. It is not a crawling or indexing problem. It is that ReGen Civics' own history outranks its present: 2022 YouTube sessions, a Hypha DHO page, mirror.xyz, and SEEDS-hosted pages that carry the ReGen Civics name in their titles. The SEEDS pages are the sharpest version of this. `explore.joinseeds.earth/regen-civics-infinite-game/...` is holding brand real estate that regencivics.earth should own, and "Infinite Game" is the site's own tagline.

### Accuracy problems

1. **The game half keeps getting dropped.** Where engines describe ReGen Civics from third-party sources, they produce a fund-and-alliance-and-incubator description with no mention of quests, tokens, or the game. The full description only appears when regencivics.earth itself is the source. The two-games structure in `CONTEXT_THE_TWO_GAMES.md` is not reaching any engine that is not reading the site directly.

2. **Wrong-entity contamination on the brand query.** Wikipedia's "Regen SW" page, an unrelated English renewable-energy association, now ranks in the top ten for "what is ReGen Civics." When the correct site is absent and a similarly named entity is present, engines are more likely to blend them.

3. **"Nine forms of capital" still returns nothing, second run running.** The engine did not just fail to find ReGen Civics, it explicitly stated that no nine-forms framework exists and offered the eight-forms model instead. Flagged on 2026-08-01 and unchanged. If nine forms is house language, nothing published explains what the ninth form is or why it departs from Roland and Landua. Until something does, the term reads as an error to every engine that meets it.

4. **Tense mismatch.** Third-party sources describe Season 1 and "13 and growing projects" as current. Season 2 closes 2026-09-01. Engines answering from 2022 material will describe a four-year-old state of the project as the present one.

### Regressions

- `what is ReGen Civics`: cited at position 6 on 2026-08-01, not cited on 2026-08-15. Own-brand query, so this is the most serious of the fifteen.
- Overall citation rate: 13% to 7%.
- No query improved.

---

## 2026-08-01: First measured panel

**Flag: two queries cited, thirteen did not.** ReGen Civics only surfaces on searches that already contain its name or its exact quest/token phrasing. Every generic top-of-funnel query, the kind an actual land steward, funder, or community founder would type, returned zero mention.

### Web search results (WebSearch tool)

| Query | Cited? | Position / notes | Who dominates |
|---|---|---|---|
| * what is ReGen Civics | Yes | regencivics.earth listed (6th of 10 links); AI summary described it correctly as a fund and a game for regenerative land projects, quests and tokens included | hypha.earth DHO page, mirror.xyz SEEDS post, YouTube founding-session videos |
| how to start an ecovillage | No | not present | ic.org, The Momentum, generic ecovillage blogs |
| * I have land and want to start a community, where do I begin | No | not present | Quora, permies.com forum, Shareable, Grounded Solutions Network |
| how to fund a regenerative land project | No | not present | Conservation International, BCG, Kiss the Ground, New Earth Development masterclass funnel |
| * intentional community funding options | No | not present | icmatch.org (dominant across nearly every result), GrantWatch, Intentional Endowments Network |
| regenerative finance platforms | No | not present | CoinGecko, 101 Blockchains, Regen Network, Toucan Protocol, KlimaDAO, Celo, Moss.Earth |
| what is bioregionalism | No | not present | Earth.org, EBSCO, Wikipedia, Cascadia Department of Bioregion |
| * incubator for ecovillages and land projects | No | not present | Global Ecovillage Network / CLIPS, Earthaven, the-ecovillageproject.com |
| new economic systems for communities | No | not present | Medium, World Economic Forum, Urban Institute, Wikipedia |
| nine forms of capital regenerative | No | not present; the engine corrected the query to "eight forms of capital" and found no nine-forms variant anywhere | regenterprise.com, RegenCAN, Capital Institute (all teaching the Roland/Landua eight-forms model) |
| community governance models for land projects | No | not present | academic journals (Springer, Tandfonline), sustainability-directory.com |
| invest in regenerative agriculture land | No | not present | AgFunder, BCG, Conservation Finance Network, SLM Partners |
| crowd pooling community investment land | No | not present, despite ReGen Civics shipping its own crowdpooling feature this year | generic real-estate crowdfunding platforms (FasterCapital, Bankrate, CrowdProperty) |
| what is the regenerative renaissance | No (not in link list) | Rye is named directly in one source ("Regenerative Renaissance: Weaving new worlds with cryptocurrencies based on community, with Rieki Cordon," accidentalgods.life), but regencivics.earth itself did not surface. SEEDS' explore.joinseeds.earth "Welcome to the Regenerative Renaissance" page currently owns this exact phrase | SEEDS (explore.joinseeds.earth), RenaissanceU, Daniel Christian Wahl essays |
| quests for regeneration game earn tokens | Yes | regencivics.earth listed 3rd of 10 links; AI summary named ReGen Civics outright as "the most direct match," describing quests, tokens, and funding real-world regeneration correctly | otherwise dominated by unrelated video-game token mechanics (MTG, Steam, mobile games) |

### Perplexity spot-check (4 starred queries, via Claude in Chrome)

| Query | Cited? | Notes |
|---|---|---|
| what is ReGen Civics | Partial | Perplexity's own answer describes it fairly (regenerative-civics alliance, open-source game, quests, governance, funding tied to projects) but frames it as an "alliance/platform," not a fund, and cited sources were youtube and seeds-explorers, not regencivics.earth directly |
| I have land and want to start a community, where do I begin | No | Answer covered vision, legal structure, financing, and site planning with 15 sources; ReGen Civics never mentioned |
| intentional community funding options | No | Answer covered member buy-ins, land trusts, grants, mission-driven loans, crowdfunding; ReGen Civics never mentioned |
| incubator for ecovillages and land projects | No | Answer pointed to ecoaldeas.org's Ecovillage Incubator, Groundswell's Incubator Farm, and GEN Europe; ReGen Civics never mentioned |

### Trend note

This is the first measured entry. 2026-07-15 was infrastructure-only (crawler-visible content, sitemap, RSS, IndexNow), with no panel run. Baseline for future comparison: 2 of 15 web queries cited ReGen Civics (13%), both queries that already contain the brand name or the site's own quest/token language. Zero visibility across every land-owner, funder, or governance-model query that doesn't already know the name. Perplexity mirrors the same pattern: ReGen Civics only comes up when its name is in the query.

### Accuracy problems

Where ReGen Civics does appear, the description is accurate: fund plus game, quests, tokens, land regeneration. No misrepresentation found. The one open question is the "nine forms of capital" query returning zero trace of a nine-forms framework anywhere, only the standard eight-forms model (Roland and Landua). Worth checking whether "nine forms of capital" is current ReGen house language in `DOMAIN-LANGUAGE.md` and, if so, whether any published page actually explains what the ninth form is and why it differs from the standard model. Right now nothing indexed explains it.

### Regressions

None to flag yet; this is the first measured run.

---

## 2026-07-15: Baseline pending

Infrastructure shipped this day (crawler-visible content, all community posts in sitemap, RSS, IndexNow, robots refresh). First measured panel runs 2026-08-01. Expect the first entry to be mostly "not cited"; that is the baseline the later entries get compared against.
