# The member walk

Invented people walk through ReGen Civics the way real ones do, in a real browser: on a phone, on the same phone with its browser's bars showing, and on a computer. The walk finds what only shows when somebody signs in and does things: a form that doesn't save, a page that errors for a new member, an admin screen that says "nothing here" when it was refused.

It runs on GitHub's machines, against the production build and a database made for the run. Nothing it does touches the real site, and no letter leaves the machine.

## Start it

- **One click:** GitHub, Actions, "Member walk", "Run workflow".
- **From a terminal:** `git push origin HEAD:walk/<name>`
- **By itself:** on every push to `main`. It is not a required check.

It takes about ten minutes. Read the table on the run's page. The pictures of every step are in the download at the foot of that page; open `index.html` in it.

"Run workflow" also has a tick box for the readability audit (`pnpm ui:audit:live`) of every page, signed in as a member and as an admin, in the same setup.

## Who walks

| Person | What they do | File |
|---|---|---|
| A new visitor | the welcome, the four paths, a blog post and the team's page and back to the same words, a thread, an account through an emailed link, a first quest | `visitor.mjs` |
| A member with some history | posts, replies, thanks, messages, a bounty, a vote, their profile, an application with a file of 3 MB, a letter of intent, a tool | `member.mjs` |
| A land steward | the project's page, its needs, an offer, a new campaign up to review | `steward.mjs` |
| An admin | every Admin tab and page, an approval and its letter, events, claims, offers | `admin.mjs` |

All of it lives in `scripts/member-walk/`. `people.mjs` and `story.mjs` say who the people are and what they have been up to, and `seed.mjs` puts that in the database.

## What makes a step fail

Each step says what the person did and what they should see. It fails when they don't see it, and also on:

- an error on the page, or the error screen
- an answer of 500 from the site's own API, or a refusal the step didn't expect
- a control that does nothing, or that no scrolling can bring into view
- an answer that lands above or below the screen (`seesAtOnce`)
- a wait longer than 5 seconds
- a control they need with something else lying over it (`inReach`)
- the Tab key going somewhere the screen doesn't show, or the page sliding away to follow it (`tabsThrough`)
- words they came to read with less than 200 pixels of the screen's height (`hasRoom`)
- a page wider than the screen
- a page that isn't at the words they left, after it loaded again or after Back (`readsTo`, then `atTheSameWords`)

A step can also be done on a slow line, with nothing kept from an earlier page (`onSlowLine`). The 5 seconds don't count there.

`selftest.mjs` has a small bad page for each of these and runs before the visitor's walk: a new check gets a bad case there.

The walk goes on after a failure, so one run names everything. A step that needs an earlier one is marked "Not reached".

## Add a step

```js
await mara.step("Opens the bounty board", "work they could take on", async () => {
  await mara.open("/bounties");
  await mara.sees("Draw a planting map of the shared garden");
}, { whole: true });
```

Write the two sentences for somebody who doesn't build software: they are the report. `whole: true` takes a picture of the whole page as well. `after: earlier` names a step this one needs. `refuses: ["quests.complete"]` allows a refusal that belongs to the step.

When a fault reaches a person and the walk missed it, add the step that would have caught it.

## How it stays on the machine

- **Letters** go to a small mailbox in `serve.mjs`. The mail library takes its address from `RESEND_BASE_URL`, so the site sends as it always does.
- **Files people upload** go to a small storage in `storage.mjs`, in memory, gone when the run ends. `serve.mjs` points the site's storage settings at it, so the site stores files as it always does and the real storage is never reached.
- **Everything else** is refused by `stay-home.mjs`, loaded before the server: it can open no connection to another computer.
- **Pictures** are the one exception. They live in the real storage, which the walk has no key to, so the browser reads them from the live site, as any visitor's does.
- **The database** has to be on the same machine and be called `regen_ci`, or have "walk" in its name. The address alone is not enough: a tunnel to the live database answers on your machine too. `fresh.mjs`, `seed.mjs` and `serve.mjs` each refuse any other.
