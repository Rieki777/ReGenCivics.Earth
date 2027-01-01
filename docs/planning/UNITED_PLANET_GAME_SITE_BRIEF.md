# United Planet Game Site: Brief

**Date:** 2026-12-16
**Status:** v1 BUILT (2026-12-16), ADR-81: a working prototype inside regen-civics at `up.regencivics.earth` and `regencivics.earth/up`. See SHIPPED_LOG.md for what landed and the carryover.
**Ask (call of 2026-12-14, Lucian Tarnowski and Rye):** a game front end for United Planet's Quests, prototyped at `up.regencivics.earth`, in United Planet's brand, reusing what ReGen Civics and Village OS already do: sign up, a profile, signal which Upgrades you want to work on, get grouped and invited to meet, see the Quests, track the value you earn. Money and binding decisions go through Hypha. Once Lucian likes it, it moves to whatever domain he picks.

## Decisions (Rye, 2026-12-16)

1. **A gift.** This first build is a gift to United Planet. Lucian pays hosting and AI costs once it runs for him. Until then v1 makes no paid AI calls (the dormant-until-key pattern from Amora's Maia guide). One exception since 2026-12-22, at Rye's request: the archive reader. It makes a paid call for each part of a transcript, only when a curator presses Read, and `/curate` says so.
2. **A prototype first:** a working v1 to show Lucian.
3. **Under regen civics.** v1 lives in this codebase at `up.regencivics.earth` (way A below), with ReGen Civics accounts.
4. **Stars only.** No $ReGen or RGVoice on the UP site. Stars are recognition only in 2027: no transfer, no claim, no Hypha.
5. **Both sets of lenses.** ReGen's character modules (the five archetypes, Human Design, Pull a Card) alongside UP's own (the four elements, the six Council roles).
6. **A Village OS module next.** UP becomes an "UP Games" module in Village OS for any village that wants to connect in.

**This repository is public.** Budget figures, partner talks, token ideas and private people's names stay out of this file; they live in Rye's private notes.

## Decisions (Lucian, 2026-12-22)

His answers to the questions from the December call. Most come from United Planet's charter draft, which is under review until the end of the year, so the app and the charter should say the same thing. Where these differ from the whitepaper notes further down, these win.

| Question | Decision | On the site |
|---|---|---|
| Quests at launch | Quests open as they find the support they need. Backed to launch in 2027: Nutritious Food, Regenerative Living, Community Abundance. Could follow: Unleashing Potential, Societal Thriving, Nature Stewardship, Systemic Transformation, Planetary Health, Ubiquitous Energy. All sixteen stay on the site, and any Upgrade can be signalled | Done: the "nine launch at Davos" claim is gone, and every badge reads `upQuestStage()` |
| Names | A **Quest Steward** is a person. A **Quest Partner** is an organisation. "Quest Host" and "patron" go | Done, with a test that keeps them out |
| Circles | A team or a team of teams, up to a city or a nation, working on Upgrades in one or more Quests. Planned for 2028 | Done. Upgrade teams keep their name |
| Stars and tokens | The next build has Stars and no tokens. Record every contribution (who, what, when) from day one. Stars may be given for past work | Partly: `up_star_ledger` records who, what and when for five acts (passport, signal, team, invitation, a named Upgrade). Everything else goes in `up_contributions` (ADR-94): what, when and for which Quest, confirmed by its Steward or a curator, with no Stars and no amount |
| Council seats | Open at the start: a founding Council of up to twelve, invited by the Steward or Lucian, or recommended by Gaians. Gaia is the thirteenth: she speaks and never votes | Done (ADR-88): invitations by private link, people standing and being recommended, and Councils for a bioregion. Lucian or a curator invites the first Stewards at `/curate` |
| Joining a Quest | Open to anyone with a passport. Councils approve roles and never membership | Done (ADR-94): a Join button on every Quest, one press, no approval. A mission joined from a Quest's page joins the Quest too |
| Where Quest spaces live | One home on unitedplan.et, with one passport, one sign-in and one Stars total. Underneath, each Quest space can run on Village OS as a fork or a module, if identity, Stars and consent are shared | Not built |
| Lucian's editing account | All UP copy: pages, Quest and League descriptions, Upgrade text, calls to action. Never other people's content, nor the settings for roles, Councils and Stars. A change history with undo, and one or two more editors later | Not built. Curators can edit Upgrades at `/curate` |
| Video | Archive clips are linked by timecode, never copied. Uploads go to a new video host, with the service and storage region still to agree. Later, "your moments" lets a Gaian claim, share or restrict each moment they appear in | Not built |
| Money | Every money question goes to the legal session first. No money moves through the app until it has answers | Holds today |

**Still open with United Planet:** the exact test for a Quest to launch (a Steward, a founding Council and funding is the leaning); what to call a person or foundation that funds a Quest; the Council's goal, make-up and way of deciding, which wait for the charter; how later Councils are chosen; how voice works.

### Next build, in order (proposed 2026-12-22, waiting for Rye's go)

Live by 15 January, before the deploy pause for Davos week (17 to 23 January):

1. **Join a Quest, and a record of contributions.** A Join button on every Quest, open to anyone with a passport. One table for work that isn't a Star event: who did it, what it was, when, for which Quest or Upgrade, and who confirmed it. It holds no amounts of money and promises nothing.
2. **The founding Council on each launching Quest's page.** Built 2026-12-22, see below.
3. **Lucian's editing account.** Copy only, with every version kept and an undo.

### Built 2026-12-22 (ADR-88)

- **Founding Councils** at `/quests/<quest>/council`: up to twelve people around Gaia, private invitations, standing, standing behind one person per Quest, recommendations, and a Steward's own tools on the same page.
- **Bioregional Councils**, and the bioregions where a Quest's Mission Players live, each named once three of them live there.
- **From twelve people to a planet**, on How it works: 12, 144, 1,728 and 20,736 people, each level adding representation.
- **Partner pages** by private link, with a letter of intent that commits nobody. Amounts are typed into the curator tools and never into this repository.
- **Archive to Upgrades** at `/curate`: a transcript, a reader that proposes Upgrades with the exact words and moment, and a curator who approves each one and decides what shows.
- **Past games** to tick on the passport. Four of the 43 have a title, a place and dates we could confirm; curators add the rest.
- **Words:** Council Members and Mission Players. Nobody takes a seat.

For United Planet to settle: whether "money buys no voice" matches the charter; the make-up of a Council (the tools show a draft: a wisdom keeper, someone under 30 and a frontline practitioner); the dates and places of the other 39 games; who may see an Upgrade's speaker and words.

After Davos: Quest spaces on Village OS with one shared passport; "your moments" and video uploads; then Circles in 2028. Treasuries, tokens and part-token pay wait for legal answers.

### Building now: an editing account for Lucian (ADR-93)

Rye's go, 2026-12-23. An editor changes the site's words and nothing else, every version is kept, and a change shows without a deploy, Davos week included.

- **Part one**: the sixteen opening paragraphs first, then the Quests', Leagues' and Upgrades' own descriptions, on the Words tab in `/curate`.
- **Part two**: the wording of the pages, and editing on the page itself. An editor presses "Edit this page", or Ctrl+Shift+E, then any outlined words. The page shows them as they are written, and nothing is saved until Save. Still in the code: the top of the home page, the Council pages and the menu.
- Words that promise a return wait for an admin, and words about Stars, money or partnership are an admin's alone.
- Lucian has to sign in once before an admin can add them as an editor.

## Sources

| Source | Where | Read |
|---|---|---|
| Call transcript, 2026-12-14 | pasted by Rye | yes |
| Fathom recap of the call | Gmail, 2026-12-14 | yes |
| Brand email: two logos (United Planet purple, UP.Game white), Averta Light/Regular/Bold `.otf`, a 35-page style guide PDF | Gmail, "Fwd: brand guidelines and logos for United Planet and UP Game" | yes |
| Whitepaper, "United Planet: Remember the Future" (dated 11 Dec in the body, 4 Dec in the title) | Google Doc shared to Rye | yes |
| Partner deck, "2027, the Year of Quests" | Google Slides shared to Rye | yes |
| up.game, up.game/futurequests, up.game/apply, unitedplan.et, unitedplan.et/gaia-ai | public web | yes (text only) |
| "World Game Execution Plan" | a claude.ai artifact in Lucian's account, cited in the whitepaper's sources | **no, 403**. Ask Lucian to share it |
| Writing guidelines | the Fathom recap says Lucian would send them | **not received** |
| Lucian's voice note about the Quests | WhatsApp | not reachable from here |

## Their model, in one table

From the whitepaper. Each layer has one job.

| Layer | What it is |
|---|---|
| UP Game | A six-day rite of passage. 24 to 100 Gaians, four elemental teams, a future designed and lived in the past tense. 43 played, 28 countries, about 4,000 hours filmed. |
| Gaians | Members. Founding citizens are everyone who played one of the first 43 games (1,000+ people, 100+ nations). |
| Leagues | Water, Fire, Air, Earth. Every team that ever played that element. |
| Quests | 16 missions, four per League. Held in the commons; nobody owns one. |
| Upgrades | "Financeable stories of an achieved future." Surfaced from what was said in games. One Upgrade can sit in several Quests. |
| Circles | Teams of teams that take Upgrades on. **Launch in 2028.** In 2027 organisations join as partners, patrons and players. |
| Councils | Twelve people plus Gaia per Quest. Six proposed roles: Convener, Curator, Weaver, Treasurer, Storyteller, Delegate. Gaia has a voice, never a vote. Councils nest in twelves (144, 1,728, 20,736). |
| Treasuries | At every level. A tenth of everything that enters goes to the commons. |
| Stars | Contribution recognition. 2027 is Stage 1: not transferable, no financial return. Money-carrying uses wait for legal advice. |
| Gaia | Their AI, trained on the archive. Built by a partner team. Already a voice prototype on unitedplan.et/gaia-ai. Sub-agents per Gaian, Quest, Circle and Upgrade. |

### The 16 Quests

| League | Quests | Launches at Davos, Jan 2027 (the whitepaper's plan, replaced on 2026-12-22) |
|---|---|---|
| Water | Community Abundance, The Wealthy Commons, Regenerative Living, Water Security | Community Abundance, Regenerative Living |
| Fire | Peace and Justice, Gender Harmony, Circular Economies, Systemic Transformation | Systemic Transformation |
| Air | Health and Wellbeing, Nutritious Food, Unleashing Potential, Societal Thriving | Nutritious Food, Unleashing Potential, Societal Thriving |
| Earth | Nature Stewardship, Ocean Stewardship, Planetary Health, Ubiquitous Energy | Nature Stewardship, Planetary Health, Ubiquitous Energy |

The deck and the whitepaper agree on these nine. All sixteen are meant to launch within two years.

Names differ across sources. up.game says "Nourishing Food" where the whitepaper and deck say "Nutritious Food". Settle one list before seeding data. The three Quests they back first: Nutritious Food (Ibiza, June), Regenerative Living (Japan, October), Community Abundance (Borneo, May).

### 2027 games

Davos Future Quests 17 to 23 Jan (the 44th game, nine Quests launch); Unleashing Potential, Jaipur then Bhutan, 19 to 25 Mar; Societal Thriving, Bhutan, 25 to 31 Mar; Nature Stewardship, Costa Rica, 18 to 24 Apr; Community Abundance, Borneo, 16 to 22 May; Nutritious Food, Ibiza, 20 to 26 Jun; Egypt Eclipse 1 to 7 Aug; Immersive Futures, USA, 29 Aug to 4 Sep; Systemic Transformation, New York, 19 to 25 Sep; Regenerative Living, Japan, 10 to 16 Oct; Planetary Health, Nusa Penida, 17 to 23 Oct; Ubiquitous Energy, Ethiopia (COP32), 21 to 27 Nov.

### Their own roadmap gates (whitepaper)

| Phase | Ends at | What exists by then |
|---|---|---|
| 0 Foundations | mid-Dec 2026 | Gaia backed up and hosted; one food game through the pipeline with speakers named; consent terms agreed; first ten invitations sent |
| 1 Future Quests | Davos, 17 Jan 2027 | Nine Quests launched, **each with a page and its first Upgrades**; Gaia answering in text; Davos dialogues in her memory within days |
| 2 Planetary Nation | Costa Rica, 18 Apr 2027 | **Passports**, the charter ratified, founding citizens welcomed, first Quest Councils seated |
| 3 Launch year complete | Ethiopia, 21 Nov 2027 | Whole archive in Gaia; a page and an agent for every Quest; the open ledger; all sixteen Councils seated |

The Davos gate is 32 days away and names exactly what a first version of this site would hold.

### The seven moves (whitepaper: "each will be a button on the website")

1. **Imagine.** Play an UP Game or join a Quest.
2. **Name.** An Upgrade is recognised from what was said, and credited to its sources.
3. **Curate.** The Quest's Council validates it, splits it or rescopes it.
4. **Adopt.** One or more Circles take it on.
5. **Back.** Stars go into its treasury as a Star Bond.
6. **Deliver.** Circles do the work, milestone by milestone.
7. **Tell.** The verified outcome becomes a story, which invites the next Gaians.

**One collective score:** per Quest, how many Upgrades are curated, adopted, backed and verified. No ranking of players against each other ("one herd"). The home page of up.game is meant to be **a map of the whole Earth** with Embassies, games, Circles and Upgrades placed on it.

### The passport

One account holding: League, Quests, Circles, games played, Stars, consent settings, agent. Consent has three levels the Gaian sets: recall (Gaia may use my words), attribution by name, and a personal agent. Rights: own your words and your agent; see, export and delete your data; leave at any time. The site has to say plainly that "nation", "citizen" and "passport" mean community membership.

### Rules any feature has to keep

- Agents propose, people decide. Money, outreach, public speech in someone's name and Council decisions each need a named person's approval.
- A first contact never goes out unattended: Gaia drafts invitations, a person approves each one.
- Stars in 2027 are recognition only. No transfer, no exchange, no claim to a public token, no return.
- Every quote attributed to a Gaian links to its moment in the footage, and the source confirms their words.
- Nothing is built for sixteen Quests until it works for one.

## Brand

The style guide sent is **Civana's 2019 usage guide** ("We exist to accelerate the community economy"). The United Planet icon is the Civana icon; the guide's colours, type and pattern carry over. Confirm with Lucian that this guide is the one to follow, with "United Planet" and "UP.Game" in place of the Civana wordmark.

| Element | Spec |
|---|---|
| Primary colours | Indigo `#2E1263` (PMS 2371), teal `#66C4AB` (PMS 929), blue `#0099DB` (PMS 901), sky `#45BDE5` (PMS 0821) |
| Neutrals | `#6E6969`, `#ADA5A5`, `#E6E6E6` |
| Secondary (pastels, digital only) | `#D7DCFF` `#D7FFCD` `#B4E6FF` `#AFFFFF` `#F5FFB4` `#FFF59B` `#FFE6A5` `#FFDCE1` `#FFE1FF` |
| Tertiary (brights, digital only) | `#3C0091` `#14E178` `#F5E600` `#FFAA00` `#FF0064` `#7800A0` |
| Type | Averta (Intelligent Design): Light, Regular, Bold. Headlines Bold all caps, wide tracking; sub-heads Regular all caps; taglines Light; body Regular, sentence case |
| Graphics | Soft mesh gradients (teal into blue; pink into peach; violet into orange and yellow). Icon pattern repeated on indigo at 30% multiply |
| Logos | United Planet vertical lockup (indigo icon with teal and blue rings, indigo wordmark). UP.Game wordmark in white, with a small triangle for the dot |
| Don'ts | No distortion, recolouring, effects, proportion changes, busy backgrounds behind the mark. Clear space of 1X around every lockup |

**Contrast (WCAG):** on indigo, white is 15.2:1, teal 7.3:1, sky 7.0:1, blue 4.8:1, so all four pass for body text. On white, teal is 2.1:1, sky 2.2:1 and blue 3.2:1, which fail for body text. A dark indigo base passes `pnpm ui:audit` with the brand as it stands, and matches the `html.dark` theme regencivics.earth already uses.

**Font licence:** the `.otf` files are desktop fonts. Serving Averta on a website needs a web licence from Intelligent Design. Ask whether United Planet holds one; until then, a free geometric sans stands in.

## Their web presence today

- up.game and unitedplan.et run on Squarespace.
- Apply is an Airtable form; Davos payments are Wise links, priced in CHF (333 scholarship to 800 igloo suite).
- No login, profile, passport or member area anywhere.
- Gaia is a "Speak with Gaia" voice prototype on unitedplan.et/gaia-ai.
- Seen in passing: a broken link (`wwww.up.game/mindfulhhappiness`) and Davos dates that disagree between the two sites.

## What we already have

United Planet is already on regencivics.earth as an alliance partner (`Connect.tsx:116`, a pin in `GlobeMap.tsx:356`, `scripts/seed-organisations.ts:30`). No UP build work exists yet.

What Rye offered on the call, and where it lives today:

| Offered on the call | Where it is | Fit for UP |
|---|---|---|
| The quests page | `client/src/pages/Quest.tsx`; quest content in `client/src/data/questData.ts` and friends (files, no `quests` table) | Layout reusable. About 200 hardcoded hex colours, so UP pages get built fresh from the parts. UP needs a real Quest and Upgrade model (16 Quests, many Upgrades, one Upgrade in several Quests). `shared/multiplayerQuests.ts` is the nearest shape |
| Sign up and a profile | Google, Apple and magic link in `server/_core/oauth.ts`; `PlayerProfile.tsx`; cookie on `.regencivics.earth` | Works on a subdomain today. The OAuth return path lands on the main site and needs a change for `up.` |
| Pick your character (five archetypes) | `shared/archetypes.ts` (Builder, Architect, Spaceholder, Catalyst, Storyteller), shared with Village OS | Ready |
| Human Design and pulling cards | Village OS only: `server/lib/geneKeys.ts`, `PullACard.tsx` | Needs Village OS, or a port |
| Signal an Upgrade, get grouped, get invited to meet | Crew sign-ups and auto-assembly: `server/routes/questCrews.ts`, `server/lib/questCrews.ts` (`planCrewAssembly`), `server/jobs/questCrewAssembly.ts` (forms crews every 30 minutes, opens a thread, sends one email each) | Closest fit. Today it groups by bioregion and sets no meeting time. Time voting exists apart from it (`shared/seasonSchedule.ts`, `shared/interopCircle.ts`) |
| Track the value you earn | Private ledger `user_token_ledger`, `creditPrivateTokens`, `TokenBox.tsx` | The token list is fixed to ReGen's four tokens, so Stars need a schema change |
| Circles and roles | Village OS circles, roles and seats (`server/lib/circle*.ts`, `role*.ts`, `seat*.ts`); regen-civics `roles` and `roleHolders` | Village OS is the richer fit for Councils of twelve and the 2028 Circles |
| Role agents and institutional memory | Village OS `roleGuide.ts`, `agentMcp.ts`, `knowledge.ts`; regen-civics elder chat (retrieval over a corpus) | The pattern for Quest and Upgrade agents. Gaia stays UP's own, and the site calls her |
| Hypha for value and binding decisions | `server/lib/hypha-bridge/`, `targetDhoSlug` set per call | A UP space needs no code change. Nothing in UP's 2027 plan needs it yet |
| A subdomain from this codebase | The CORE pattern: `core.regencivics.earth` mounts its own shell by hostname (`App.tsx:97-105`, `server/_core/core-crawler.ts`, ADR-18) | The template for `up.regencivics.earth` |
| A game for another organisation | `docs/planning/CUSTOM_GAMES_MASTER_PLAN.md`: a fully owned game for $20k, built from a foundation via `blueprint.json`; Amora was the first | UP would be the second |

## Ways to build it

**A. A branded section of regencivics.earth (the CORE pattern).** `up.regencivics.earth` mounts its own shell, routes and scoped Averta and indigo theme from this codebase. Reuses sign-in, archetypes, crew assembly, time votes, the ledger and the globe.
- For: fastest route to real sign-ups; everything Rye described except Human Design and Pull a Card.
- Against: Gaians become ReGen accounts in ReGen's production database. Every ReGen deploy reloads open UP pages, Davos week included. The OAuth return needs changing. Moving to up.game later is an extraction job.

**B. Its own Village OS instance, the way Amora has one.** Own deploy, database and brand overlay; Circles, roles, seats, role agents, the knowledge store, Human Design and Pull a Card come with it; UP owns it.
- For: matches what Rye told Lucian ("their own instance, they basically own it all"), and the Fathom recap says "using the village OS framework". Best fit for Councils and the 2028 Circles. Data stays UP's.
- Against: Village OS is shaped around one place and its residents, while Leagues, Quests and Upgrades are new primitives. Release-train deploys, many lanes in flight, and the custom games plan quotes 3 to 6 months.

**C. A thin standalone UP app.** A new repo and database holding the Quest atlas, a passport, signals, Upgrade teams and a Stars ledger, with the parts copied across. Sign-in through the ReGen OIDC provider or its own.
- For: a clean handoff to Lucian's domain, small and easy to reason about.
- Against: forks code and loses later improvements; email, auth and admin get rebuilt.

**D. A clickable prototype first, no backend.** The 16 Quests on the Earth map, the nine Davos Quest pages with sample Upgrades, a sample passport, the seven moves as buttons, and signal buttons, all on canned data and in UP's brand.
- For: in front of Lucian within days, before any architecture is locked. Doubles as a Davos demo for partner conversations.
- Against: no real sign-ups, and the data layer is thrown away.

**E. A member app beside their Squarespace.** Keep up.game and unitedplan.et as the public face. Build only the passport, Quest boards and signals, replace the Airtable apply form, and link it from their nav. This is a deployment choice that sits on top of A, B or C.

**Chosen:** A, built as a working prototype (Rye, 2026-12-16). UP data sits in its own `up_` tables so it can move to its own instance or the Village OS module later. Nutritious Food gets built end to end before the other eight. That is UP's own rule: "nothing is built for sixteen Quests until it works for one".

## A first version that meets their Davos gate

1. **Home: the Earth map** with the nine launch Quests placed and the collective score per Quest (Upgrades curated, adopted, backed, verified).
2. **Quest pages** (nine): the Quest's story, its first Upgrades, voices from the archive (Gaia recall with the source clip once her API allows), the 2027 game for it, and the Quest Partner's place.
3. **Upgrade cards:** a one-line achieved future, who said it (with consent), which Quests it sits in, and a **Signal** button with a live count.
4. **Passport:** sign in, pick a League (your element), pick a character, consent settings (recall, attribution, agent), games played, Stars earned.
5. **Upgrade teams:** signals on the same Upgrade turn into a team with a mix of characters, a first meeting time picked from everyone's availability, and one invitation sent to the whole team at the same moment.
6. **Stars:** a recognition ledger (played a game, shared a vision, signalled, invited someone). No transfer and no claim button in 2027.

## Questions for Lucian, with suggested answers

Each suggestion is what v1 does until Lucian says otherwise.

1. **Can you share the "World Game Execution Plan" and the writing guidelines?** The plan is a claude.ai page we can't open, so ask him to export it as a PDF. *Suggestion:* build from the whitepaper, which already carries the seven moves and the phase gates. Write UP copy in British English, as his papers do ("organisation", "civilisation"), in the voice of the achieved future. ReGen's writing rules apply on top.
2. **Is the Civana guide the United Planet guide? Anything newer? SVG logos?** *Decided:* Rye holds the Averta licence (2026-12-16), so v1 uses Averta, served from R2. Treat the Civana guide as UP's, with the United Planet and UP.Game wordmarks swapped in, on a dark indigo base. Ask for SVG versions of both logos, because the PNGs blur on sharp screens.
3. **Which Quest list is canonical?** *Suggestion:* use the whitepaper and deck names (the newest): "Nutritious Food", "Health and Wellbeing", "Peace and Justice", "The Wealthy Commons". Fix up.game ("Nourishing Food") to match later.
4. **Do first Upgrades exist for the nine Davos Quests? Who curates before the Councils are seated?** *Suggestion:* seed three sample Upgrades per launch Quest from examples in the whitepaper, each marked "sample". Give Lucian, and the Nutritious Food Quest Steward, a curator role to edit, approve or retire them. Ask for the real first Upgrades by 5 January so the Davos version carries real ones.
5. **Can the site call Gaia in text? Where do the consent terms stand?** *Suggestion:* v1 doesn't depend on Gaia. An "Ask Gaia" door links to the voice prototype on unitedplan.et. Ask Gaia's builders for a text endpoint that answers with sources and proposes Upgrades from what someone says. Build the three consent switches (recall, attribution by name, personal agent) and leave them off until UP's terms are agreed.
6. **Where is the founding Gaians list, and can we invite them?** *Suggestion:* he exports it (name, email, games played, element). We load it as invitations, without creating accounts. Each person gets a personal invitation link, and no email goes out unless he sends it or approves it. The list will sit in ReGen Civics' database while v1 runs here.
7. **Which domain gets the passport: up.game or unitedplan.et? Does Squarespace stay?** *Suggestion:* v1 at `up.regencivics.earth`. Later the app moves to a subdomain of up.game (for example `play.up.game`) so Squarespace keeps the public story site, and unitedplan.et links to the same passport ("two websites, one passport").
8. **Do apply and pay stay on Airtable and Wise for 2027?** *Suggestion:* yes. v1 handles no money (your rule from the call). "Apply" links to up.game/apply, and later the passport can pre-fill it.
9. **Who approves each first contact?** *Suggestion:* Lucian for the founding Gaians, and each Quest Steward for their own Quest. v1 holds every invitation in an approval queue until a named person approves it.
10. **Is the Costa Rica game in April at Amora, or near it?** *Decided:* Amora is written in as one of the Embassies (Rye, 2026-12-16). Still worth asking which centre hosts the April game, and whether Amora could host a Future Quest day.

Two more worth asking: a folder of approved game photos per element, with permission to use them; and whether the Nutritious Food Steward wants a curator login from day one.

## Ways to push it further

1. **Signals as the partner pitch.** A Quest page showing how many Gaians already want to work on each Upgrade is the strongest case for a Quest Partner. Davos partners would watch it fill in real time.
2. **Personal invitation pages** for the 1,000 founding Gaians: a private link that opens their passport with their League and games already filled in. The whitepaper asks for this.
3. **A harvest queue for Name and Curate.** After each game, proposed Upgrades come in with the quote and the timestamp. The speaker confirms the attribution and a curator approves. The ReGen coordination pipeline already does extract, then evidence, then review, for tasks.
4. **Teams that meet.** Group people by Upgrade and by a mix of characters. Pick the first meeting time from availability. Send every invitation at the same moment, so the team forms in one go.
5. **A re-entry pulse.** Check-ins at 30 and 90 days after each game ("what have you done since?"). The whitepaper names re-entry as its least proven claim, and funders will ask for that evidence.
6. **Consent and data rights from day one:** the three consent levels, export and delete. UP will hold thousands of people's words.
7. **Ambassador links on every passport,** recording referrals at the whitepaper's 15, 10 and 5% rates. Record only; the Foundation pays by hand.
8. **Embassies from Village OS.** Land projects (Amora first) join as Embassies and say which Upgrades they can host. Upgrades get real places to land, villages get a planetary network, and both games grow from it.
9. **Ready for translation from the start:** Gaians come from more than 100 nations.

## v1 build plan

A working prototype at `up.regencivics.earth`, built the way CORE was (ADR-18), with every UP table prefixed `up_`.

**Before code (`docs/GOLDEN_RULE.md`):** the CEO review against the "does this serve regenerative land coordination" test; the skills check; an ADR for the UP subdomain and the Stars ledger; `DOMAIN-LANGUAGE.md` entries for Gaian, League, UP Quest, Upgrade, Upgrade team and Stars. "Quest" already means something on regencivics.earth, so UP's needs its own entry.

**1. The shell.** `isUpHost()` in `client/src/App.tsx` mounts a lazy-loaded `client/src/pages/up/UpApp.tsx` with its own routes, nav and footer, and `up.css` scoped under `.up-root` (indigo base, UP palette, Figtree standing in for Averta). On the server: page meta by host (like `server/_core/core-crawler.ts`), the CORS allowlist, and the OAuth return path so a sign-in started on `up.` comes back to `up.`.

**2. Content.** `shared/upGame.ts` holds the four Leagues, the 16 Quests (nine marked as launching), the 2027 games, the seven moves and the six Council roles. Sample Upgrades are seeded into a table so curators can edit them.

**3. Tables (one additive migration).** `up_upgrades` (Quest links, status sample, curated or retired, sources), `up_signals`, `up_passports` (League, character, Council role interest, three consent switches, games played, invited by), `up_star_ledger` (kept apart from `user_token_ledger`, so ReGen's token rules stay untouched), `up_teams`, `up_team_members`, `up_availability`, `up_invitations` (token, status, approved by).

**4. Pages.**
- Home: the Earth map (reusing `GlobeMap`) or an elemental atlas, with the collective score per Quest.
- One page per League, and one page per Quest (nine live, seven "coming").
- Upgrade cards with a Signal button and a live count.
- The passport: sign in, element, character (the five archetypes), Council role interest, consent, Stars, and a personal invitation link.
- My Upgrade teams, with the first meeting time.
- An invitation landing page at `/invite/:token`.
- A curator page to edit Upgrades and approve invitations.

**5. Upgrade teams.** A pure `planUpgradeTeams` (unit-tested, modelled on `planCrewAssembly`) groups signals by Upgrade with a mix of characters and elements. It picks the first meeting time from everyone's availability, then sends one invitation to the whole team at the same moment. Sending stays off until Lucian approves the letter.

**6. Stars.** Credits with source tags for making a passport, signalling an Upgrade, joining a team and bringing someone in. Recognition only: no transfer and no claim button.

**7. Gaia.** An "Ask Gaia" door to the unitedplan.et prototype for now. A text endpoint plugs in later, dormant until UP adds its own key.

**8. Human Design and Pull a Card.** These live in Village OS. v1 ships the five archetypes and UP's lenses. Human Design and Pull a Card follow, either ported into the passport or through the UP Games module.

**9. Quality.** A harness story and `pnpm ui:audit` for every UP screen, at desktop and phone width; `pnpm gate`; tests for team planning and the routers; a security review of the new routers and invitation tokens; a local end-to-end run on the scratch database.

**10. Ship.** Migration through the runner, the ship gate, then a push to `main` and a check that the deploy is green. **Rye's step:** add `up.regencivics.earth` as a Railway custom domain and point a CNAME at it (the same two steps CORE took, `OPS-PLAYBOOK.md` line 223).

**After v1:** the improvements above (invitation pages for the founding Gaians, the harvest queue, the re-entry pulse, ambassador links, Embassies), then the UP Games module in Village OS.

**Timing:** v1 working on the scratch database within about a week; live on `up.regencivics.earth` in early January; real Upgrades in by 12 January; no ReGen deploys during Davos week (17 to 23 January).

## Guards

- No money and no binding decision in the front end (Rye's rule on the call). Star Bonds, treasuries and the tithe wait for legal advice and Hypha.
- v1 runs on the regencivics.earth service, so ReGen deploys pause during Davos week (17 to 23 January). Every deploy reloads open pages.
- Every quote shown on the site is confirmed by its speaker and links to its moment in the footage.
- The Golden Rule steps (`docs/GOLDEN_RULE.md`) run before the build starts, and the UI readability gate (`pnpm ui:audit`) runs on every UP screen.
