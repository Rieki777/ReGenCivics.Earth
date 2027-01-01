/**
 * Proves the walk's own checks still bite: a few small pages, each with one
 * fault, and one with none. Every fault has to be found and named, and the
 * good page has to pass. A check that has never failed is unproven.
 *
 *   node scripts/member-walk/selftest.mjs
 */
import http from "node:http";
import { BASE, SLOW_MS, madeForWalks } from "./settings.mjs";
import { arrive, leave } from "./walker.mjs";

const page = (body) => `<!doctype html><meta name="viewport" content="width=device-width"><title>Self-test</title><body>${body}`;
const PAGES = {
  "/good": page(`<h1>Good</h1><button onclick="this.after('It answered')">Ask</button>`),
  "/throws": page(`<h1>Throws</h1><script>setTimeout(() => { throw new Error("on purpose"); }, 50)</script>`),
  "/broken": page(`<h1>Something went wrong</h1>`),
  "/asks": page(`<h1>Asks</h1><script>fetch("/api/trpc/seeds.count,seeds.mine")</script>`),
  "/dead": page(`<h1>Dead</h1><button>Ask</button>`),
  "/cut": page(`<h1>Cut</h1><div style="height:120px;overflow:hidden"><p style="height:200px">Words</p><button onclick="this.after('It answered')">Ask</button></div>`),
  "/away": page(`<h1>Away</h1><button onclick="document.getElementById('far').textContent = 'It answered'">Ask</button><p id="far" style="margin-top:2000px"></p>`),
  "/covered": page(`<h1>Covered</h1><button>Ask</button><div style="position:fixed;inset:0;background:#0003"></div>`),
  "/keys": page(`<h1>Keys</h1><button>First</button><nav style="position:fixed;bottom:0">Bar</nav><div style="position:fixed;top:100%"><button>Hidden</button></div>`),
  "/slit": page(`<h1 style="height:55vh;margin:0">Slit</h1><div id="words" style="height:15vh;overflow:auto"><p style="height:900px">Words</p></div><button style="height:28vh">Ask</button>`),
  "/attach": page(`<h1>Attach</h1><label>Plan <input type="file" onchange="document.body.append(this.files[0].name + ' ' + this.files[0].size)"></label>`),
  "/shut": page(`<h1>Shut</h1><label>Plan <input type="file" onclick="event.preventDefault()"></label>`),
  "/wide": page(`<style>html,body{overflow-x:clip}</style><h1>Wide</h1><div style="width:3000px">Too wide</div>`),
  "/slow": page(`<h1>Slow</h1><script>setTimeout(() => document.body.append("At last"), ${SLOW_MS + 600})</script>`),
};
// Long enough to read down, and one that opens at its top again as the site's own pages did.
const LONG = `<main><h1>Long</h1>${Array.from({ length: 60 }, (_, i) => `<p style="height:120px;margin:0">Passage number ${i} of a long page to read</p>`).join("")}</main>`;
PAGES["/long"] = page(LONG);
PAGES["/forgets"] = page(`<script>history.scrollRestoration = "manual"</script>${LONG}`);
PAGES["/slides"] = page(`${LONG}<script>if (performance.getEntriesByType("navigation")[0].type === "reload") setTimeout(() => scrollBy({ top: 300, behavior: "instant" }), 700)</script>`);
const server = http.createServer((req, res) => {
  if (req.url?.startsWith("/api/trpc/")) {
    res.writeHead(207, { "Content-Type": "application/json" });
    return res.end(JSON.stringify([
      { error: { json: { message: "It failed", data: { httpStatus: 500 } } } },
      { error: { json: { message: "Not yours", data: { httpStatus: 403 } } } },
    ]));
  }
  res.writeHead(PAGES[req.url] ? 200 : 404, { "Content-Type": "text/html; charset=utf-8" });
  res.end(PAGES[req.url] ?? "");
});
await new Promise((r) => server.listen(Number(new URL(BASE).port), r));

const wrong = [];
// What the reset may empty. A tunnel to the live database answers on this machine too.
for (const [address, may] of [
  ["mysql://root:ci@127.0.0.1:3306/regen_ci", true],
  ["mysql://root@localhost:3307/my_walk_2", true],
  ["mysql://root@127.0.0.1:3307/railway", false],
  ["mysql://root@127.0.0.1:3307/regen_ci_copy", false],
  ["mysql://root@db.example:3306/regen_ci", false],
  ["mysql://root@127.0.0.1:3306/", false],
  ["", false],
]) if (madeForWalks(address) !== may) wrong.push(`the reset ${may ? "refuses" : "would empty"} ${address || "an address left out"}`);
for (const screen of ["phone", "computer"]) {
  const me = await arrive({ walk: "selftest", screen });
  const expect = async (address, kinds, act = async () => {}, options) => {
    await me.step(`Opens ${address}`, kinds.length ? kinds.join(" and ") : "nothing wrong", async () => {
      await me.open(address);
      await me.sees(me.page.locator("h1"), "the title");
      await act();
    }, options);
    const found = me.results.at(-1).problems.map((p) => p.kind).sort();
    if (found.join() !== [...kinds].sort().join()) wrong.push(`${screen} ${address}: expected [${kinds}], found [${found}]`);
  };
  const ask = () => me.press(me.button("Ask"), "Ask");
  await expect("/good", [], async () => { await ask(); await me.seesAtOnce("It answered"); });
  await expect("/good", ["not seen"], () => me.sees(me.page.locator("h1", { hasText: "Never there" }), "something absent"));
  await expect("/throws", ["page error"]);
  await expect("/broken", ["error screen"]);
  await expect("/asks", ["server error", "refused"]);
  await expect("/asks", ["server error"], undefined, { refuses: ["seeds.mine"] });
  await expect("/dead", ["dead control"], ask);
  await expect("/cut", ["out of reach"], ask);
  await expect("/away", ["off screen"], async () => { await ask(); await me.seesAtOnce("It answered"); });
  await expect("/covered", ["covered"], () => me.inReach(me.button("Ask"), "Ask"));
  await expect("/good", [], () => me.tabsThrough(3, me.page.locator("h1")));
  await expect("/keys", ["keyboard"], () => me.tabsThrough(3, me.page.locator("nav")));
  await expect("/slit", ["little room"], () => me.hasRoom(me.page.locator("#words"), "the words"));
  const attach = () => me.attaches(me.field("Plan"), { name: "plan.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(3000) }, "the plan");
  await expect("/attach", [], async () => { await attach(); await me.sees("plan.pdf 3000"); });
  await expect("/shut", ["not seen"], attach);
  await expect("/wide", ["sideways"]);
  await expect("/slow", ["slow"], () => me.sees("At last"));
  const readsAndLoadsAgain = async () => {
    const words = await me.readsTo(0.5);
    await me.loadsAgain();
    await me.atTheSameWords(words);
  };
  await expect("/long", [], readsAndLoadsAgain);
  await expect("/forgets", ["lost place"], readsAndLoadsAgain);
  await expect("/slides", ["lost place"], readsAndLoadsAgain);
  await expect("/slow", [], () => me.onSlowLine(() => me.sees("At last")));
}
await leave();
server.close();
if (wrong.length) {
  console.error(`\n::error::${wrong.length} of the walk's checks no longer bite\n${wrong.join("\n")}`);
  process.exit(1);
}
console.log("\nEvery check found its fault, and the good page passed.");
process.exit(0);
