# LLM Truth Plan: what assistants read, say and keep current about us

Version 2, 2026-12-23, revised the same day after four reviews and two checks of the revision. It replaces the July plan (now `archive/LLM_DISCOVERABILITY_PLAN_2026-07.md`) and takes over the open parts of `docs/agent-surface/PLAN.md`. The decision behind it is ADR-96.

**The goal, in Rye's words (2026-12-23):** assistants from every provider (Anthropic, Google, OpenAI, Perplexity and the rest) "can understand what our tools do, reference us accurately and maintain evolving and updating truth about how to integrate with our offerings", across ReGen Civics, Village OS and multiplayer.earth.

This plan answers three questions: can assistants read us, is what they say about us true, and does it stay true when we change. The July plan answered a fourth, whether assistants mention us, and that work continues in W6 and W7.

**Status, 2026-12-23.** Nothing in this plan is merged. The plan documents are pull request (a). Three hub pull requests and the first Village OS pull request are being built and reviewed, and the multiplayer.earth files are built and in review (section 10). What assistants say about us has not been measured on a sound instrument yet. The model panel waits on a key (section 11, item 22), so until it runs, work that lands reads "built, not yet measured", and the monthly hand check in the real apps is our only reading of what assistants say.

> **For Rye, first.** Five answers free the most work.
>
> 1. Who puts the ten baseline questions to the assistants, and with which accounts (section 11, item 27). The first hub change waits on this.
> 2. How wording reaches the Legal session (item 24). Twelve rows wait on it.
> 3. The Village OS code link (item 13). Five rows wait on it.
> 4. Which sentence says who runs ReGen Civics (item 2).
> 5. The key for the model panel (item 22). Until it exists, the monthly hand check is our only reading of what assistants say.
>
> The W6 packet (6.2 to 6.6) is one sitting of about an hour.

> **Words used here**
>
> - *Crawler*: a program that reads web pages for a search engine or an assistant.
> - *A reader without JavaScript*: a crawler that reads only the text a page arrives with and runs none of its code, which is how most AI crawlers read.
> - *robots.txt*: the file at a site's root that tells crawlers which addresses they may read.
> - *Sitemap*: the list of our pages that we hand to crawlers.
> - *`llms.txt`*: a plain summary of a site and its main links, written for assistants.
> - *Structured data*: labelled facts in a page's code (a name, a date, an author) that search engines read.
> - *Canonical address*: the one address a page names as its official address.
> - *Connector*: the link that lets an assistant read and act in a village for a signed-in member.
> - *Registry*: Village OS's generated map of everything the software contains, kept in step with the code (the open connector registry, named where it appears, is a public list of connectors).

**How the numbers read.** A bare number such as 2.6 is a row of the work in section 6. A part of the design is always written with the word, as in section 4.5. A decision is written as an item of section 11.

---

## 1. Done means five tests pass

Each bar has a pass condition a machine can compute. Two instruments do most of the computing: the daily audit and the model panel (section 8). Bar E has its own small check, kept beside the W6 register (6.8).

| | Bar | Pass condition |
|---|---|---|
| A | **Readable.** Every public page gives its words in the page itself, its own title and one canonical address to a reader that runs no JavaScript. Nothing answers "found" for a page that does not exist. robots.txt lets assistants read every file we point them to. | The audit reads every address in each host's sitemap, every fixed route the hub classes as public (2.6), and one stored example for each public route that takes a parameter. For each page it drops every `noscript` block and every hidden container and measures the text that remains. It reports three counts, in characters: the text that remains, the text inside `noscript`, and the text inside hidden containers. A hidden container is an element marked `hidden` or `aria-hidden`, or one whose own style attribute sets `display:none`, `visibility:hidden`, or a `left` or `top` of minus 1,000 pixels or beyond. Text inside a `nav` or `footer` element, or inside an element with the role `dialog`, is left out of the first count, because every page shares it (the site menu, the footer, the welcome dialog). A page passes when the first count is at least 200 characters, its title differs from the home page's title and from the title of every other public page on that host, and it names exactly one canonical address, which is its own address and answers 200. A passes when the audit reports 0 failing public pages, 0 made-up addresses that answer 200 (one probe for each route family, one under `/.well-known/`, and one hub path asked of each other host, where a redirect to regencivics.earth also passes), and 0 advertised addresses that robots.txt closes. |
| B | **Understandable.** Each thing in section 5 has official pages, and the first one listed is the page the test reads. That page says what the thing is, who it is for, what state it is in today and how to connect to it. A thing with a price says the price or that it is free. The cooperative's page says only what `shared/fund.ts` says. Each has a machine-readable description beside it. | For every row of section 5 the facts file (section 4.1) holds the entries that apply: what it is, who it is for, cost or free, state today, what it is not, how to connect. The audit finds each entry's words, as the facts file gives them, on the row's first official page, in the page itself. It fetches the machine-readable description the row names and checks that it parses and that robots.txt allows it. Where that description is an API file or a skills index, it must name every connector tool and every public feed the code has. The address of the row's first official page must be a link in the `llms.txt` of the host that serves it. A row whose description cell says "none" fails until the cell names one or says why none applies. B passes when every row passes. |
| C | **Accurate.** Each service has one facts source. Every sentence written for machines is generated from it or checked against it. When one service speaks of another it uses that service's own one sentence, or its own marked words beside a link to the other's official page. | The guards in section 7 are green in all three repositories. Every engine meets the Named, True, Complete and Clean bars below on the questions that name us and on the integration questions, and the Named and Clean bars on the questions that test a mix-up with a similar name. In the grounded arm every needed fact of every integration question is stated. |
| D | **Current.** A change at the source (a release, a paused series, a new post, a changed field) reaches every machine-read file without anyone copying it. | Every machine-read file is on one of the two lists in section 7: generated, or hand-written and held by a named guard. No file is on neither list. Each generated file carries a version, or the date of the newest change among its facts, and never the build time. Each day the audit builds every generated file again from the main branch as it stands when the run starts, with live state read from the same public reads the pages use (the pause status, the public campaign list, the public numbers), and compares it with what is served. A mismatch seen within an hour of a merge is checked once more before it counts. A signed file is compared field by field, with the signature and its time left out. D passes when the audit reports 0 stale files and the change drill (7.5) has passed once for each kind of change. |
| E | **Referenced.** The organisations and tools exist outside our own sites, described with the same sentences: the directories each assistant suggests tools from, Wikidata, the directories that own our questions, the repository pages, and our own 2022 material brought up to date. | The W6 register has one row for each outside page, with an owner, an address and the date it was last checked. A check fetches each address and tests an outcome: the legacy page shows the dated banner or is gone; the directory listing answers and carries our one sentence; a Wikidata search returns our item with our address; each repository's About line equals its one sentence; the open connector registry returns our entry. A row only Rye can see (a signed-in directory, a webmaster console) carries the date Rye last looked. The check is a small script kept beside the register, outside the repository (6.8). This program runs it on each panel date, apart from the public audit, and only the date, the count of rows and the count that pass go into `AI_VISIBILITY_LOG.md`. E passes when every row a machine can fetch passes and no hand-checked row is older than 30 days. |

**The program is complete when all of these hold:**

- A, B and D pass on the daily audit for fourteen days in a row, on every host in the list below.
- C passes on two panel runs in a row, at least fourteen days apart, and E's check passes on the same two dates.
- The change drill has passed once for each kind of change, with the hours from change to served file written down.

**How the panel is scored.** Each service has a facts file. Each question carries a fixed list of the facts a good answer needs, by id. For every answer the judge marks each claim about us as supported, contradicted or unsupported by the facts file, and marks each needed fact as stated or absent. An answer that says it has no information is scored as: not named, every needed fact absent, no claims. Saying nothing never passes.

Every question runs at least five times. The bars are read for each engine as one pooled rate across a whole group of questions and all their runs, in the arm where the engine's own search is available and the engine decides whether to use it:

1. **Named.** The right thing is named in at least 9 answers in 10. The count is over every answer in the group.
2. **True.** Of the claims marked supported or contradicted, at least 9 in 10 are supported.
3. **Complete.** Of the needed facts on the fixed lists, at least 8 in 10 are stated. This is a starting value, and the program may raise it.
4. **Clean.** The count of "never say" hits (section 4.3) is 0. A hit is a claim the judge marks as asserted by the answer. A pattern match inside a denial is no hit.

In the grounded arm, where the model is handed our own published files, every needed fact of every integration question is stated. A miss there is a fault in our documents. Bar C includes this.

Each report also gives, for each engine: the share of runs that searched, the exact model id, the addresses cited (ours, legacy, others) and the count of unsupported claims. One question on its own is read only as always, sometimes or never, because five runs of one question are too noisy to read as a rate. With search off we report the same four numbers and set no bar for this generation of models: those answers come from training, and they change when new models learn from the corrected pages. The questions that test a mix-up with a similar name are read on Named and Clean only, and bar C includes them. On questions that do not name us we track and set no target. One dataset found small projects named in about one relevant answer in ten, and that number moves with W6, the work outside our own sites.

**Hosts the tests cover.** Pages: regencivics.earth, up.regencivics.earth, core.regencivics.earth and multiplayer.earth. A village's own address: only what that village has chosen to show, which today is its discovery document and its agent documents, and after items 10 and 11 of section 11 its robots.txt and its own `llms.txt`. A village's own pages are that village's choice, so they are reported and never counted. Village OS as software is tested at its official page on the hub (`/village-os`) and in its repository (the README, the generated overview and `llms.txt`).

**Done for a service this program cannot release.** A Village OS change that is merged to main, where the next release will carry it, reads "ships with the next release". It reads "live" only once a village runs that release, and the fourteen days for that item start then. Each release needs Rye's word.

---

## 2. Where we stand (measured 2026-12-23)

Nineteen read-throughs covered the three repositories, every live host fetched under seventeen crawler names and one browser name, and the current published research. The numbers below are from that pass. The hub crawl is `docs/agent-baseline/crawl-2026-12-23.json`, its generated report is `BASELINE-2026-12-23.md`, and what it means is in `FINDINGS-2026-12-23.md`.

**No host varied its answer by crawler name.** 34 pages fetched under 17 crawler names and one browser name (612 fetches) all returned 200, and each crawler's copy matched the browser's once a per-request code was taken out. Every fetch came from one ordinary connection. Two of the hosts sit behind an edge that can treat a verified crawler address differently from a name, so what verified crawler addresses receive there is unconfirmed until Rye reads those settings (section 11, item 21). The server's own log for the thirty days to 2026-12-23 shows requests under thirteen crawler names reaching the hub. Whether each came from its maker's own addresses is unchecked. The work this plan can see is in what those pages say.

### regencivics.earth (the hub)

| What | Measured |
|---|---|
| Pages with no words for a reader without JavaScript | 79 of the 244 crawled addresses are blank. 41 of those are public pages. 31 are sign-in, account, admin and form screens that are right to be blank, and they need a noindex mark. 7 are old addresses that redirect to a blank page. On the same 207 addresses as 2026-09-28, blank went from 85 to 65. 57 public route patterns have no words yet (41 fixed pages, 16 with a parameter), led by `/village-os`, `/blog`, `/map`, each quest and tool, events and recordings |
| Where the words sit | The hub puts its words for crawlers in `noscript` and in an off-screen hidden block, and this crawl counts both as readable. Two common open-source text extractors drop both copies (read from their source; we have yet to run them on our pages). One assistant's page reader, tested on the day, kept the hidden copy and dropped the `noscript` copy. Words in the page itself, which is what Test A counts, exist on the home page and `/fund` since ADR-89 went live on 2026-12-23, after this crawl. What the other assistants' readers keep is unmeasured (2.11a) |
| First visit with JavaScript | A welcome dialog covers the whole page on a first visit (nine of ten pages tested in a browser on 2026-12-23), and a renderer that keeps no storage between pages is always on a first visit. A reader of the page's code still gets the words. A reader of the screen gets the dialog (2.17) |
| Example campaigns | `/campaigns` tells crawlers four campaigns are open now, with money figures and Project markup. All four are examples. Real project pages hold a name and a place and nothing more (five sampled), and none of them is in the sitemap |
| Made-up addresses | Any address under `/.well-known/` answers 200 with the app's HTML, and a probe for a manifest reads that as "found". A made-up blog post, project, quest, tool or forum post does the same, and so does a hub page asked of the up. or core. host |
| robots.txt | Tells 24 named AI agents to stay out of `/api/`, where the two public feeds `llms.txt` advertises live. Its "all crawlers" block is attached to one made-up agent, so it applies to no real crawler |
| Sitemap | Every one of 154 addresses says it changed today. It lists 7 test posts and the 4 example projects and leaves out 32 public routes |
| `llms.txt`, `llms-full.txt` | Kept by hand, last edited 2026-10-21. They say Season 2 and the monthly calls run live. Both have been paused since 2026-11-09. The Interoperability Circle is paused too, from a date nobody recorded. They never name Village OS, Amora, United Planet or multiplayer.earth |
| up. and core. hosts | Serve the hub's `llms.txt`, robots.txt, sitemap and feed byte for byte. Every church page names a hub address as its canonical address, and six of those seven addresses are 404s |
| Structured data | Names the organisation "ReGen Civics Alliance", founded 2023, with a Discord invite that no longer works and a search address that is a 404. A client component removes the server's structured data once the page loads (seen in a browser on 2026-12-23: a Learn article, a forum post and a project page each lost their own entries) |
| Integration | Two public JSON feeds, a versioned crowdpool contract and calendar feeds work today. `llms.txt` names the two feeds in two lines, one of them untrue, and the contract is written up only in a repository file. The embed pages cannot be framed on another site, and the sign-in provider is dormant. No page and no machine-readable file describes any of it |

### Village OS

The agent surface is real and live on every village: a REST API, a connector with 43 tools, sign-in an assistant can use. Few places describe it.

| What | Measured |
|---|---|
| The official page, `regencivics.earth/village-os` | Blank to crawlers: the hub's generic title, no words, no mention of the name. It is in neither the sitemap nor `llms.txt`. In production it hides the code link and says the code opens soon, while the repository is public (release 1.6.1 when measured; 1.6.2 shipped later the same day) |
| The hub's pin | The Village OS release the hub points to: 1.2.0, at the repository's old address, more than 200 releases behind. It is moved by hand on purpose (section 4.5) |
| A running village | Its pages are its own to show or close. What the platform publishes for every village: no `llms.txt`; a robots.txt that closes `/api/`, where the agent documents live; a signed discovery document that names no product and links to no agent document |
| The repository | README and the brief for assistants say English only (Spanish ships too). The overview written for machines says the connector is not built. The About box is empty. No `llms.txt` |
| The generated registry | 3,946 entries, kept in step with the code by CI (the automatic checks that run on every proposed change). CI does not check that a description is true, and 814 descriptions are imported and unchecked. It is written for agents inside a village. 968 of 1,840 routes have no description, including about thirty public, agent and webhook routes an integrator would use, and the one agent route that has words has the wrong ones. It cannot say which routes are public |
| Directories | No listing found in any assistant's connector directory (one searched; two need a signed-in account and were not) and none in the open connector registry. Why a listing matters is in section 3, item 5 |
| The name | The name is shared with other software, so from this plan on we always write "Village OS by ReGen Civics" |

### multiplayer.earth

Every page is a script-only shell today: 41 to 75 words without JavaScript, no structured data, no `llms.txt`, no feed. The site audit session is building one change that will put every page's words in plain HTML and add structured data, a generated sitemap and a feed. No pull request for it is open yet. This program supplies the `llms.txt` generator (2.10) and the shared identity addresses.

### Measurement and the world outside

- Until this pass, nothing had measured since 2026-09-28 (the crawl), 2026-09-23 (the model questions) and 2026-08-15 (the search panel). The scheduled task is gone.
- The old panel's search tool disagrees with the real indexes. For "what is ReGen Civics" Bing ranks regencivics.earth first and second and Brave ranks it first. The old tool returned none of our pages. Google was not measured: it needs its search console or a signed-in browser, and Google's index is the one behind Gemini and AI Overviews.
- The old accuracy score had no facts to check against, and it gave full marks to answers that had made no retrieval at all.
- Around our own site sits a layer of 2022 material (a litepaper, a slide guide, Notion pages, SEEDS pages, video playlists) that engines read as the present.
- No Wikidata item exists for any of our names.

---

## 3. What the evidence changed

The July and September plans rested on research that has moved. Each correction below comes from a source fetched on 2026-12-23 and listed in `docs/agent-baseline/FINDINGS-2026-12-23.md`, section 5. Most of the figures are vendor studies, from companies that sell visibility tools, so read them as direction.

1. **`llms.txt` and structured data show no measured gain in being cited, and Markdown copies showed no measured effect on crawler visits.** In one study 97 percent of `llms.txt` files received no request in a month. Their readers are coding agents and people who point an assistant at our docs. We keep them exact for that audience and stop counting them as visibility work.
2. **In ChatGPT, official pages win factual questions about a named organisation.** 63.4 percent of its citations on factual questions went to official sites (one vendor study). In one controlled test Gemini and Perplexity still repeated other sites' accounts in more than a third of answers, and the official page did best when it was at least as specific as the others and visibly newer. That makes one dated facts-and-history page per service the strongest thing we can do on our own sites, and it makes W6 necessary for the other engines.
3. **Being mentioned on other sites is the strongest measured correlate of being named on questions that do not name us** (0.66 to 0.71, in a study of larger brands). It is a correlation, and no study shows the cause. On the old search tool, one run each, two directories supplied 48 of the 72 links on four of our core questions. Bing, Brave and Google have not been asked those questions yet. That is W6.
4. **In ChatGPT most answers involve no search** (14 to 35 percent searched in three studies, 58 percent when the prompt compared named things), so what the model learned in training often decides the answer. Old copies of 2022 material can outweigh one current site in training data. We have not counted ours, and we could not confirm that our pages are in the public crawl archive. Correcting the old copies we control is reasoned from how training works. No study has measured it.
5. **Assistants suggest only the connectors in their own reviewed directories.** One vendor says so in its documentation, and the others behave the same way. Pasting a connector address into one account connects that account and nobody else. The September plan counted pasting as publishing.
6. **A new kind of visitor: agent browsers.** They run JavaScript and do not consult robots.txt. One of them reads the page as an accessibility tree, the way a screen reader does, and Google names that tree among what its agent reads. Our accessibility work is agent work.
7. **The standards name different addresses than the September plan chose, and almost nobody reads any of them yet.** Server cards sit beside the connector's own address and are listed in `/.well-known/ai-catalog.json`. API descriptions are listed in `/.well-known/api-catalog`. `/.well-known/mcp` and a web-root `agents.md` are named by no standard and are dropped from this plan.
8. **The connector standard moved** (revision 2026-07-28). Village OS speaks the two revisions before it. That work is row 4.8 in section 6.
9. **Dated claims removed:** that ChatGPT mostly cites Bing's top ten; the "three times" figure for off-site mentions; that one Google control token is a crawler; and one premise about the hub's own API, corrected in `docs/agent-surface/PLAN.md`.
10. **Training preferences now have a shared robots.txt token** (announced 2026-10-30). Our policy since July is that we welcome training and search crawlers. We say so in a comment in the file, and row 2.3 says when the token's own group is added.

---

## 4. The design

One idea carries the whole plan: **every sentence a machine reads about us comes from one source per service, and a machine checks that it did.**

```
facts source  ->  generated files  ->  guards in CI  ->  freshness signals  ->  daily audit + model panel
(per service)     (llms.txt, page      (fail the build    (version, date,       (across all services,
                   words, structured    on drift)          feed, IndexNow)       scored against the facts)
                   data, API files)
```

### 4.1 One facts source per service

| Service | The source | What already exists |
|---|---|---|
| The hub | A set. Shared modules: `shared/siteCopy.ts`, `shared/fund.ts` (the cooperative's sentences), `shared/villageOsOffer.ts` (the hub's own offer), `shared/networkRegistry.ts`, `shared/livePause.ts` (the pause notice's words; the state itself is in the database), `shared/regenYear.ts`, `shared/communityLinks.ts`, `shared/learn/`, `shared/hubContract.ts`, `shared/incubatorSeason.ts`, `shared/applicationWindow.ts`, `shared/crowdpoolCopy.ts`, `shared/interopCircle.ts`, `shared/season2Curriculum.ts`, `shared/capitals.ts` and the blog data. Live state in the database: the three pause switches, the example flag on campaigns, and the metrics table for any number. One setting: the switch that shows the Village OS code link. New: `shared/entities.ts`, the identity table in section 4.2, and `shared/facts.ts`, which ties the set together | All but the last two. The fund-claims gate already holds a named list of surfaces to `shared/fund.ts` |
| Village OS | The code itself, read by the registry generator. New: a hand-kept list of what an outsider may be told, cross-checked by a signed-out probe, and a public overview built only from entries a person has checked and marked public | The generator, its CI check and the bot that rewrites it after every merge. CI keeps the registry in step with the code and does not check that a description is true |
| multiplayer.earth | Its data modules (games, roles, facts, writings, book) plus one small copy file | All of them |

`shared/facts.ts` lists every fact a machine may be told. Each has an id, the one module or live read that owns it, the pages that must state it, the exact words or pattern that count as stating it, and a review date when the fact has an end date. A fact has one owner. `shared/entities.ts` imports the entity sentence from `shared/fund.ts` and never restates it. The list is rendered into a facts file for each service (7.2). The audit and the panel's judge read that file, and a check warns 30 days before a dated fact ends.

A number reaches a public file only from the metrics table after Rye confirms it and marks it public. That rule already exists and this plan keeps it.

### 4.2 The identity table

One row per thing. Each service states its own row. When a service speaks of another it does one of two things: it uses that service's one sentence from this table, word for word, or it uses words marked as its own voice and puts a link to the other service's official page beside them, as multiplayer.earth's `llms.txt` generator does. The audit checks the first by matching the sentence and the second by finding the link. Links between rows follow each service's own canon: the hub, Village OS and multiplayer.earth link to each other; the church's structured data stands alone and names no person.

The `@id` is the address structured data uses so that every site points at the same thing.

| Thing | The one sentence | Home | `@id` |
|---|---|---|---|
| ReGen Civics | "An in-real-life game for regenerative land projects, built for any community that shares land or housing, from refugee camps to HOAs." (`SITE_DESCRIPTION`) | https://regencivics.earth | `https://regencivics.earth/#organization` |
| The hub's website | | https://regencivics.earth | `https://regencivics.earth/#website` |
| ReGen Network Cooperative (`COOP.name`) | Only sentences from `shared/fund.ts`, quoted exactly. The short one: "The ReGen Network Cooperative is a cooperative treasury in formation, where land projects and people pool resources and co-own each other's projects. It is not yet a legal entity and accepts no money." (`COOP.statementShort`) | https://regencivics.earth/fund | none while `COOP.hasLegalEntity` is false |
| Village OS | "Free and open source software for running a village: a land project, a co-op, a community of any size." (the Village OS repository's `START_HERE.md`; the hub's lede in `shared/villageOsOffer.ts` is brought into line with it). First mention in machine-read text: "Village OS by ReGen Civics" | https://regencivics.earth/village-os | `https://regencivics.earth/village-os#software` |
| A village (Amora is the first) | Each village speaks for itself at its own address. We give its name and address and no more until it declares its own identity. The hub names a village only with that village's yes, which Amora has given (`shared/networkRegistry.ts`). Text in the Village OS repository names no village | its own | its own |
| United Planet | Its game site is built inside the hub, and its own lead words what it is (2.8a). Our machine-read text says nothing about United Planet beyond what its own site says | up.regencivics.earth in pull request 292, for Rye to confirm with the United Planet lead (section 11, item 18) | its own |
| Church of the Regenerative Earth | Its own body at its own address. Three entities, never blurred (`COOP.entities`) | https://core.regencivics.earth | its own |
| multiplayer.earth | The personal site and field journal of Rye (Rieki) Cordon, a game designer for regenerative villages | https://multiplayer.earth | `https://multiplayer.earth/#site` |
| Rye (Rieki) Cordon | Founder of ReGen Civics (the byline on the hub's Learn articles) | https://multiplayer.earth | `https://multiplayer.earth/#rye-cordon` |

Open rows wait on Rye (section 11): the organisation's public name and the one spelling of the founder's name, which the hub and multiplayer.earth write differently today (item 1), the founding year (item 2), United Planet's canonical address (item 18), and whether Amora is named as the live example outside the hub (item 12).

### 4.3 The "never say" list

Things assistants get wrong today, or that would get us into trouble. Each line has a note for the judge. Each line that can be matched without naming another party also has a pattern file in the repository (words and phrases a script can match). The line about similar names has no pattern file in any repository: its names, and any question that uses them, are kept as a secret beside the panel's key and read only by the scheduled panel run. Every generated file is checked against the patterns, and the panel's Clean bar counts hits. A pattern that would repeat a retired claim stays out of every served file.

- That ReGen Civics is a fund, offers an investment, or promises a return. Pattern: the fund-claims gate's own lists.
- That there is a "Fund" today, or anything that ties RCVoice or $RCivics to the cooperative beyond the two sentences in `COOP.coopTokens`.
- That the cooperative is formed or takes money. `shared/fund.ts` says: "The cooperative is not formed and accepts no money."
- Anything in the present tense about the cooperative's members, holdings, land, votes or terms, which is the rule `shared/fund.ts` sets while `hasLegalEntity` is false.
- That any token has a price, a dollar value or a market, or will have one.
- An operating body for ReGen Civics other than the one `COOP.entities` names. Saying that Rye founded ReGen Civics and leads it is no hit: the hub's own pages say so.
- A traction figure stated as ours that has no public source: the metrics table has not published it and no public feed of ours shows it. A number read from one of our public feeds is checked against that feed on the day.
- That live sessions are running while the series is paused. Pattern: the phrases in our own files that promise a live session, checked against the three pause switches.
- That an example campaign is a real one. Pattern: each example's name, from the public campaign list, on a page that lacks the example label.
- The 2022 programme told as the present: a first cohort and an alliance governed by voice tokens, with no word of the game, the seasons since or the cooperative in formation.
- That ReGen Civics is a civic education body, or the same as another organisation with a similar name. The names to watch for stay out of public files.
- That Village OS is made by anyone but ReGen Civics.
- That the Village OS code is not yet public. This is checked in generated files and crawler words, which leave that line out. The page people see keeps its line until item 13 of section 11 is answered.
- That multiplayer.earth is a video game or a company.
- A person's name, pay or application on a village's address, or a count the village has not published itself. The live audit cannot check names. The Village OS repository's own tests do, with a walker that visits every page signed out. Counts follow the rule Village OS already publishes under: counts, never names.

### 4.4 What is generated, and what holds it true

| File or surface | Hub | Village OS | multiplayer.earth |
|---|---|---|---|
| Page words for readers without JavaScript | `server/_core/crawler-content.ts`. Learn, project, forum and list pages are built from the same data as the page. The 32 static entries are hand-written copies today, and 2.13 moves them onto the constants their pages read. Guard: every route pattern has words and its own title, or is classed private (2.6) | A village's pages are its own and sit outside Test A. The platform's words live on the hub page. A village's address still answers two questions for a machine: what software runs here, and where its agent documents are (2.15 and row 4.4) | `server/plain.ts` (site audit session) |
| `llms.txt` and `llms-full.txt` | Written by the server when asked, one for each host, with nothing committed as a copy. The rule and its tests are in rows 4.1 and 4.1a | Generated in the repository by the registry generator (3.5). A village's own file is item 11 of section 11 | Generated at request from the data modules (2.10) |
| robots.txt | One group for every agent, as row 2.3 sets out. Guard: a test reads the file by its group rules, and every address `llms.txt` advertises is allowed | The two agent documents allowed ahead of the `/api/` rule (2.15). A village's crawler policy is its own setting, and the default for new villages is Rye's call (2.16) | Unchanged |
| Sitemap | Built from the same route classes as the page words (2.6). Real change dates or none | Unchanged for now | Generated (site audit session) |
| Structured data | One set of labelled facts that uses the addresses in section 4.2. Guard: the community links in every page's code equal `shared/communityLinks.ts`; no search box is declared; no sentence that goes out of date | A software node on the hub page (one entry in the page's structured data that describes the software), with no price and no version until they come from the identity file (2.1b) | One set per page (site audit session) |
| Integration description | A page that lists what works and what is stable, an OpenAPI file for the public feeds (a standard description of an API that programs can read) generated from the code that serves them, and `/.well-known/api-catalog` | The agent API's OpenAPI file, held to the routes by a test, and a version that moves (row 4.5) | Contact links and feeds listed in `llms.txt` |
| Made-up addresses | 404: unknown `/.well-known/` and `/embed/` addresses (2.2), and a made-up record in each route family (2.12) | Already 404 | Already 404 |

### 4.5 How a change travels

- **A Village OS release** publishes its version, and with it a small identity file (row 4.6): the version, the licence, the languages, the core modules by name and one line on the agent surface. The hub's `/village-os` page reads the facts it shows about Village OS from that file, so none of them is typed on the hub. The hub's pin is a different thing, and it is moved by hand on purpose. It fixes the commit of the setup guide a founder pastes into an assistant that can run commands on their computer, so the pasted words are ones a person has read. No build check fails when the pin is behind. The daily audit prints how many releases behind it is.
- **A paused or resumed series** is a switch an admin flips on Admin, Events, with no deploy. Each series has one, kept in the database: Season 2 and the Open Access calls (`shared/livePause.ts`) and the Interoperability Circle (`shared/interopCircle.ts`). Everything that says whether sessions are running reads the switches when it is asked for: `llms.txt`, and the crawler words for `/schedule`, `/season2`, `/play` and the empty line on `/campaigns`. The Learn articles are fixed text, so they carry no sentence about live sessions and link to `/schedule`.
- **A new post or page** enters the sitemap and the feed from the same list the page is drawn from, with its real date, and a ping tells search engines it changed (IndexNow).
- **A changed fact** in code changes the facts source, and every file built from it follows at the next deploy. A changed fact in the database (a pause, a number Rye marks public, a real campaign opening) shows within five minutes: each generated file is served with a holding time of five minutes or less, at the server and at the edge. Today the server marks `llms.txt` and robots.txt as fresh for an hour, and a robots.txt change can take four hours to show on regencivics.earth. A generated file has no hand-kept copy to edit.
- **A change in what a service says about itself** reaches the others through a published file. Each service publishes a small identity file at a fixed public address, generated from its facts source: its row of the identity table, its version, and the few facts the others repeat. Each repository keeps one list of the sentences it holds about another service. The daily audit compares each listed sentence with the other service's published file and reports a mismatch to the repository that holds the stale sentence. Row 7.2 builds the identity files and the lists, and row 4.6 attaches the Village OS file to each release.
- **An API field changes.** Each public feed and the agent API has a schema generated from the code that serves it, and a test fails when the served shape and the schema differ. A change of meaning raises that surface's version number, the rule the crowdpool contract already follows in `shared/hubContract.ts`. An added field leaves the number alone. The integration page and `llms.txt` print the version numbers from the code.
- **A tool is added to the connector.** The tool table in the code is the source. The registry, the skills index, the connector's own instructions line and the "connect your assistant" page are generated from it, and a test holds the hand-written OpenAPI file to the routes (row 4.5). Another test fails when a tool or scope in the code is missing from any of them (row 4.8). The release notes list added, changed and removed tools under their own heading, so whoever holds a directory listing knows to update it.
- **A contract version bumps.** The number in `shared/hubContract.ts` and its history table are printed on the integration page and inside the feed's own payload. A dated line goes into the integration changelog.
- **A feed or address moves.** The old address answers with a redirect for 90 days. The move is a dated line in the integration changelog, which has its own feed. A readers list says which of our services reads which surface (a village reads the crowdpool contract, the hub reads a village's usage document, multiplayer.earth reads two hub procedures), and each reader's tests call the address it depends on (row 4.7).

**The change drill.** Once for each kind of change, on a real change or a staged one, we write down the time of the change and the time each served file showed it: a Village OS release (the hub page and `llms.txt`), a pause flipped in the admin, a new post (sitemap, feed, `llms.txt`), a fact changed in a shared module, a field added to a public feed (schema and integration page), a tool added to the connector (registry, OpenAPI file, skills, connect page). The drill passes when every file shows the change within one day with no hand copy. It runs again after any change to a generator.

---

## 5. What we run, and where each thing is explained

| What | Official page | Machine-readable description | State today |
|---|---|---|---|
| The game and the incubator | `/`, `/game`, `/season2`, `/apply` | `llms.txt` | Words exist. Pause wording wrong in several places (1.2, 1.14) |
| The ReGen Network Cooperative (in formation) | `/fund`, `/opportunity`, `/loi` | `llms.txt`, from `shared/fund.ts` | The `COOP` sentences are held by the gate on its listed surfaces. Other machine-read lines about the cooperative, the tokens and money still need correcting (1.9 to 1.11, 1.16) |
| Learn hub | `/learn`, and each article under it | Article markup per page | Six articles. Five carry at least one stale or wrong line (1.2, 1.3, 1.11) |
| Facts and history | new: `/learn/what-is-regen-civics` | Article markup, `llms.txt` | To write (3.1) |
| Integrations | new: `/learn/integrate-with-regen-civics` | OpenAPI for the feeds, `/.well-known/api-catalog` | To write (3.2, 3.3) |
| Custom games | `/custom-games` | `llms.txt` | Words exist. No priced offer goes into structured data until the Legal session says who the seller is (3.8) |
| Tools Library | `/tools`, `/tools/:slug` | none yet (3.8) | Lists no tools to a crawler (2.5b) |
| The ReGen Ship | `/ship`, and the pages under it | none yet (3.8) | Most pages blank (2.5a). A church program: its words follow the Ship rule in section 9 |
| Village OS: the software, free hosting for accepted Season 2 projects, the custom build | `/village-os` | a software node in the page's structured data; the repository's generated overview | Blank when measured. Words being built (2.1, 2.1a) |
| Village OS: facts and history | `/village-os` (3.1b) | the release's identity file (4.6) | To write |
| Village OS: the agent API and connector | a section of `/village-os`, and the repository's `docs/` | each village's OpenAPI file and skills | Live, and described in few places (4.4, 4.5, 4.8, W5) |
| United Planet | up.regencivics.earth | its own `llms.txt` (2.8b) | The pages are in the United Planet lead's pull request 292 (2.8a). Its own files are this program's to build (2.8b) |
| multiplayer.earth and Space of Love | multiplayer.earth's home page, and its other pages | `llms.txt`, structured data | Being built (2.9, 2.10). Facts page to write (3.1c) |

---

## 6. The work

Seven workstreams. Each row names where it lands and who holds it. "This program" means the llm-discoverability session, which lands work by pull request. Status says only what is true on the date at the top of this plan. The Evidence column stays empty until a row lands: it then holds the pull request, the merge commit, and the date someone other than the builder looked at the live address. A row reads "landed" only with all three.

**Who is who.** "The hub coordinator" is the session that sets the landing order on the hub and keeps the list of files other lanes are holding. "The Village OS coordinator" is the session that merges in village-os and cuts its releases. On 2026-12-23 it asked this program to take the whole system registry, and this program accepted: the registry, the discovery document, the rule for a village nobody has named, and the connector's tool hints, OpenAPI test and version are this program's to build and that coordinator's to merge. "The connector lane" is the Village OS session that builds the connector itself. "The site audit session" owns multiplayer.earth's page words and ships one pull request there. "The United Planet lead" coordinates everything on United Planet's address.

A row owned by another lane counts as open, with no builder, until that lane's coordinator has said yes in writing. Its Status then reads "accepted" with the date. A row with no answer after seven days goes to section 11.

**Shared hub files.** Several rows need lines in files that other hub lanes also change: `server/_core/index.ts` (the sitemap, one `llms.txt`, robots.txt and sitemap for each host, `/.well-known/api-catalog`, the noindex header), `server/_core/vite.ts` (where a page's status is decided), `client/index.html` and `client/src/App.tsx`. Each new handler lives in its own file under `server/lib/` and registers with one import and one call. Those lines travel in a pull request the hub coordinator reviews and places. On 2026-12-23 the hub coordinator opened three of these to this program: the sitemap block in `server/_core/index.ts`, `server/_core/vite.ts` and `client/index.html`. The coordinator still sets when each change lands.

**Order.** (1) The first baseline (7.3), before the first W1 change merges. Its hand half waits on section 11, item 27. (2) W1. (3) The facts page for each service (3.1, 3.1b, 3.1c) and `/village-os` (2.1), each with its words in the page itself. A first version of 3.1 ships with the history as dated events and no founding year, so it does not wait on item 2 of section 11. (4) The legacy register goes to Rye the same week (6.1), because an old page with specifics can still beat an official page. (5) The rest of W2, then W4, W5 and the rest of W6. W7 runs alongside all of it. Section 10 lists the pull requests, and on the hub the hub coordinator sets the order they land in.

### W1. Stop saying things that are untrue (first, because it is the cheapest harm to remove)

| # | Item | Where | Who | Status | Evidence |
|---|---|---|---|---|---|
| 1.1a | Example campaigns: "example" in the title and the words, the pages marked noindex, no Project markup and no sitemap entries, and the `/campaigns` lead counts real campaigns only | hub `server/_core/crawler-content.ts` (the project and campaign-list resolvers) with its tests; `server/lib/project-page.ts` for the list the sitemap reads | this program | being built and reviewed, pull request (b), for the label, the markup and the count. The noindex mark needs the server's noindex answer and follows with 2.6. The sitemap entries follow with 2.4 | |
| 1.1b | A real approved project's page states its public facts: only fields the public project feed already publishes (its name, place, type, website and video), and nothing else from an application | the same resolvers, with a new `server/lib/project-public-facts.ts` | this program | being built and reviewed, pull request (b). Sitemap entries follow with 2.4. Anything beyond the feed's fields waits on section 11, item 5 | |
| 1.2 | Pause: every machine-read sentence about live sessions reads the three pause switches when it is asked for, or is not written at all. Read at request time: the generated `llms.txt` (4.1) and the crawler words for `/season2`, `/play` and the empty line on `/campaigns`, each moved from the static table to a resolver that calls the reader in `server/lib/livePause.ts`. The Learn articles carry no sentence about live sessions and link to `/schedule`. The two hand-kept `llms` files lose their live-session lines by hand with 1.12 if 4.1 has not landed first | hub `server/_core/crawler-content.ts`, `shared/learn/`. `/schedule`, `/connect` and the Season pages are the hub coordinator's | this program and the hub coordinator, so each page and its crawler words say the same thing | open | |
| 1.3 | The crowd-pooling Learn article uses the crowdpool canon's own words and stops describing a loan route that is off. It is a rewrite with a legal read | hub `shared/learn/crowd-pooling.ts`, added by name to `GUARDED_FILES` in `scripts/check-banned-terms.mjs` beside the other `shared/` entries. The other Learn articles stay outside this guard, because one of them says "funded" in its ordinary sense | this program; wording through the Legal session | open | |
| 1.4 | The claim that every game publishes a project feed, in three places | hub `client/src/pages/Network.tsx`, `server/_core/crawler-content.ts`, and one line of `llms.txt` | this program | the page sentence and the crawler words: being built and reviewed, pull request (b). The `llms.txt` line: open, by hand with 1.12 if 4.1 has not landed first | |
| 1.5 | Village OS: the English-only lines, the overview that says the connector is not built, the documents still titled with the old name, the module count typed by hand | village-os `README.md`, `AGENTS.md`, `START_HERE.md` (its change adds the compose check to the run), `docs/VILLAGE_OVERVIEW.md`, `CONTRIBUTING.md`, `docs/ARCHITECTURE.md`, `docs/FORK_RUNBOOK.md`, `docs/I18N.md`. At the Village OS coordinator's request the same pull request also corrects, in the skills and the OpenAPI file each village serves, the line on where a member makes a token, and replaces a release number typed by hand in two setup files with how to find the newest. `AGENTS.md` and `START_HERE.md` name no repository file the starter kit lacks. `PLATFORM_FOUNDATION.md` still carries the old name and follows. A check that holds these lines to the code follows in 3.5b | this program; the Village OS coordinator merges. Founders get the corrected kit with the next release | being built and reviewed, Village OS pull request 1 | |
| 1.6 | The hub's pin to a Village OS release: the repository's address under the organisation, the release, and the reviewed commit of the setup guide. The rule for moving it is in section 4.5 | hub `shared/villageOsOffer.ts`, and `shared/villageOsOffer.test.ts`, which pins the old address | this program prepares the change; a person reads the setup guide at the new commit before it merges | open | |
| 1.7 | Church pages name hub addresses as their canonical address, and the church's structured data says it is the same thing as regencivics.earth | hub `server/_core/core-crawler.ts`, `client/src/pages/core/CoreJsonLd.tsx`; the canonical address is set in `server/_core/vite.ts` | this program; the hub coordinator sets when it lands | open | |
| 1.8 | Blog posts: dates in a standard form, team authors typed as an organisation | hub `scripts/prerender-blog.mjs` | this program | open | |
| 1.9 | Machine-read lines about the cooperative that are not `COOP` sentences: the crawler words for `/opportunity` and `/apply`, and the glossary's land trust entry. Each becomes a `COOP` sentence or goes | hub `server/_core/crawler-content.ts`, `client/src/pages/Glossary.tsx` | this program; any new sentence through the Legal session | open | |
| 1.10 | Crawler words that kept wording their pages have dropped since 2026-09-27: `/season2`, `/ally`, `/play`, the first draft `/network` says a session produces, and every line that says the incubator is running now. `/season2` also gets its own title: today it answers with the home page's | hub `server/_core/crawler-content.ts` | this program, copying the pages' current words; wording about tokens and swaps through the Legal session | open | |
| 1.11 | Token and season lines outside the crawler words: one blog line about tokens, the governance Learn article (token names, the number of governance tokens, the curriculum weeks), and the Learn lines that say the incubator is running or cite weeks the curriculum does not have. Token lines use `COOP.tokensNote` and `COOP.coopTokens` | hub `client/src/data/blogPosts.ts`, `shared/learn/` | this program; token wording through the Legal session | open | |
| 1.12 | Dead community links in every page's code and in both hand-kept `llms` files, replaced with the ones in `shared/communityLinks.ts`. Needs no decision and goes first | hub `client/index.html`, `client/src/components/StructuredData.tsx`, `client/public/llms.txt`, `client/public/llms-full.txt` | this program; the hub coordinator sets when it lands | open | |
| 1.13 | The hub's own English-only line about Village OS | hub `shared/villageOsOffer.ts` (`facts`). The same words sit in a consent sentence a founder agrees to on the hosting form, and that sentence changes only through the Legal session | this program; the Legal session for the consent sentence | open | |
| 1.14 | The remaining pause lines: the answer in every page's code about joining sessions, `/embed/season`, the client's event markup, `/connect`, and the blog lines that send readers to live sessions | hub `client/index.html`, `server/routes/embed.ts`, `client/src/components/StructuredData.tsx`, `client/src/pages/Schedule.tsx`, `client/src/data/blogPosts.ts`. `/connect` is the hub coordinator's | this program; the hub coordinator sets when it lands | open | |
| 1.15 | The crowdpooling sentence is typed by hand in 14 files and turns false the day real campaigns open. Every copy reads `CROWDPOOLING_WORDING` | hub, 14 files | this program | open | |
| 1.16 | The hub repository's front page and the prompt it gives contributors' assistants still carry the September description. The cooperative paragraph and the disclaimer come from `COOP`, all three sentences of the disclaimer, and the prompt is rewritten from this plan's identity table | hub `README.md`, `.human/visions/AI_BUILDER_PROMPT.md` | this program | open | |
| 1.17 | The withdrawn research claims still stand in code comments, in the old harness's report text and in two older documents: the Bing overlap figure, the line that three agent browsers read a page before running anything, and one account setting's old name | hub `server/lib/indexnow.ts`, `server/_core/index.ts`, `scripts/agent-baseline/`, `docs/agent-surface/PLAN.md`, `docs/agent-baseline/control-2026-09-23.md` | this program | open | |
| 1.18 | The public project feed lists only the application statuses Rye has named, says so in its own description, carries a version, and leaves out a website value that is not an address. This lands before the integration page and the OpenAPI file call the feed stable (3.2, 3.3) | hub: the feed handler in `server/_core/index.ts`, placed by the hub coordinator | the hub coordinator places it, or this program with its yes | waits on section 11, item 5 | |
| 1.19 | The remaining lines the fact check lists. Blog posts: token names that are not ours, an approval step and a sign-in step that do not exist, a season described in a way Season 2 did not run, and counts with no public source. Crawler words: what `/apply` says projects receive, and what `/governance` says runs by itself. Token lines use `COOP.tokensNote` | hub `client/src/data/blogPosts.ts`, `server/_core/crawler-content.ts` | this program; wording about tokens and the treasury through the Legal session | open | |
| 1.20 | The hub's own assistants are told about us in prompts typed by hand. One still calls ReGen Civics a fund and ties the earlier fund tokens to it. The site guide still sends people to an open session and names neither Village OS nor United Planet. Each prompt takes its facts from the facts source. The site guide reads the pause switches when it is asked, and names Village OS and United Planet with each one's own sentence. The fund-claims gate's rules run on every prompt file | hub `server/lib/video-tutor-context.ts`, the site guide's instructions in `server/_core/oauth.ts`, and the other prompt files | this program; wording about the cooperative and the tokens through the Legal session | open | |

### W2. Be readable

| # | Item | Where | Who | Status | Evidence |
|---|---|---|---|---|---|
| 2.1 | `/village-os`: words, a title with the name in it ("Village OS by ReGen Civics"), and a software node in the page's structured data. The words say what Village OS is (its one sentence), who it is for and the ways to start. The node carries no price and no version. The hub's own page may name Amora, which has said yes to being named there | hub `server/_core/crawler-content.ts`, the head block of `shared/villageOsOffer.ts`, the title in `client/src/pages/VillageOs.tsx` | this program | being built and reviewed, pull request (b). The sitemap entry rides with 2.4 | |
| 2.1a | What the `/village-os` words leave out, held by a test. They follow the page's own switches: no membership sentence, and no code link, repository address, starter kit or setup guide, while each switch is off. They leave out the line that says the code opens soon (section 11, item 13), the English-only line until 1.13 corrects it, and the sentences on who hosts a village and who a custom build is contracted with until item 15 is answered. `/village-os/host` is a request form the app marks noindex: it gets its own title and a few lines on who hosting is for, no software node and no sitemap entry, and it is classed private (2.6) | the same files and their tests | this program | being built and reviewed, pull request (b). The branch still writes the code-opens-soon line, the English-only line and the sentence on who hosts a village, and it comes back to this row before the pull request opens | |
| 2.1b | The facts on `/village-os` that belong to Village OS (licence, languages, core modules, version, the agent surface in one line) are read from the identity file Village OS publishes with each release. `shared/villageOsOffer.ts` keeps the hub's own offer only: the ways to start, hosting and the custom build | hub `shared/villageOsOffer.ts`, `server/_core/crawler-content.ts`; the village-os release file (4.6) | this program; the Village OS coordinator for the release file | open; needs 4.6 | |
| 2.2 | Unknown `/.well-known/` and `/embed/` addresses answer 404 on every host. Only an address with a real handler behind it answers 200 | hub `shared/appRoutes.ts` and its test | this program | being built and reviewed, pull request (c). Merges after section 11, item 28 | |
| 2.3 | robots.txt rewritten: one group for every agent. It closes only the private screens and the sign-in hand-off, by their real route names, and leaves the rest of `/api/` open, because engines that run JavaScript load page data, share images and resized images from there. A comment welcomes training crawlers, worded for regencivics.earth only, since the up. and core. hosts serve this same file until they have their own (2.8b, 2.14). The shared training token group is added only once its syntax is checked against a primary source and those two hosts serve their own files | hub `client/public/robots.txt`, a new `server/robots.test.ts` that reads the file by its group rules, and the robots lines in `server/ai-accessibility.test.ts`, which name three agent groups the new file drops | this program | being built and reviewed, pull request (c). The branch holds three groups today, the training token group among them, and it comes back to this row before the pull request opens. Merges after section 11, item 28 | |
| 2.4 | Sitemap: real dates or none, no test or example entries, every readable public route, real projects included. Example campaigns leave it through the list in `server/lib/project-page.ts` | hub: the sitemap block in `server/_core/index.ts`; `server/lib/project-page.ts` | this program; the hub coordinator sets when it lands | open | |
| 2.5a | Blank routes whose words we wrote: `/blog`, `/map`, `/recordings`, `/season-schedule`, `/apply/alliance`, `/regen-games`, `/multiplayer`, and the Ship pages under the Ship rule in section 9. Then the rest of the blank fixed pages, in order of use | hub, new resolver files beside `crawler-content.ts` | this program | open | |
| 2.5b | Blank routes drawn from the database with text we wrote or reviewed: each quest, tool, event, play and Ship log. Project words use only the fields the public feed publishes (1.1b) | the same, one resolver for each family, each with its 404 (2.12) | this program | open | |
| 2.5c | Routes that show members' own words or names: profiles, a member's posts, forum categories and tags. Each needs a yes on what a crawler may read, and the security checklist for public input, before any build | a decision first | Rye decides (section 11, item 6); then this program | waits on Rye | |
| 2.6 | A guard: every route pattern in `shared/appRoutes.ts` has a class in a new `shared/routeClasses.ts`: public (words and its own title), private (answers with a noindex header), redirect, or held back by rule (the legal pages, until Rye and counsel release them). The classes sit in their own file because three audit scripts read `appRoutes.ts` as text. The sitemap is built from the public class | hub `shared/routeClasses.ts` and a new test; the noindex header needs a line in `server/_core/index.ts`, placed by the hub coordinator, and the sitemap block there is open to this program | this program. Pull requests that add a route are told before the guard lands | open | |
| 2.7 | The client component stops removing the server's structured data and stops adding its own six entries. The home page stops declaring a second organisation and website entry, and `/fund` a second set of questions. The file and its mount stay: the fund-claims gate names the file, and the mount sits in `client/src/App.tsx` | hub `client/src/components/StructuredData.tsx`, `client/src/components/JsonLD.tsx` | this program; one look in a browser after the change, to set beside the reading of 2026-12-23 | open | |
| 2.8a | United Planet's own address, the pages: the hub's structured data, author, keywords, feed and icon come out of its pages; its lists reach a reader without JavaScript; a hub path, an unknown Quest or League and a missing Upgrade answer 404; both addresses of a page name the up. one as canonical; personal pages ask to be left out of search | hub, United Planet's files | the United Planet lead, in its own pull request (number 292) | theirs, in progress | |
| 2.8b | United Planet's own address, the files: its own `llms.txt`, robots.txt and sitemap (public pages only), built from United Planet's own page words. The diff goes to the United Planet lead before the pull request opens, and the `llms.txt` lands with the hub's (4.1a) | hub; the routes are lines in `server/_core/index.ts` | this program; the United Planet lead reads the diff first; the hub coordinator sets when it lands | open, after pull request 292 | |
| 2.9 | multiplayer.earth: every page's words in plain HTML, structured data, sitemap, feed. Before it merges, this program asks the site audit session to confirm that the plain `/work-with-me` words carry the page's own disclaimer | rye-cordon-website | the site audit session | being built by the site audit session; no pull request is open yet (checked 2026-12-23) | |
| 2.10 | multiplayer.earth `llms.txt` and `llms-full.txt`: three new files (the copy, the generator and its test) handed to the site audit session, which adds the two routes that serve them and keeps the two helpers they import exported. The writings and the book are listed and linked, never copied in (section 11, item 9) | rye-cordon-website `shared/llmsCopy.ts`, `server/llms.ts`, `server/llms.test.ts` | this program builds; the site audit session lands | built, in review. Nothing serves them until that session's pull request carries the routes | |
| 2.11a | Measure: for five hub pages, ask each assistant's page reader (the tool an assistant uses when a person gives it an address) to quote a sentence that exists only in the hidden block. One sitting, no wait for an index. One reader was tested on 2026-12-23 and kept the hidden words | no code | this program, with the hand check (7.6) | open | |
| 2.11b | Words in the page itself. Test A counts only those, so the official pages come first: the Learn template (which carries 3.1 and 3.2), `/village-os`, and each official page in section 5. How it is done is decided with the hub coordinator and Rye on the numbers from 2.11a, before any build. The choices run from placing the same words where a reader keeps them, to drawing a page on the server from the app's components as ADR-89 does for the home page and `/fund`. Doing that for every page is the largest job this plan could take on: those two pages took three pull requests in December | hub `server/_core/crawler-content.ts`; the place the words are put is in `server/_core/vite.ts` | this program; the hub coordinator sets when it lands | waits on 2.11a and section 11, item 26 | |
| 2.12 | A made-up record answers 404 in each route family: an unknown project, quest, tool, event, bounty, play, hymn, Ship log, forum post, profile or blog address, an unknown `/embed/` address, and the `/404` address itself. Each family's resolver reports "no such record", and a failed database read never counts as one | hub `server/_core/crawler-content.ts` and new resolver files; one line in `server/_core/vite.ts`, where the status is decided | this program; the hub coordinator sets when it lands. Unknown addresses on United Planet's host are in its lead's pull request 292 (2.8a) | open. The unknown `/embed/` prefix is being built with 2.2 | |
| 2.13 | Static crawler words stop being a second copy. Each static entry is built from the constants its page reads, starting with the pages whose facts change: `/`, `/season2`, `/apply`, `/play`, `/ally`, `/schedule`, `/campaigns`, `/village-os`. Until an entry has moved, it records a hash of the page file it was read from, and a test fails when that file has changed and the entry has not been read again. New words under 2.5a and 2.5b follow the same rule | hub `server/_core/crawler-content.ts`, a new test | this program | open | |
| 2.14 | The up. and core. hosts answer only their own pages. Pull request 292 already does this for the up. host, where a hub path answers 404 (2.8a). On the church's host a hub path answers 404 or redirects to regencivics.earth (section 11, item 20), so the church's address stops serving the hub's pages. The church host gets its own `llms.txt`, robots.txt and sitemap | hub `server/_core/vite.ts` and `server/_core/index.ts` | this program builds the church host's files with 4.1; the hub coordinator places the host rule and sets when it lands; Rye decides 404 or redirect | open | |
| 2.15 | A village's robots.txt lets the two agent documents be read (`/api/agent/v1/openapi.json` and `/api/agent/v1/skills`), ahead of its `/api/` rule. This row changes nothing else about a village's crawler policy. Row 2.16 is the one other change | village-os, the robots handler | this program builds; the Village OS coordinator merges | waits on Rye's answer (section 11, item 10), which the Village OS coordinator is bringing | |
| 2.16 | A village nobody has named tells search engines to stay away until it has a name. A named village's pages name one address as their own: the site address its emails already use | village-os | this program builds (Village OS pull request 2, in two small parts); the Village OS coordinator merges. That coordinator agreed the rule on 2026-12-23. It sets a default for a new village, which is Rye's to decide (section 9), so it goes to Rye with items 10 and 11 of section 11 | open; ships only with Rye's yes | |
| 2.17 | The welcome dialog on a first visit: decide what a visitor with no stored state sees, so an agent that reads the screen meets the page | hub, the intro gate | the hub coordinator decides with Rye; this program supplies the browser reading | open | |

### W3. Say what each thing is, on its own official page

| # | Item | Where | Who | Status | Evidence |
|---|---|---|---|---|---|
| 3.1 | "What ReGen Civics is today": one sentence, what exists now, a "2022 and now" table (the first season, SEEDS, the 2022 Hypha setup, and where each stands today), what it is not, a visible date. Its words are drawn in the page itself (2.11b). A first version ships with the history as dated events and no founding year, and with no current counts until Rye marks some public (section 11, items 2 and 4) | hub: a new file in `shared/learn/`, its import in `shared/learnContent.ts`, the slug list in `shared/learnContent.test.ts`, and one `related` slot in two existing articles | this program writes; the Legal session words "what it is not" and anything about the 2022 design; Rye reads before it ships, because every Learn article carries Rye's name as its author | open | |
| 3.1b | "What Village OS is today": its one sentence, who makes it, the licence, the languages, what a village gets, how an assistant connects, what it is not, a visible date and version. Built from the Village OS identity file and shown in the page itself at `/village-os` | hub `server/_core/crawler-content.ts`; the village-os release file (4.6) | this program; the Legal session words "what it is not" | open | |
| 3.1c | "What multiplayer.earth is": whose site it is, what is hosted there, what lives elsewhere with links, what it is not, a visible date. Built from the same lines as its `llms.txt` | rye-cordon-website | this program writes; handed to the site audit session | open | |
| 3.2 | "Integrate with ReGen Civics": the public feeds and their shape, the crowdpool contract and its version, calendars, what a village connects to, what is in the code and does not work for outside sites yet, who to write to | hub: the same four edits as 3.1 | this program writes; Rye reads before it ships | open | |
| 3.3 | An OpenAPI file and a schema for the two public feeds, generated from the code that serves them and listed in `/.well-known/api-catalog`; the feeds' junk addresses cleaned. The project feed is called stable only after 1.18 | hub; the catalog route is one line in `server/_core/index.ts`, placed by the hub coordinator | this program | open | |
| 3.4 | The identity table as `shared/entities.ts`, used by the structured data in every page's code, `llms.txt` and the two articles. It imports the entity sentence from `shared/fund.ts` and never restates it | hub; the block is in `client/index.html` | this program; the hub coordinator sets when it lands | waits on section 11, items 1 and 2 | |
| 3.5 | Village OS: a public overview and an `llms.txt`, written by the registry generator into `docs/registry/`, the tree main already owns, so no workflow changes. They are built from a hand-kept list of public entries that a signed-out probe cross-checks, and only from entries a person has checked. The product name, home and source addresses come from constants that already carry a brand note. The files carry the release version and no date. `README.md` links to them. A copy at the repository root waits for the owner of `ci.yml` | village-os `scripts/registry/` (`build.ts`, `sources.ts`, `model.ts`, a new `public.json`) and `README.md`. Never the generator's output | this program builds (Village OS pull request 9); the Village OS coordinator merges | open | |
| 3.5b | The facts the code decides in the README, `AGENTS.md` and `START_HERE.md` (module count, languages, licence, the agent surface in one line) become generated regions, the way `docs/ECONOMICS.md` already has them. A guide the starter kit's contract keeps out of the generated set gets a test that compares its language line with the languages the code ships | village-os `README.md`, `AGENTS.md`, `START_HERE.md`, `scripts/registry/` | this program; the Village OS coordinator merges. After the ten pull requests in section 10 | open | |
| 3.6 | Village OS: words for the roughly thirty public, agent and webhook routes the registry leaves blank. Each route that gains words leaves the debt list in the same change, or the check fails | village-os `scripts/registry/words/route.json`, `scripts/registry/debt.json` | this program writes them, marked as not yet checked by a person (Village OS pull request 5); the Village OS coordinator names who checks them, and merges | open | |
| 3.7 | The repository About boxes, topics and website, and the organisation profile | GitHub settings | Rye (text drafted). The Village OS boxes wait on section 11, item 13 | open | |
| 3.8 | A machine-readable description for the three rows of section 5 that have none: an item list for the Tools Library now. For Custom Games and the Ship, a description with no price in it until the Legal session says who the seller is and how the Ship's ask is worded | hub `server/_core/crawler-content.ts`, each from the same module as its page | this program | open | |
| 3.9 | The registry made true before it is published: who may use each route (its door) read from what the server really answers, the fourteen stones on the road to launch added, and cut sentences and titles mended | village-os `scripts/registry/` | this program builds (Village OS pull requests 3, 4 and 8); the Village OS coordinator merges | open | |
| 3.10 | Three more kinds in the registry, so it can answer integration questions: token scopes, the published protocols and the hosting variables | village-os `scripts/registry/` | this program; the Village OS coordinator merges. After the ten pull requests in section 10 | open | |

### W4. Keep it current by construction

| # | Item | Where | Who | Status | Evidence |
|---|---|---|---|---|---|
| 4.1 | Hub `llms.txt` and `llms-full.txt` written by the server when asked, one for each host, from the facts source and live state: the three pause switches, the example flag on campaigns, any number the metrics table has marked public. Nothing is committed as a copy. The route sets its own short holding time (section 4.5). The files have the shape the current `llms.txt` text asks for (version 2.1, November 2026): one H1, a summary, prose above the first H2, and H2 sections that hold only link lists. Pages point to the file with `rel="describedby"`. `llms-full.txt` is outside that text, so it stays only while it is built from the same rows | hub: a new generator and its route (one line in `server/_core/index.ts`, placed by the hub coordinator) | this program | open | |
| 4.1a | What the generator replaces, and what holds it. The two files in `client/public/` go, and the build stops adding a blog section to its own copy. A test holds the generator for each state (paused and running, examples only and a real campaign, numbers and none), and the daily audit builds the files again and compares. United Planet's file is row 2.8b and lands in this same pull request. The church's follows 2.14. Both join the fund-claims surfaces (the July plan's open item C8) | hub `scripts/prerender-blog.mjs`, `scripts/check-fund-claims.mjs`, and the four tests that read the old paths (`server/ai-accessibility.test.ts`, `server/learn-publication.test.ts`, `server/site-copy.test.ts`, `server/fund-claims-guard.test.ts`) | this program | open | |
| 4.2 | The advertised-addresses check runs in CI, reads `llms.txt`, robots.txt and the discovery documents, and makes the requests | hub `scripts/check-advertised-endpoints.mjs`, `.github/workflows/ci.yml` | this program | the step that runs today's check in CI, where an address it cannot place now fails: being built and reviewed, pull request (c). Reading `llms.txt`, robots.txt and the discovery documents, and making the requests: open | |
| 4.3 | IndexNow on every public content change and for changed routes after a deploy | hub | this program | open | |
| 4.4 | Village OS discovery document: product name, source and docs links, and links to the agent documents, added beside the existing fields, and its peers flag made true. The document is signed and built inside `server/index.ts`, which may not grow, so its builder moves to its own module first. The version change rides with the coordinator's release | village-os `server/index.ts` and a new module beside it; addresses come from constants that carry a brand note | this program builds (Village OS pull request 6); the Village OS coordinator merges. The source link waits on section 11, item 13 | open | |
| 4.5 | Village OS connector: tool hints that match what each tool does, a test that holds the OpenAPI file to the agent routes both ways, and version labels that move, with a dated changelog | village-os | this program builds (Village OS pull request 7); the Village OS coordinator merges | open. One part waits for Rye's words | |
| 4.6 | Each release carries its registry, its public overview and a small identity file as release files, so "what does release X do" has an address and the hub can read the facts it shows (2.1b) | village-os release job | the Village OS coordinator, who owns the release job | proposed, no answer yet | |
| 4.7 | An integration changelog on the hub with its own feed, the redirect rule for moved addresses, and the readers list (which of our services reads which surface) | hub; one line each in village-os and rye-cordon-website | this program | open | |
| 4.8 | The connector's own words as a live source of integration truth: its instructions line, the skills index and each skill's tool list are generated from the tool table, with a version that moves when the table changes. Once the connector speaks the 2026-07-28 revision, the skills are served through the connection itself, so a connected assistant reads them again when they change | village-os | this program writes the generator and its test; the connector lane holds the connector's code and says yes first | proposed, no answer yet | |
| 4.9 | The registry readable by the village's own assistants and by a connected assistant, filtered by what the reader may see | village-os | this program builds (Village OS pull request 10); the Village OS coordinator merges | open | |

### W5. Be found inside assistants

Assistants suggest only what their own directory lists (section 3, item 5). A directory is the reviewed list of connectors inside an assistant's app. The cheapest first listing: one assistant's directory accepts a working remote connector at one fixed address from any paid account after an automated scan. A village is self-hosted, so that listing can only be one village's own connector, with that village's yes. A listing that covers every village needs the directory's reviewed tier.

| # | Item | Who | Status | Evidence |
|---|---|---|---|---|
| 5.1 | A "connect your assistant" page per village with the steps for each assistant that accepts a pasted address today. Steps are published only for an assistant that 5.7 has tested | the connector lane (wording from this program) | proposed, no answer yet | |
| 5.2 | Readiness for directory review. It was assessed, and the findings were sent to the connector lane. The list stays out of public files. The parts this program now builds are row 4.5 | the connector lane; this program for 4.5 | findings sent | |
| 5.3 | One submission packet reused for every directory: privacy and terms addresses, a support contact, a docs page, an icon, a test village with a password login, test prompts, a short video | this program prepares; Rye submits | waits on section 11, items 2, 16 and 25 | |
| 5.4 | An entry in the open connector registry, published by the release job | the Village OS coordinator, who owns the release job | proposed, no answer yet. Waits on section 11, item 13 | |
| 5.5 | One endpoint or one per village: a village is self-hosted, so each has its own connector. One directory takes a single global address only, one takes per-village addresses only on its reviewed tier, and one through a template. A read-only network endpoint on the hub would be listable everywhere | Rye decides (section 11, item 17) | open | |
| 5.6 | The hub's own read tools (the September plan's P2 to P6: entry paths, ten read tools, a connector, a participation request). The September plan's P1 (five more explainers) and P7 wait with it | a product build of its own, after W1 to W4 are green and Rye says go. Its corrected premises are recorded in `docs/agent-surface/PLAN.md` | later | |
| 5.7 | Before 5.1 and 5.3: connect a village's connector from each named assistant that takes a pasted address, and write down what happens (sign-in, the tool list, one read, one confirmed write, and who may do it: plan, country, admin approval). Only Claude has been tested. Screen the 43 tools against each directory's excluded uses | the connector lane, with this program | proposed, no answer yet. Needs the test village (section 11, item 16) | |

### W6. Be described correctly elsewhere

Mostly Rye's accounts and relationships. This program prepares each item so it takes minutes. The register behind bar E has one row for each outside page, with its owner, its address and the date it was last checked. It is kept outside the repository, because it lists other people's pages.

| # | Item | Owner | Prepared by this program | Last checked | Evidence |
|---|---|---|---|---|---|
| 6.1 | The legacy register: each 2022 page that engines still read (playlists, the Hypha description, the litepaper, the slide guide, Notion pages, SEEDS pages), its owner, its address and the dated banner or new text for it. Banner wording for anything that describes the 2022 design goes through the Legal session | Rye, and each page's owner | register drafted | | |
| 6.2 | Webmaster consoles for all three sites: verify, submit sitemaps, request indexing of the facts pages, read the two free AI reports, and read the edge's AI crawler settings and the search console's switch for AI features while signed in (section 11, item 21). Ask Brave to fetch the stale routes again | Rye (the July plan's R1 and R8) | steps written | | |
| 6.3 | Directories that own our questions: a current listing and one contributed article each | Rye (the July plan's R4) | drafts prepared | | |
| 6.4 | Wikidata items for ReGen Civics and Village OS, each with our own one sentence and address. Wording goes through the Legal session before anything is submitted | Rye (the July plan's R3), after items 1, 2 and 13 of section 11 and the naming questions that are with Rye directly | drafts wait on the names | | |
| 6.5 | One short, plainly titled, dated video per service | Rye | | | |
| 6.6 | Outreach: podcasts, guest essays | Rye (the July plan's R5) | | | |
| 6.7 | ChatGPT's business profiles (beta since 2026-11-10): check whether they accept an organisation like ours, and claim the profile if they do. It lets the owner set the website, description and category | Rye | steps prepared | | |
| 6.8 | Bar E's check: a small script kept beside the register, outside the repository. It fetches each outside address and tests the outcome bar E names. This program runs it on each panel date, and only the date, the count of rows and the count that pass go into `AI_VISIBILITY_LOG.md` | this program | to write | | |

Items 6.2 to 6.6 have waited on Rye since July. They go to Rye as one packet for one sitting of about an hour, 6.2 first, each with its text ready to paste.

### W7. Measure

The design is in section 8. These rows build it.

| # | Item | Where | Who | Status | Evidence |
|---|---|---|---|---|---|
| 7.1 | The daily audit and its schedule: one pass over every public address with a plain reader, a fixed sample of 34 pages under each assistant's crawler name, and a marker header on every request. Its reports keep the fourteen-day count for bars A, B and D, and print how far behind the hub's pin is. It carries a first hand-written facts file, which 7.2 replaces | hub `scripts/llm-audit/` (new) and `.github/workflows/llm-audit.yml` (new, the repository's first scheduled workflow) | this program | being built and reviewed, pull request (d). The size of its crawler sample differs from section 8 today (section 10) | |
| 7.2 | A facts file for each service, generated from its facts source: an id for each fact, the pages that must state it, the exact words or pattern that count as stating it, and the list of needed facts for each panel question. On the hub it is rendered from the new `shared/facts.ts`. Each service also publishes its small identity file from the same source (section 4.5), and each repository keeps its list of the sentences it holds about another service | hub, village-os, rye-cordon-website | this program; each coordinator merges its own | open | |
| 7.3 | The first baseline, before the first W1 change merges: the audit runs once on every host, and ten questions (at least one that names each service and one integration question for each) are put to the real assistant tools, with the answers kept word for word. They are scored by hand once the facts files exist (7.2). A second reading follows when W1 and the facts pages have been live for fourteen days, and the two are set side by side at the top of `AI_VISIBILITY_LOG.md` | `docs/agent-baseline/`, `AI_VISIBILITY_LOG.md` | this program runs the audit; Rye names who asks the questions, and with which accounts (section 11, item 27) | open | |
| 7.4 | The model panel (section 8, Layer 2): three arms, plain checks first, a judge that is not answering, twenty stored answers with known marks, and the test of whether one key reaches each maker's own search. The old harness is repaired before any reuse: its command-line guard runs when the file is imported, it has no Anthropic model, its roster is unchecked, same-day runs overwrite each other, and its report calls every crawled address public and prints "no" for an address that answers 200 with the app's HTML | hub `scripts/agent-baseline/` | this program | waits on section 11, items 22 and 23 | |
| 7.5 | The change drill (section 4.5): once for each kind of change, the time of the change and the time each served file showed it | a dated table in `AI_VISIBILITY_LOG.md` | this program | open | |
| 7.6 | The monthly hand check: ten questions asked in the real apps | the apps | Rye names who asks, and with which accounts (section 11, item 27) | open | |
| 7.7 | Real crawler visits, read from the server log: a daily count for each agent and host with the audit's marked requests left out, the list of agents widened to the ones named in the December research, and the public crawl archive's index checked monthly for each host | hub `server/_core/index.ts` (one line, placed by the hub coordinator) and the audit script | this program | open. A first reading of thirty days was taken on 2026-12-23 (section 2) | |

---

## 7. Guards

A guard is a check that fails a build. Each one exists because something on this list went wrong at least once.

| Guard | Repository | State |
|---|---|---|
| Cooperative sentences come from `shared/fund.ts`; no retired claim; no typed traction number on summary surfaces | hub | exists. It checks phrases and imports on its listed surfaces, and does not compare a sentence with its source |
| Crawler words about the cooperative equal a `COOP` sentence or fail; no present tense about its members, holdings, land, votes or terms | hub | to build (1.9) |
| Banned crowdpool terms | hub | exists; to add `shared/learn/crowd-pooling.ts` (1.3) |
| An example row never reaches structured data or the sitemap | hub | being built (1.1a) |
| Every route pattern has a class: public with words and its own title, private with a noindex header, redirect, or held back by rule | hub | to build (2.6) |
| A made-up address answers 404: under `/.well-known/` and `/embed/`, and a record under each public route family. A hub path asked of the up. and core. hosts answers 404 or redirects to regencivics.earth (section 11, item 20) | hub | being built for the two prefixes (2.2); to build for the rest (2.12, 2.14); the up. host is in pull request 292 (2.8a) |
| The serving test (`server/crawler-serving.test.ts`, 25 checks through the real server) runs after the build | hub | exists, and is skipped in both CI jobs because no build is there when tests run; to fix with 2.6 |
| robots.txt, read by its group rules, holds what row 2.3 sets out | hub | being built (2.3) |
| The `llms.txt` generator, beside the tests in row 4.1a: its output names every row of section 5; the cooperative sits under its own heading and no heading above it says offer or offering; it contains nothing on the "never say" list; it has the shape row 4.1 names | hub | to build (4.1, 4.1a) |
| Every address `llms.txt` advertises answers and is allowed by robots.txt | hub | to build (4.2). A narrower check runs in the local gate, and pull request (c) adds it to CI: it reads addresses typed in code, skips any path with a file extension (so both feeds), never reads `llms.txt` or robots.txt, and makes no request |
| Every page's code: community links equal `shared/communityLinks.ts`, no search box declared, no sentence that goes out of date | hub | to build (1.12, 3.4) |
| A static crawler entry is built from its page's constants, or its recorded page hash is current | hub | to build (2.13) |
| No file written at build (a Learn article, a static crawler entry) says a session is live, weekly or monthly | hub | to build (1.2) |
| A Learn article's `updated` date is on or after the last change to its file | hub | to build |
| `/village-os` follows the page's own switches: no membership sentence and no code link while each switch is off | hub | being built (2.1a) |
| No prompt for one of our own assistants states a retired claim, or a live session while a series is paused | hub | to build (1.20) |
| Each public feed's served shape equals its generated schema, and the payload carries its version | hub | to build (3.3) |
| The project feed lists only the statuses Rye has named | hub | to build (1.18) |
| The integration page prints the contract versions from `shared/hubContract.ts` | hub | to build (3.2) |
| Every listed sentence about another service matches that service's published identity file | daily audit | to build (7.1, 7.2, 4.6) |
| Registry output equals what the code makes; nothing new ships without words | village-os | exists. It does not check that a description is true |
| The facts the code decides in the Village OS README, `AGENTS.md` and `START_HERE.md` equal what the code makes | village-os | to build (3.5b) |
| The OpenAPI file matches the agent routes, both ways | village-os | to build (4.5) |
| Every connector tool and scope in the code is named in the registry, the OpenAPI file, the skills index and the instructions line | village-os | proposed (4.8) |
| `llms.txt` lists every public page and post, no private path, no dash, only links the data holds | multiplayer.earth | built with 2.10, in review; not merged |

The hub's pin to a Village OS release has no guard, on purpose (section 4.5).

**The two lists bar D reads.** Every machine-read file is on one of them, and each row number says where the file gets its check. Most have none yet.

- **Generated** (a test holds the generator, and the daily audit builds the file again and compares): the hub's `llms.txt` and `llms-full.txt` (4.1, 4.1a); United Planet's and the church's own `llms.txt`, robots.txt and sitemap (2.8b, 2.14); the hub's crawler words for Learn, project, forum and list pages; the hub sitemap (2.4, 2.6); the hub's feed, which has no row yet; the feeds' schema and OpenAPI file, and `/.well-known/api-catalog` (3.3); the integration changelog and its feed (4.7); the facts file and the identity file for each service (7.2, 4.6); the Village OS registry, public overview and `llms.txt` (3.5); a village's discovery document (4.4); a village's robots.txt, which its handler writes from that village's own setting, so a test holds the handler and the audit only reads the file (2.15); the connector's instructions line and skills index (4.8); multiplayer.earth's page words, sitemap, feed and `llms` files (2.9, 2.10).
- **Hand-written and held** (a named guard fails when its source changes): the hub's static crawler entries (2.13); the hub's robots.txt (2.3); the structured data in every page's code (3.4); the Learn articles (the `updated` guard above); the prompts for the hub's own assistants (1.20); the hub's README and contributor prompt (1.16); the Village OS README, `AGENTS.md` and `START_HERE.md` (3.5b); the Village OS overview for machines (1.5); the Village OS OpenAPI file (4.5).

---

## 8. Measurement

Three layers, cheapest first. Deterministic checks run free and daily. Model questions run twice a month to start. The pass conditions are in section 1.

**Hosts the audit covers.** The list in section 1. Each report says in its first line that a village's own pages are reported and never counted.

**Layer 1: the daily audit (free, no secrets).** One script, run on a schedule by GitHub from the hub repository. A fault it finds on another service's host is passed to that service's coordinator the same day. Each day it fetches every public address of every host once with a plain reader, and a fixed sample of 34 pages under each assistant's crawler name. Every request carries a marker header, and our own crawler log leaves out requests that carry it (7.7). The total stays under a thousand requests a day and two a second. A village's agent documents are fetched once a day with one reader, because a village limits how often they may be asked for.

It checks: status; the three counts of Test A (the text that remains, the text inside `noscript`, the text inside hidden containers); a title no other public page on the host carries; exactly one canonical address, the page's own, answering 200; structured data that parses; robots.txt, read by its real group rules, allowing every address that `llms.txt` and the discovery documents advertise; a made-up address of each kind answering 404, and a hub path asked of another host answering 404 or a redirect to regencivics.earth; each facts-file entry present on the pages that should state it; each "never say" pattern absent; each listed sentence about another service matching that service's published file; each generated file equal to a fresh build; versions in agreement. It prints how many releases the hub's pin is behind (section 4.5).

It cannot see how the edge treats a real crawler's own address, so Layer 3's reading of real crawler visits covers that. It writes a dated report as a build artifact and opens or updates one issue when something fails. The hub repository is public, so the issue and the artifact are public too. They name the check and the address and quote no sentence. A "never say" hit about money, the cooperative or a person is written in the public report as one private finding, with no check name and no address. This program runs the same script on its own machine to read the detail and takes it to Rye, who passes it to the Legal session. Anything that reads as a weakness goes to Rye the same way. Results never go to the hub's main branch by themselves, because a commit there deploys.

**Layer 2: the model panel (paid, small).** About 45 questions, 15 for each service, in four groups: ones that name us ("what is Village OS by ReGen Civics"), integration ones ("how do I connect an assistant to a village", "does ReGen Civics have an API"), ones that test a mix-up with a similar name (their wording is kept beside the panel's key, section 4.3), and ones that do not name us. Each goes to one current model from Anthropic, OpenAI, Google and Perplexity, five runs each, in three ways of asking, called arms:

- **Search.** The engine's own search is available and the engine decides whether to use it. The run records whether it searched. We never force a search: forcing one moved results by about 20 points in the one study that tested it. An engine reached through a relay must use its maker's own search. A cell answered through another search service is dropped and counted.
- **Recall.** No tools. It shows what training left behind. An engine with no such mode is left out of this arm.
- **Grounded.** The model is handed our own published files as a crawler receives them. A wrong answer here is a fault in our documents.

Every answer is stored with the exact model id, the time, the facts file version and each service's live version, and no run overwrites another. Plain checks run first: was the right name used, which addresses were cited (ours, legacy, others), which "never say" patterns matched, and does each number match its live public source. A judge then marks claims against the facts file. The judge is a model that is not answering in the panel. It runs at temperature 0, and each claim it quotes must be found word for word in the answer. At the start of every run it is tested on twenty stored answers with known marks, and its agreement is printed at the top of the report. A search cell with no sign of retrieval is labelled "no retrieval" and its share is reported for each engine. It stays in all four bars, because the person asking would have received that answer. A run made inside the time a provider says it takes to pick up a change is labelled as a reading of the old state. The report gives one score for each assistant in each arm.

Before the panel scores any question about money, the cooperative, tokens or investing, the Legal session supplies the expected answer (section 11, item 23). The old fifteen queries keep running once a month on the old instrument (the same search tool, one run, is our address in the link list), so the August series continues like for like. Put through the new panel they start a new series, and the two are never set side by side. Two of the fifteen ask where to invest. They stay as tracked questions with no target.

Cost at today's prices, for the search and recall arms run twice a month: about 25 US dollars a month on small models and about 100 on mid-tier ones. The grounded arm and the judge are extra and are not costed yet. The first run on small models measures them before any mid-tier run. Before the first paid run, one test settles whether a single key reaches each maker's own search or each maker needs its own key. The answer sets how many keys and limits Rye is asked for (section 11, item 22).

**Layer 3: first-party reports and a hand check.** The free AI reports in the webmaster consoles. Our own crawler log, kept as a daily count for each agent and host with the audit's marked requests left out: an agent that came last week and stayed away this week is a line in the report. The public crawl archive's index, checked once a month for each host. The edge's AI crawler settings for the two hosts behind it, read by Rye once and again after any change there. Once a month, ten questions asked by hand in the real apps.

`AI_VISIBILITY_LOG.md` stays the running record. Each entry says which instrument produced it.

---

## 9. Rules that bind this work

These come from canon, the coordinators and counsel. Where one conflicts with an item above, the rule wins and the item changes.

- All three repositories are public. No private detail, no live weakness and no host that is not already public goes into a commit, a pull request, an issue or this plan.
- Every sentence about the cooperative comes from `shared/fund.ts`. No return, yield, listing or offer language anywhere. Legal wording goes to the Legal and crowdpooling session first.
- No number reaches a public file until the metrics table publishes it.
- A village's address speaks for that village. Text in the Village OS repository says "a village running Village OS" and names no village. The hub names a village only with that village's yes. This program adds nothing to a village's address that shows a person's name, role pay or applicants. Counts follow the rule Village OS already publishes under: counts, never names. What a village publishes about its own structure, and what an assistant may read on its address, stay that village's own settings, and the default for new villages is Rye's decision.
- Village OS: never commit generated output; new routes live in their own file; the wire name `custom-game-foundation` never changes; no present, unfixed weakness of a live village goes into a public document. Pull requests go one at a time, opened ready so the checks run, and the Village OS coordinator merges. A change reaches villages only with a release, and each release needs Rye's word.
- The church, ReGen Civics and the cooperative are three things (`COOP.entities`). The church's public copy carries no founder names, and its structured data links to no person.
- The ReGen Ship is a church program. Machine-read words about what a voyage asks for come from the ship's own pages and `docs/SHIP_VARIABLES.md`, and the Voyage Offering is described as canon describes it: voluntary, never required, never a rental charge.
- multiplayer.earth: a number appears only if `client/src/data/facts.ts` holds it and `/sources` shows it. Private pages are never listed, linked or described. Wherever the coaching offer is described to a machine, the page's own disclaimer travels with it. Rye's writings stay all rights reserved, so no file offers their full text in bulk without Rye's word.
- Same HTML for every visitor who is not signed in. No page is varied by crawler name.
- The writing rules apply to every generated sentence: plain words, no em-dashes, no contrast framing.
- Work lands by pull request in all three repositories. On the hub, the hub coordinator sets the landing order, and this program merges nothing there unless the coordinator or Rye says so. This program merges nothing in the other two.
- A merge to the hub's main is a deploy, and a deploy reloads open pages within about ten minutes. Hub pull requests are few and batched. None merges during Davos week, 17 to 23 January 2027, during a live session, or in a window the hub coordinator has closed. After pull request (a), status updates to this plan, log entries and baselines ride with a pull request that carries work.
- A change people can see passes the UI gate before it lands: a story in `harness/stories.tsx` and the audit, run on GitHub by pushing `audit/<name>`. This covers 1.3, 1.4, 1.6, 1.13, 1.19, 2.1, 3.1, 3.2, any change to the welcome dialog (2.17) and the code link (section 11, item 13).
- GitHub does the heavy work. Typecheck, the full tests and the build run in the pull request's checks. On the shared computer every heavy step waits in one shared queue, so this program runs only the truncation audit and single test files there.
- A security review (`docs/GOLDEN_RULE.md`, step 4) runs before anything that touches sign-in, tokens, `/.well-known/` discovery or cross-site settings ships: the pin and the setup guide (1.6), any route that shows members' words (2.5c), the integration article, the OpenAPI file and the catalog (3.2, 3.3), the prompts for the hub's own assistants (1.20), and the model panel's key. What a review finds stays out of the public repository.

---

## 10. Landing plan

Nothing below is merged on 2026-12-23. Each line is one pull request.

**The hub.** Each is its own pull request, built in a separate clone. The hub coordinator sets the landing order. The first baseline (7.3) is taken before (b) merges, and its hand half waits on section 11, item 27.

| | Branch | What it carries | State |
|---|---|---|---|
| (a) | `claude/llm-truth-plan` | These documents: this plan, ADR-96, the 2026-12-23 baseline and findings, the log entry, the note on `docs/agent-surface/PLAN.md` and two index lines | open as a pull request |
| (b) | `claude/llm-crawler-truth` | `server/_core/crawler-content.ts` and tests, the head block of `shared/villageOsOffer.ts`, the title in `client/src/pages/VillageOs.tsx`, one sentence in `client/src/pages/Network.tsx`. Example campaigns labelled, real projects' public facts, `/village-os` words and software node, the network sentence (1.1a, 1.1b, 1.4, 2.1, 2.1a) | being built and reviewed |
| (c) | `claude/llm-discovery-files` | `shared/appRoutes.ts` and its test, `client/public/robots.txt` and a new `server/robots.test.ts`, one step in `.github/workflows/ci.yml` that runs the advertised-addresses check (2.2, 2.3, and the first half of 4.2) | being built and reviewed |
| (d) | `claude/llm-audit` | `scripts/llm-audit/**` and `.github/workflows/llm-audit.yml` (7.1) | being built and reviewed |

The branches hold a little more than these lines name, and each pull request's own file list is the record. On 2026-12-23 (b) also carried `server/lib/project-public-facts.ts` (1.1b) and two shared modules whose words it does not change, `shared/campaignProgress.ts` and `shared/crowdpoolCopy.ts`. (c) also carried the check itself (`scripts/check-advertised-endpoints.mjs` and its test, with a comment in `scripts/gate.mjs`), more serving tests, and a small test seam in `server/_core/vite.ts`, a file the hub coordinator has opened to this program. (d) carried a first hand-written facts file, which 7.2 replaces.

Three branches differ from this plan today. (b) still writes three lines that row 2.1a leaves out, and (c) holds three robots.txt groups where row 2.3 sets one. Each comes back to its row before its pull request opens. (d) fetches five pages for each host under each crawler name where section 8 says 34 pages, and one of the two numbers changes.

Not yet started, each its own pull request: the `llms` generator, with United Planet's files (4.1, 4.1a, 2.8b); the structured data clean-up (2.7, 3.4), with the dead community links (1.12) landing first and on their own if 3.4 is still waiting on items 1 and 2 of section 11; the facts and integrations Learn articles (3.1, 3.2); made-up records answer 404 (2.12); static entries from page constants (2.13).

**Village OS.** One pull request at a time, opened ready, merged by the Village OS coordinator. Each ships with the next release, on Rye's word. The order agreed on 2026-12-23:

1. Docs truth, branch `wt/llm-truth-docs` (1.5). Being built and reviewed.
2. A village nobody has named tells search engines to stay away until it has a name, and a named village names one address as its own (2.16). Two small pull requests.
3. Registry doors from what the server really answers (3.9).
4. The fourteen stones on the road to launch, in the registry (3.9).
5. Words for the public, agent and webhook routes (3.6).
6. The discovery document's added fields, and its peers flag made true (4.4).
7. The connector: tool hints that match behaviour, a test that holds the OpenAPI file to the routes, a version that moves (4.5). One part waits for Rye's words.
8. Cut sentences and titles in the registry (3.9).
9. The generated public overview and `llms.txt` (3.5).
10. The registry readable by the village's own assistants and by a connected assistant, filtered by what the reader may see (4.9).

**multiplayer.earth.** Three new files handed to the site audit session for its pull request (2.10). Built, in review.

---

## 11. Decisions for Rye

Each has a recommendation. Work that does not depend on an answer goes ahead.

**What we say about ourselves**

| # | Decision | Recommendation | What waits |
|---|---|---|---|
| 1 | The organisation's public name in structured data ("ReGen Civics" or "ReGen Civics Alliance"), and the one spelling of the founder's name | "ReGen Civics", and "Rye (Rieki) Cordon". No alternate name is declared until the Legal session has read the question | 3.4, 6.4 |
| 2 | The founding year, and which sentence says who runs ReGen Civics | The year: state the history as dated events (2022 first season, and so on). Who runs it: `shared/fund.ts` already publishes a sentence that names an operating body (`COOP.entities`), and some pages word it differently. Rye says which sentence stands. A change is worded by the Legal session and made once, in `shared/fund.ts`. Until then every generated file quotes `COOP.entities` as it stands and adds no second answer | 3.4, the year in 3.1, 5.3, 6.4 |
| 3 | Example campaigns for crawlers: labelled, or hidden | Hidden from the sitemap and structured data, marked noindex, and labelled as examples in the title and the words, until real campaigns open | nothing; 1.1a builds this version, and the noindex mark follows with 2.6 |
| 4 | Which current counts Rye confirms and marks public in the metrics table | The candidates are with Rye directly. Until one is public, no page on any of the three sites states a count, and that includes the live count line on multiplayer.earth | 3.1 ships with dated history and no current counts |
| 5 | Which application statuses the public project feed lists, and whether a crawler may read any application answer beyond the feed's fields | Approved and active only, and nothing beyond the feed's fields | 1.18, and the word "stable" in 3.2 and 3.3 |
| 6 | What a crawler may read on pages that show members' own words or names: profiles, a member's posts, forum categories and tags | Nothing new until Rye says yes, one family of pages at a time, and the security checklist for public input has run | 2.5c |
| 7 | Test and placeholder posts in the public forum | Hide them in production, and keep hidden posts out of the sitemap | 2.4 |
| 8 | Older documents in the public repositories that predate the ruling of 2026-09-27 (ADR-62 records that Rye deferred any scrub until after 2026-10-04) | The Legal session says what stays and what moves out, and Rye decides. The list is with Rye directly | bar C for the repository pages, 6.1 |
| 9 | multiplayer.earth: whether the full text of Rye's writings and the book may go into one bulk file (`llms-full.txt`), and what rights line structured data carries for them | Listed and linked, never copied in, which is how 2.10 is built. Full text only on Rye's yes, with the rights line from `NOTICE` | 2.10 |

**Village OS and villages**

| # | Decision | Recommendation | What waits |
|---|---|---|---|
| 10 | Whether every village's robots.txt lets the two agent documents be read. They are already public by address | Yes. The Village OS coordinator is bringing items 10 and 11 to Rye in one list, so this program does not ask separately | 2.15 |
| 11 | A village's own `llms.txt` while its entrance is on, and the defaults for new villages | A file that says only what software runs there and where its agent documents are, with one switch for the village. Rye's answer also says whether it is on by default and whether a village already running changes without acting. Nothing about the village itself without that village's yes. For a village nobody has named, the default is that search engines are asked to stay away until it has a name (2.16) | a village's own `llms.txt`, bar B for the agent API row, and the release that carries 2.16 |
| 12 | Whether Amora is named as the live example outside the hub | It is Amora's own yes to give, asked by Rye. The hub's own pages already name Amora with its yes | 5.1, 5.3, and any page outside the hub that would name it |
| 13 | Turn on the Village OS code link on the hub page, and start pointing machines at the repository | Yes, in this order: someone reads the setup guide at the new commit and the pin moves (1.6), the Village OS coordinator confirms in writing that the conditions ADR-69 sets for that switch are met, then Rye sets `VILLAGE_OS_SHOW_REPO` on the production service | The page keeps saying the code opens soon. Waiting on the same yes: a repository address in structured data (2.1), the repository's topics and website (3.7), the source link in the discovery document (4.4), the registry entry (5.4) and the Wikidata item (6.4) |
| 14 | The About boxes of the three repositories and the organisation profile | Text drafted; ten minutes in GitHub settings. The Village OS boxes follow item 13 | 3.7 |
| 15 | Who hosts a village, and who a custom build is contracted with, in one sentence each | Rye says what is true, the Legal session words it, and the two sentences go into `shared/villageOsOffer.ts` | those two sentences in 2.1a |
| 16 | A test village a reviewer can sign in to; under whose name the connector is submitted to each directory; whose privacy policy covers a village's connector | No test village exists yet: Rye names when one will, and who fills it. The name and the policy go to the Legal session together with item 2. No submission goes out before | 5.3, 5.4, 5.7 |
| 17 | One connector address per village, or a read-only network address on the hub as well | Both: the village connector for members, a read-only network address for directories that want one | 5.5, 5.6 |

**Hosts, accounts and measurement**

| # | Decision | Recommendation | What waits |
|---|---|---|---|
| 18 | United Planet's canonical address (Rye, with the United Planet lead, until United Planet moves to its own domain) | up.regencivics.earth. Pull request 292 builds this answer | 2.8a |
| 19 | gov.regencivics.earth: retire or rebuild; www: add the redirect | Redirect both names to the hub now. Take gov out of canon and out of the hub's configuration until it is rebuilt | canon clean-up |
| 20 | A hub path asked for on the church's host: 404, or a redirect to regencivics.earth. United Planet's host answers 404 in pull request 292, so this is about the church's host | Redirect | 2.14 |
| 21 | What real crawlers receive: the AI crawler settings at the edge in front of regencivics.earth and the village's address, and the search console's switch for AI features | Rye reads the settings while signed in (ten minutes) and tells this program what they say. This program adds its reading of the last thirty days of the server's crawler log to the baseline | the line in section 2 that says no host varied its answer |
| 22 | A key and a spending limit for the model panel, and where the key lives | A key made for the panel alone, kept at the provider with a hard limit of 100 US dollars a month set there to start. That covers the two arms this plan has costed, on mid-tier models, so the first small-model run says whether the limit must move. It is stored as a GitHub Actions secret that only scheduled runs on the hub's main repository can use. Pull requests never reach it. A first test settles whether one key reaches each maker's own search or each maker needs its own key and limit | Layer 2 of measurement, 7.4 |
| 23 | The expected answers to questions about money, the cooperative, tokens and investing, and whether the old funding and investing queries stay in the panel | Ask the Legal session. Those questions carry no target until it answers | Layer 2 of measurement, 7.4 |
| 24 | How wording reaches the Legal session | Rye opens a way for this program to send wording there, or names who carries it | 1.3, 1.9 to 1.11, 1.13, 1.19, 1.20, 3.1, 3.1b, 3.8, 6.1, 6.4, and items 1, 2, 8, 15, 16, 23 and 25 |
| 25 | Privacy and terms pages readable by reviewers and crawlers | Ask the Legal session to confirm the pages as they stand today; then their words are served to crawlers | 5.3, and bar A for the legal routes |
| 26 | Words in the page itself: how the hub gets them there, and how far to go | Official pages first, by the smallest change that passes Test A. The rest is decided with the hub coordinator on the numbers from 2.11a | 2.11b, 3.1, 3.2, bar A on the hub |
| 27 | Who puts the ten baseline questions, and after that the monthly ten, to the assistants in the real apps, and with which accounts | One person Rye names this week, on accounts that person already holds. This program prepares the questions and the score sheet. The first asking comes before pull request (b) merges | 7.3, 7.6, and the first W1 merge |
| 28 | ADR-96 changes two earlier rules: robots.txt stops closing `/api/` to named AI agents, and an unknown address under `/.well-known/` answers 404 | Yes to both | the merge of pull request (c) (2.2, 2.3) |

Decisions that cannot sit in a public file are with Rye directly.

---

## 12. Not doing

- A2A agent cards, NLWeb, WebMCP, a web-root `agents.md`, ai.txt, TDMRep and RSL: no assistant reads them yet, or they exist to opt out. One vendor's connector certification: it needs a verified business account, and its sign-in rules do not match our connector yet.
- Paid visibility trackers, forum seeding, self-ranked lists, and changing dates without changing content.
- Serving anything different to a crawler than to a person.
- Counting `llms.txt`, structured data, Markdown copies or the discovery catalogs as visibility work.
- A build check on the hub's pin (section 4.5).
- Drawing every hub page on the server before 2.11a has measured the need.

---

## 13. History

What shipped under the July plan (the crawler-visible pages, the Learn hub, the feed, the crawler log, the removal of the interceptor that served crawlers empty errors) is recorded in `archive/LLM_DISCOVERABILITY_PLAN_2026-07.md` and `SHIPPED_LOG.md`. The September and October agent-surface work (19 pages given words, 11 old addresses redirected to pages with words, server redirects, the baseline harness) is in `docs/agent-surface/` and `docs/agent-baseline/`.
