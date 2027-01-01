# LLM audit

One script that fetches our own public sites the way AI crawlers do and says, host by host, whether an assistant can read them, understand them, and get true and current facts from them.

It is Layer 1 of the measurement in version 2 of `docs/planning/LLM_DISCOVERABILITY_PLAN.md` (dated 2026-12-23, section 8, row 7.1): free, no secrets, run every day by GitHub and by hand after every change.

A check that passes when it should fail is worse than no check. Every rule here has a unit test, and every unit test has a case that must fail. The whole audit also runs in the tests against a made-up site, so a check the runner forgets to call fails there.

## What it audits

| Host | What it is |
|---|---|
| `regencivics.earth` | The hub |
| `up.regencivics.earth` | United Planet's game site, built inside the hub |
| `core.regencivics.earth` | The church's site, built inside the hub |
| `multiplayer.earth` | A personal site |
| the Village OS repository | Three public files, read as plain text: `README.md`, `START_HERE.md` and `docs/VILLAGE_OVERVIEW.md` |
| each village running Village OS | Read on every run from the hub's public list at `/api/network/games.json`. No village is written into this folder. A game the list marks as still being built is named and left alone. |

A village's own pages are that village's choice. The audit reports what it finds on them and never counts it. What counts on a village's address is what the platform publishes for every village: its discovery document and its documents for assistants. Those are asked first, once a run, with one reader. A host on the list is audited as a village only when its own `/api/platform/info` says it runs Village OS.

It also reads three version stamps for Village OS: the release the hub points at (`shared/villageOsOffer.ts`), the latest release of the repository, and the version each village reports.

## The four tests

The plan says the work is done when its tests hold on every service. The scoreboard has one column for each of the four a machine can run on a page.

| Test | It holds when | Checks under it |
|---|---|---|
| A, readable | Every public page gives its words in the page itself, its own title and one canonical address to a reader that runs no JavaScript. Nothing answers "found" for a page that does not exist. robots.txt lets crawlers read every address we point them to. | The address answers. The page has at least 200 characters of its own words in the page itself. Its title is one no other page on the host carries. It names its own address as its one canonical address, and that address answers. No public page asks not to be indexed, and no private screen is on a list handed to crawlers. A made-up address answers 404: two fixed ones, one in each family of routes, and each address that says a page is missing. Every address an llms file or the sitemap names is open to crawlers in robots.txt, and answers. A village's documents for assistants are open in its robots.txt. Each crawler gets the same page as everyone else. The sitemap lists its own host's addresses, lists at least one, and every part of it answers. |
| B, understandable | Each thing we run has an official page that says what it is, and a description machines can read beside it. | One row for each thing the plan's section 5 lists, with four answers: the official page has its words in the page itself, the host's own `llms.txt` links it, its description for machines is there and parses, and robots.txt lets crawlers read that description. `llms.txt` is there where expected, is the host's own file, and starts with a heading. Structured data parses. Every "must contain" rule in `facts.json` holds. A village's documents for assistants answer as JSON. |
| C, accurate | What machines read about us is true. | No page says anything on the "never say" list, the fund-claims gate's own lists included. A page that names an example campaign says example beside the name. No host serves another host's llms file. A page that names Village OS gives its full name or links its official page. |
| D, current | A change at the source reaches what machines read. | No page says what a switch has changed: live sessions while a series is paused, or a pause once the series runs again. The feed and the sitemap list the same posts. The sitemap's dates are real: they are never all one day. Two warnings sit here too: a village that reports a version other than the latest release, and a pin that names another address for the Village OS repository. |

Each cell of the scoreboard reads `failing / run`: the checks of that test that fail on that host, and how many ran. A dash means no check of that test ran there. A dash is not a pass.

Under the scoreboard the report prints what each test does not measure yet, so nobody reads a low number as the whole of a test:

- A: a page as a browser draws it after scripts run, and what a crawler's own addresses receive through a CDN.
- B: whether each official page says who the thing is for, what it costs, its state today and how to connect, and whether an API file names every tool and feed the code has.
- C: what assistants answer when asked about us (the model panel, Layer 2 of the plan), and three items of the plan's never say list that no pattern can hold: present tense about the cooperative's members, who runs ReGen Civics, and the 2022 programme told as the present.
- D: whether a generated file equals a fresh build, whether it carries a version or a date, and the change drill.

The plan's program is complete when A, B and D pass for fourteen days in a row. C is decided by the model panel. The audit's C column is there because a machine can already catch these faults every day.

Words used above, in plain terms:

- **robots.txt**: a file at the top of a site that tells each crawler what it may read.
- **Sitemap**: a file that lists a site's addresses and when each last changed.
- **llms.txt**: a plain text summary of a site, written for AI assistants.
- **Canonical address**: the one address a page names as its own, so two copies of a page are not counted twice.
- **Structured data (JSON-LD)**: a block of JSON inside a page that describes it to machines. Each thing in it can carry an `@id`, an address that every site uses to point at the same thing.
- **User agent**: the name a reader gives when it asks for a page. Each crawler has its own.
- **noscript**: a part of a page meant for readers that run no JavaScript.
- **Hidden element**: a part of a page marked `aria-hidden="true"` or `hidden`, or kept out of sight by its own style.
- **noindex**: a mark on a page, or a header beside it, that asks search engines to leave the page out.

### Words in the page itself

Our own sites keep their words for crawlers in places some readers drop: inside `noscript`, and inside a block that is placed off screen and marked hidden. Test A counts only a page's own words. So each page gets these numbers:

| Count | What it holds |
|---|---|
| all | Every piece of text in the body, script and style included. |
| outside noscript | The same with `script`, `style`, `template` and `noscript` taken out. |
| visible | The same again with every hidden element taken out, however deep it is nested. |
| own | The visible words outside the site menu, the footer and dialogs: a `nav` or `footer` element, a `dialog` element, or anything with the role `dialog`. Every page shares those, so they are no page's own words. A page with fewer than 200 characters here fails Test A. |
| shared | The visible words inside the menu, the footer and dialogs. |
| inside noscript | The words that sit inside `noscript`. |
| inside hidden elements | The words that sit inside hidden elements, outside `noscript`. |

A page that fails is named one of two ways. "No words" means no place holds 200 characters. "Words out of the page itself" means the words exist, in `noscript` or in a hidden element.

A fact a rule asks for "in the page itself" may sit anywhere visible, the footer included. Only the 200 character count leaves the menu and the footer out.

### A page that asks not to be indexed

A noindex mark excuses a page from the page checks in two places only: on a screen that `facts.json` lists under `mayBePrivate` (sign-in, a status or confirm link, an edit form), and on an example campaign's own page. On every other address the mark is itself a failing check, and the other checks still run. So on the day a site tells crawlers to stay away from its public pages, the count of failing checks goes up.

A private screen that is listed in the sitemap or an llms file fails too: such a page has no place on a list handed to crawlers.

## Run it by hand

Node 22, nothing to install.

```bash
node scripts/llm-audit/audit.mjs                      # every host, about seven minutes
node scripts/llm-audit/audit.mjs --host hub           # one host: hub, up, core, multiplayer, village-os-repository, or a host name
node scripts/llm-audit/audit.mjs --host up --max 10   # at most 10 addresses per host
node scripts/llm-audit/audit.mjs --no-matrix          # skip fetching the sample pages as each crawler
node scripts/llm-audit/audit.mjs --strict             # warnings fail the run too
node scripts/llm-audit/audit.mjs --out some/folder    # where the report files go
node scripts/llm-audit/audit.mjs --public             # the copy that is safe to publish
node scripts/llm-audit/audit.mjs --history file.txt   # count the days in a row, and say what is new since the last run
```

It prints a summary: the scoreboard, what each test does not measure yet, then the ten worst kinds of failure. Each kind takes three lines: what it is and on how many hosts, one example with what that page got wrong and where most of the others sit, and what to do, with the plan row that holds the work. A kind that holds more than one rule names each rule. No line is cut short, so the summary is longer than one small screen. After that come the warnings, how far behind the hub's Village OS pin is, what could not be measured and what was not covered.

It writes these files into the `--out` folder (default `llm-audit-out`):

- `audit.md`: the report for people. It opens with the scoreboard and the rows of things we run. Every failure names its check, its rule and its address. A "never say" hit quotes the words the page used.
- `audit.json`: the same for machines, with every address fetched and every number measured.
- `summary.md`: the printed summary as Markdown, which the workflow puts in its issue.
- `status.txt`: a few facts for the workflow, one to a line.
- `history.txt`: with `--history`, the line that holds the last thirty days.

### Exit codes

| Code | Meaning |
|---|---|
| 0 | Nothing fails, and every host on the list was measured. There may be warnings. |
| 1 | At least one check fails. With `--strict`, a warning counts too. |
| 2 | The run could not finish: a bad option, a `facts.json` that does not hold together, or a host that could not be measured. |

A host could not be measured when its home page gave a bot challenge, a rate limit or no answer, when the audit had to stop asking it, or when the request cap was reached before the audit got to it. Nothing may have failed, and the run is still not a pass, so it exits 2 and the last line of the summary names the host. When checks fail on other hosts the run exits 1, and the last line still names the host that was not measured.

Three things never change the exit code:

- **One address that could not be measured.** An answer that is a bot challenge or a rate limit says nothing about the site. It is listed on its own, apart from failures and apart from passes. A run with such an answer does not count as a passing day, and the summary says so.
- **Reported, not counted.** What the audit finds on a village's own pages.
- **The pin.** The release the hub points founders at is moved by hand on purpose: someone reads the setup guide at the new release first. The audit prints how many releases behind it is and never fails on that number.

## Where results go

Results are never committed. A commit to `main` deploys the site, and a daily report must not do that.

- The workflow `.github/workflows/llm-audit.yml` runs the audit every day and keeps `audit.md`, `audit.json` and the summary as a build artifact for 30 days.
- It keeps one issue titled "LLM audit: failing checks" (label `llm-audit`) and rewrites its text on every run. The issue is open while anything fails. It closes only when a run finds nothing failing and measured everything it set out to. A run that could not measure a host, or that left addresses out, never closes it.
- Editing an issue tells nobody. So on a day when a kind of failure shows up that was not there on the last run, the workflow adds one short comment.
- A failing check does not turn the workflow run red. Many checks fail today, and a run that is red every morning teaches people to ignore red. The run goes red in three cases: the unit tests fail, the audit exits 2, or the count of held-back findings went up (see below).
- The folder `llm-audit-out` is where a run by hand writes. It is not committed. Leave it out of your commits.

### Fourteen days in a row

The plan counts the program as done when tests A, B and D pass for fourteen days in a row on every host. The workflow keeps that count in the issue itself, as one hidden line that holds the last thirty days and the kinds of failure on the last run. Each run reads the line, adds today and writes it back. The summary then says:

- how many days in a row A, B and D have been at zero with everything measured, out of 14;
- what is new since the last run: kinds of failure that appeared, that grew, and how many are gone.

A day counts only when the run audited every host, lost no coverage to a cap or a host that did not answer, and got a real answer to every request. Two runs on one day keep the worse of the two. A day with no run breaks the row. The line is public and can be edited by anyone who may edit the issue, so the audit reads it as data and drops whatever does not fit.

### The public copy

This repository is public, so its issues and its build artifacts are public too. The workflow runs the audit with `--public`, and every file it keeps is the public copy:

- It names each check and each address, and quotes nothing a page said: no matched words, no titles, no first lines.
- Findings from rules marked `"sensitive": true` in `facts.json` are held back. Those rules are about money, the cooperative or a person, and they include every rule built from the fund-claims gate's lists. The scoreboard counts them in one row of their own, named "held back", with no host, no check and no address.

Nobody is sent a held-back finding. Someone with the repository reads it by running the audit on their own computer without `--public`. So that such a finding is not missed, the workflow run fails on the day the count of held-back findings goes up, with one line that says only that. GitHub then tells the repository's owner. How those findings should travel from there is still to be settled.

## The facts file

`facts.json` is the ground truth the audit checks against. It holds public sentences only. A sentence about the cooperative is quoted from `shared/fund.ts`, word for word, and a reason either quotes that file or states only the rule. A test fails when a description, a reason or an about line says in its own words what the cooperative, the earlier fund design or the church is.

For each host:

| Field | What it is |
|---|---|
| `name`, `home`, `description` | The host's name, its home address, and the one sentence that says what it serves. |
| `expects` | Whether the host should serve its own `robots.txt`, sitemap, `llms.txt`, `llms-full.txt`, and the path of its feed or `null`. The audit reads addresses only out of an llms file the host is expected to serve. |
| `extraAddresses` | Addresses to fetch that the host's sitemap does not list. |
| `mustContain` | Rules that say what one address must carry. |
| `neverSay` | Rules that say what an address must never say. |
| `crawlerSample` | The five addresses fetched again as each crawler. Fixed here so every run compares the same pages. |
| `notHere` | Addresses that belong to another host. Asked of this host they must answer 404, or send the reader to the host they belong to. |
| `privateAreas` (hub) | Areas for signed-in people. The audit does not fetch them. |
| `mayBePrivate` (hub) | Screens for one person that the audit does fetch. Here a noindex mark is right. Keep the list short and sure: a public page put here by mistake is excused from every page check on the day it asks not to be indexed. |
| `mustAnswer404` (hub) | Addresses that say a page is missing, such as `/404`. They answer 404 themselves. |
| `routeExamples` (hub) | One real address for each public route that takes a parameter, such as `/blog/:slug`. A route with no entry is named in every report as not covered. |
| `neverJudged` (hub) | Routes whose addresses answer the same whether or not a record stands behind them, each with its reason: a private token, or a search. The audit asks no made-up address there, and the report names them. `server/lib/recordExists.ts` lists the same routes, and `server/record-exists.test.ts` holds the two lists together. |
| `kind: "files"` | A host that only holds files, such as the Village OS repository. Each path in `files` is read as plain text and held to the rules. |

Beside the hosts:

| Part | What it is |
|---|---|
| `everywhere.neverSay` | Rules for every host. |
| `everywhere.namedWith` | Rules of the form: where a page names a thing of ours (`whenNames`), it gives the full name (`mustSay`) or links the official page (`orLinks`). |
| `offerings` | One row for each thing the plan's section 5 says we run: its official pages, the first being the one the test reads, and its description for machines. |
| `fundClaimsGate` | Where the lists of `scripts/check-fund-claims.mjs` are run over served text. The plan names those lists as the pattern for a fund, an investment or a return. |
| `states` | Live state the rules depend on, each read from a public address at the start of a run, with one sentence for each answer. |
| `exampleCampaigns` | Where the list of example campaigns is read, what counts as saying example, how near the name it must stand, and the addresses of an example's own pages. |
| `villages` | The settings for each village on the public list, and the documents that count there. |
| `limits` | The 200 character bar, the request caps, and how many addresses on other sites the audit asks in one run. |

Besides the addresses in `facts.json`, the audit fetches every address in the host's sitemap, every address its llms files name, and, for the hub, every route pattern in `shared/appRoutes.ts` that has no parameter and is not in a private area. For each family of hub routes that take a parameter, such as `/blog/:slug`, it asks one made-up address and expects 404. It does the same under each prefix the server answers itself, such as `/embed`. A made-up address under a route on the `mayBePrivate` list may answer with a page that asks not to be indexed, and the report names each family that passed that way. A route on the `neverJudged` list gets no made-up address. Every other family must answer 404.

### Add a fact: a "must contain" rule

A rule names one address and one thing that must be there:

```json
{
  "id": "village-os-page-first-mention",
  "at": "/village-os",
  "phrase": "Village OS by ReGen Civics",
  "in": "any",
  "reason": "The official page names the software in full, in its title or its words (plan 4.2 and item 2.1)."
}
```

Give exactly one of:

- `phrase`: words that must appear, exactly as written, or a list of spellings of which any one counts. By default they must be in the page itself, which is what the plan's Test B counts. Add `"in": "head"` for the page's title or description, or `"in": "any"` for anywhere a reader without JavaScript could find them, hidden elements included.
- `address`: an address the page must link to or spell out. The whole address must match: a longer address that starts the same way is another address.
- `jsonLdId`: an `@id` the page's structured data must carry.

Every rule needs a `reason` that says where the fact comes from. A rule counts under test B unless it says `"test": "C"`. A sentence about the cooperative must be quoted from `shared/fund.ts` and carry `"source": "shared/fund.ts"`. A test fails if it is not there word for word. Such a rule also carries `"sensitive": true`, so a public report holds its finding back.

### Add a "never say" rule

```json
{
  "id": "season2-follow-live",
  "at": "*",
  "pattern": "\\bfollow\\s+Season\\s+(?:2|Two)\\s+live\\b",
  "flags": "i",
  "reason": "While Season 2 is paused, no page says people can follow it live (plan 4.3).",
  "fault": "It invites people to follow Season 2 live, and Season 2 is paused.",
  "todo": "Take the live-session lines out of llms.txt and llms-full.txt, or build them from the pause switches (plan rows 1.2 and 4.1).",
  "added": "2026-12-23",
  "onlyWhile": "season2-paused",
  "test": "D"
}
```

- `at`: `"*"` for every address on the host, one address, a path ending in `*` for everything under it, or a list of those.
- `pattern`: a JavaScript regular expression, written as a JSON string, so each backslash is doubled. It runs over the page's title, description and text, over each structured data block, and over the llms files and the feed.
- `flags`: `"i"` to ignore case, `""` to respect it.
- `reason`: the rule, in one sentence. The full report prints it.
- `fault`: what a page that breaks the rule got wrong, in one sentence that starts with "It". The summary prints it beside the example, so a reader sees what went wrong.
- `todo`: optional. What to do about it, with the plan row. Without it the summary gives the general advice for the check.
- `added`: the date, as `YYYY-MM-DD`.
- `onlyWhile`: optional. One state or a list. The rule runs only while every state named holds.
- `onlyWhileNot`: optional. One state or a list. The rule runs only while none of the states named holds. This is the other direction: a page that still says the sessions are paused once they run again.
- `test`: optional. `"D"` for a rule tied to a switch, so it counts under "current". Left out, the rule counts under C.
- `sensitive`: optional. Set it to `true` for a rule about money, the cooperative or a person. A public report holds its findings back.
- `except`: optional. A list of `{ "words": "...", "why": "..." }`. A match that lies inside those words is no finding, on any address, and the same figure outside them still is. Use it for one sentence that a person has read and found to say something else than the rule guards against. The words are five or more, and the pattern has to match them, so an entry that passes over nothing fails the facts check.

When a state cannot be read, the rules that wait on it are reported as "could not measure".

Keep a pattern narrow. A rule that fires on an innocent page teaches people to ignore the report. A return promise needs a number beside the word. A claim about live sessions needs the series named, or a state that makes the sentence untrue whatever series it means.

Then prove it. In `lib.test.mjs`, add the rule's id to `RULE_EXAMPLES` with at least one sentence it must catch and one near miss it must leave alone. The tests fail when a rule has no examples, when it misses its own example, when it fires on a near miss, and when it fires on a sentence from `shared/fund.ts` or `shared/siteCopy.ts`.

```bash
node --test scripts/llm-audit/
```

### The fund-claims gate's lists

`scripts/check-fund-claims.mjs` keeps retired claims and investment wording out of the source. It cannot read what a page built from the database serves, or what a host outside this repository serves. So the audit imports that file's lists and runs them over served text, on the addresses `fundClaimsGate` names. The audit's own six money rules stay beside them: they are narrower and carry plainer words for the report.

Every hit from the gate's lists is held back from a public report. One rule of the gate is left out, the one that puts any percentage near the word return or yield: it also fires on crop yields.

## How it reads

- The plain reader calls itself `regen-llm-audit/1.0 (+https://github.com/Rieki777/ReGenCivics.Earth/tree/main/scripts/llm-audit)`.
- It only sends GET requests, to public pages and public JSON.
- At most two requests a second and four at a time, a 20 second limit, and one retry. A whole run stays under 900 requests and one host under 450. When a cap is reached the report says which addresses were left out.
- A rate limit is never retried sooner than the site asked. When the site asks for more than five seconds, the address is not asked again. After three rate limits in a row from one host the audit stops asking that host, lists every address left on it as could not measure, and counts the host as not measured.
- It follows a redirect only to a host it was sent to audit. A redirect that leaves those hosts is where it stops, and the report says where the redirect points.
- Our llms files name a few addresses on other people's sites, such as a video channel or a chat invite. The audit asks each of those once, follows no redirect there, and asks at most 20 such addresses in a run. A refusal from another site says nothing about our link, so it is "could not measure". Only a 404, a 410 or a name that no longer exists is a dead link.
- A sitemap index may name a sitemap on another host. The audit names it in the report and does not fetch it.
- Each address is fetched once as a plain reader. With the crawler sample on, five addresses per host are fetched again as each of sixteen crawlers (the list is `CRAWLERS` in `lib.mjs`). The audit compares the status and the page once scripts and per-request codes are removed. A page is called different only after a second look, so a site that was redeployed between two requests is not blamed on a crawler. A village's pages are never fetched under a crawler's name.
- Every request carries the header `x-regen-llm-audit: 1`.
- The run's GitHub token, when there is one, goes with the calls to GitHub's API host and to no other address. `facts.json` is refused when it names another host for those calls.

### The hub's crawler log

The hub writes one log line for each page a crawler's name asks for, and people read that log to see which crawlers visit. That log does not read the audit's marker header yet (plan row 7.7). A run with the crawler sample on therefore writes about 210 lines into it under fourteen crawler names, which read as real visits.

For that reason the daily workflow runs with `--no-matrix` until row 7.7 lands, and a run by hand from the workflow page has a switch to turn the sample on. When you run the audit by hand without `--no-matrix`, tell whoever reads the crawler log for that day.

## What it cannot see

- What a search engine that runs JavaScript ends up indexing. The audit reads the first answer and runs no scripts.
- What a crawler's own addresses receive through a CDN. The audit sends each crawler's name from an ordinary address. A rule keyed on the name shows up here. A rule keyed on the crawler's real addresses does not.
- Anything behind sign-in.
- Text hidden by a stylesheet alone. A hidden element is one marked `aria-hidden="true"` or `hidden`, or one whose own `style` attribute keeps it from being drawn or places it off screen.
- Whether an assistant repeats our facts correctly. That is the model panel, Layer 2 of the plan.
- A person's name, pay or application on a village's address. No pattern can know a name, so that stays with the Village OS repository's own tests.
- Investment wording outside the fund-claims gate's lists and the audit's own money rules. A sentence that promises upside in words neither holds is not caught.
- Whether a generated file equals a fresh build. The plan asks for it, and it is not built yet.
- A real page for the routes that have no stored example. Each report names them.

## The files here

| File | What it is |
|---|---|
| `audit.mjs` | The runner: fetches, calls the checks, writes the report. |
| `lib.mjs` | Every rule, as a function that takes text and gives data: the robots.txt reader (RFC 9309), the word counts, the head and structured data readers, the sitemap and feed readers, the facts rules, the rows of things we run, the crawler comparison, the pacing rules, the history, the scoreboard, the reports. |
| `lib.test.mjs` | The unit tests for each rule. |
| `audit.test.mjs` | The whole audit, run against a made-up site with no request leaving the machine. |
| `facts.json` | The ground truth. |
| `index.js` | Loads the tests, so that `node --test scripts/llm-audit/` runs them. Node treats a folder given to `--test` as one file and runs its `index.js`. |

`scripts/agent-baseline/` is the older harness. It is kept as the record of the September baseline.
