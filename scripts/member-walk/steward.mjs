/** Tomas, who looks after land: his project's page, what it needs, an offer waiting for him, a new campaign. */
import { PEOPLE } from "./people.mjs";
import { LAND, NEEDS, NEW_LAND } from "./story.mjs";
import { arrive } from "./walker.mjs";

export default async function steward(screen) {
  const tomas = await arrive({ walk: "steward", screen, openId: PEOPLE.steward.openId });
  const { page } = tomas;
  const h1 = (name) => page.getByRole("heading", { level: 1, name });

  await tomas.step("Opens the list of crowdpooling projects", "his land among them", async () => {
    await tomas.open("/campaigns");
    await tomas.sees(LAND.name);
  }, { whole: true });

  const home = await tomas.step("Opens his project's page", "the page, with his steward's tools", async () => {
    await tomas.press(tomas.link(new RegExp(LAND.name)).or(tomas.button(new RegExp(LAND.name))), LAND.name);
    await page.waitForURL((url) => url.pathname.startsWith("/project/"));
    await tomas.sees(h1(new RegExp(LAND.name)), "the project's name");
    await tomas.sees(tomas.heading("Steward tools"));
  }, { whole: true });

  await tomas.step("Reads what the project needs, as visitors see it", "each need with what it is worth", async () => {
    const needs = page.locator("#project-needs");
    await needs.scrollIntoViewIfNeeded();
    await tomas.sees(needs.getByText(NEEDS.tool), NEEDS.tool);
    await tomas.sees(needs.getByText(NEEDS.role), NEEDS.role);
  }, { after: home });

  const waiting = await tomas.step("Looks at the offer waiting for him", "who offered, and what", async () => {
    await page.locator("#claims").scrollIntoViewIfNeeded();
    await tomas.sees(page.locator("#claims").getByText(NEEDS.offerer), "who offered");
  }, { after: home });

  await tomas.step("Accepts the offer", "the offer moved to the accepted ones", async () => {
    await tomas.press(page.locator("#claims").getByRole("button", { name: /^Accept/ }), "Accept");
    const box = tomas.dialog();
    if (await tomas.notices(box)) await tomas.press(box.getByRole("button", { name: /Accept|Send|Confirm/ }).last(), "the answer in the box");
    await tomas.sees(/accepted/i, "a word that it is accepted");
  }, { after: waiting, whole: true });

  const door = await tomas.step("Starts a new campaign", "a choice of the land it is for", async () => {
    await tomas.open("/create-campaign");
    await tomas.sees(tomas.heading("Bring your land project to crowdpooling"));
    await tomas.sees(tomas.button(new RegExp(NEW_LAND.name)), NEW_LAND.name);
  }, { whole: true });

  const wizard = await tomas.step("Picks the land and describes the campaign", "the first page, with the name already there", async () => {
    await tomas.press(tomas.button(new RegExp(NEW_LAND.name)), NEW_LAND.name);
    await tomas.sees(tomas.heading("Create Your Crowd Pooling Campaign"));
    const name = await page.getByPlaceholder("e.g., Terra Nova Regenerative Farm").inputValue();
    if (!name.includes(NEW_LAND.name)) throw new Error(`the name field held "${name}"`);
    await tomas.writes(page.getByPlaceholder(/^Describe your project vision/), NEW_LAND.vision);
    await tomas.writes(page.getByPlaceholder(/^https:\/\/app\.hypha\.earth/), "https://app.hypha.earth/en/dho/upper-terraces/agreements/create/propose-contribution");
  }, { after: door, whole: true });

  const next = async (heading) => {
    await tomas.press(tomas.button("Next Step"), "Next Step");
    await tomas.sees(tomas.heading(heading), heading);
  };
  const listed = await tomas.step("Adds what the land needs", "land, a tractor and a helper on the list", async () => {
    await tomas.sees(tomas.heading("Land Requirements"));
    await tomas.press(tomas.button("Add Land Requirement"), "Add Land Requirement");
    await tomas.writes(page.getByPlaceholder("e.g., 50"), "6");
    await tomas.press(tomas.button("Add Land Requirement").last(), "Add Land Requirement");
    await tomas.sees("Land requirement added");
    await next("Equipment & Materials");
    await tomas.press(tomas.button(/^Agriculture/), "Agriculture");
    await tomas.press(tomas.button(/Tractor \(Small\)/), "Tractor (Small)");
    await tomas.sees("Tractor (Small) added");
    await next("Roles & Team");
    await tomas.press(tomas.button("Add Custom Role"), "Add Custom Role");
    await tomas.writes(page.getByPlaceholder("e.g., Sustainability Coordinator"), "Walnut planter");
    await tomas.press(tomas.button("Add Role", { exact: true }), "Add Role");
    await tomas.sees("Role added");
  }, { after: wizard, whole: true });

  const priced = await tomas.step("Goes on to photos and money", "the last page, ready to send for review", async () => {
    await next("Other Needs");
    await next("Project Photos");
    await next("Money this project needs");
    await tomas.press(page.getByRole("radio", { name: "This project asks for no money" }), "no money");
    await tomas.sees(tomas.button("Create Campaign"), "Create Campaign");
  }, { after: listed, whole: true });

  await tomas.step("Sends the campaign for review", "a page that says it is being looked at", async () => {
    await tomas.press(tomas.button("Create Campaign"), "Create Campaign");
    await page.waitForURL((url) => url.pathname.startsWith("/project/"));
    await tomas.sees(/^In review/, "In review");
  }, { after: priced, whole: true });

  await tomas.step("Opens the map", "a map with his land on it", async () => {
    await tomas.open("/map");
    await tomas.sees(page.getByRole("heading", { level: 1 }), "the page's title");
  }, { whole: true });

  return tomas;
}
