/**
 * A village's own campaign page (HUB-3, share-contract section 9): no form
 * anywhere, the village's disclaimer verbatim near the top and again beside
 * the foot join button, the join button opening `joinUrl` in this tab, the
 * tallies shown apart and never added, only public tallies shown, and names
 * only after a tap. The documents are the ones Village OS's own code built
 * and signed for contract v1.2 (server/test-fixtures/village-share-v1.2*.json).
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { formatMinor, readShareDoc, type ShareDocShared } from "@shared/villageShare";
import { holdsFirstScreen } from "@/lib/firstScreen";
import { VillageCampaignBody, type VillageCampaignViewData } from "./VillageCampaign";

const namesQuery = vi.fn();
vi.mock("@/lib/trpc", () => ({
  trpc: {
    villageCampaigns: {
      names: { useQuery: (input: unknown, opts: { enabled: boolean }) => namesQuery(input, opts) },
    },
  },
}));

const load = (f: string) => JSON.parse(readFileSync(`server/test-fixtures/${f}`, "utf8"));
const EXPECT = { origin: "https://village.example", instanceId: "inst-1", slug: "founding" };

function view(file: string, mutate?: (d: Record<string, any>) => void): VillageCampaignViewData {
  const { proof, ...raw } = structuredClone(load(file).signed);
  mutate?.(raw);
  const read = readShareDoc(raw, EXPECT);
  if (!read.ok || !read.doc.shared) throw new Error(`fixture refused: ${JSON.stringify(read)}`);
  const { cofounders, ...rest } = read.doc as ShareDocShared;
  return { id: 7, doc: { ...rest, cofounders: { confirmed: cofounders.confirmed, namedCount: cofounders.named.length } }, asOf: "2027-01-03T11:00:00.000Z", stale: false };
}
const NOW = new Date("2027-01-03T11:12:00.000Z");

describe("the village campaign page", () => {
  it("has no form and no field: the only action is the join link", () => {
    namesQuery.mockReturnValue({ data: undefined });
    const { container } = render(<VillageCampaignBody view={view("village-share-v1.2-all-public.json")} now={NOW} />);
    expect(container.querySelectorAll("form, input, textarea, select")).toHaveLength(0);
  });

  it("shows the village's disclaimer verbatim at the top and beside the foot join button, with its investor link", () => {
    namesQuery.mockReturnValue({ data: undefined });
    const v = view("village-share-v1.2-all-public.json");
    render(<VillageCampaignBody view={v} now={NOW} />);
    expect(screen.getByTestId("village-disclaimer-top").textContent).toBe(v.doc.disclaimer.text);
    expect(screen.getByTestId("village-disclaimer-foot").textContent).toBe(v.doc.disclaimer.text);
    const investor = screen.getAllByRole("link", { name: /For investors/ });
    expect(investor).toHaveLength(2);
    for (const a of investor) expect(a.getAttribute("href")).toBe("https://village.example/invest");
  });

  it("the join button opens the document's joinUrl, in this tab", () => {
    namesQuery.mockReturnValue({ data: undefined });
    const v = view("village-share-v1.2-all-public.json");
    render(<VillageCampaignBody view={v} now={NOW} />);
    for (const place of ["top", "foot"]) {
      const join = screen.getByTestId(`village-join-${place}`);
      expect(join.getAttribute("href")).toBe("https://village.example/crowdpool/founding?from=hub");
      expect(join.getAttribute("target")).toBeNull();
    }
  });

  it("shows each tally apart and never a sum of tallies, or of cash and value", () => {
    namesQuery.mockReturnValue({ data: undefined });
    // At or above the floor of 3, so every total shows.
    const v = view("village-share-v1.2-all-public.json", (d) => {
      // No two of these add up to a third, so any sum on the page is a real sum.
      d.tally.shortlisted = { offers: 5, places: 5, placesByCategory: {}, valueMinor: 310_000_000, cashMinor: 130_000_000 };
      d.tally.confirmed = { offers: 4, places: 4, placesByCategory: {}, valueMinor: 170_000_000, cashMinor: 50_000_000 };
      d.tally.delivered = { offers: 3, valueMinor: 70_000_000, cashMinor: 25_000_000 };
    });
    render(<VillageCampaignBody view={v} now={NOW} />);
    const box = screen.getByTestId("village-tallies");
    for (const shown of ["€3,100,000 in all", "€1,300,000 of it in cash", "€1,700,000 in all", "€500,000 of it in cash", "€700,000 in all", "€250,000 of it in cash"]) {
      expect(within(box).getByText(shown)).toBeTruthy();
    }
    const page = document.body.textContent ?? "";
    const amounts = [310_000_000, 130_000_000, 170_000_000, 50_000_000, 70_000_000, 25_000_000];
    // Figures the village publishes for their own sake (targets, minimums, cash shares) are not sums.
    const published = new Set(
      [v.doc.targets.valueMinor, v.doc.targets.cashMinor, ...v.doc.categories.map((c) => c.minimumMinor), ...v.doc.lots.flatMap((l) => [l.minimumMinor, l.cashShareMinor ?? -1])].map((m) => formatMinor(m, "EUR")),
    );
    let checked = 0;
    for (let i = 0; i < amounts.length; i++) {
      for (let j = i + 1; j < amounts.length; j++) {
        const sum = formatMinor(amounts[i] + amounts[j], "EUR");
        if (published.has(sum)) continue;
        checked++;
        expect(page, `${sum} would be a sum`).not.toMatch(new RegExp(`${sum.replace(/[$.]/g, "\\$&")}(?![0-9,])`));
      }
    }
    expect(checked).toBeGreaterThan(10);
    expect(page).not.toMatch(/total pledged/i);
  });

  it("below the floor shows the counts and places, never an amount or a zero", () => {
    namesQuery.mockReturnValue({ data: undefined });
    render(<VillageCampaignBody view={view("village-share-v1.2-all-public.json")} now={NOW} />);
    const box = screen.getByTestId("village-tallies");
    expect(within(box).getAllByText("1 offer").length).toBeGreaterThan(0);
    expect(within(box).queryByText(/€/)).toBeNull();
    expect(within(box).getAllByText("Amounts show from 3 offers up.").length).toBe(4);
  });

  it("shows only the tallies the village made public, and nothing for a null one (R29 item 7)", () => {
    namesQuery.mockReturnValue({ data: undefined });
    render(<VillageCampaignBody view={view("village-share-v1.2.json")} now={NOW} />);
    const box = screen.getByTestId("village-tallies");
    expect(within(box).getByText("Offered")).toBeTruthy();
    expect(within(box).getByText("Confirmed")).toBeTruthy();
    expect(within(box).queryByText("Shortlisted")).toBeNull();
    expect(within(box).queryByText("Delivered")).toBeNull();
    expect(document.body.textContent).not.toMatch(/shortlisted|delivered/i);
  });

  it("a campaign run by seats says a place in the village, as Village OS does", () => {
    namesQuery.mockReturnValue({ data: undefined });
    const v = view("village-share-v1.2-all-public.json", (d) => {
      d.campaign.mode = "seats";
      d.categories = [];
      d.lots = [];
      d.terms.valuePerSeatMinor = 20_000_000;
      // Worked from the cash target alone, as the village does below its floor.
      d.cashPerOpenPlace = { perSeatMinor: 4_000_000, openPlaces: 7, basis: null };
    });
    render(<VillageCampaignBody view={v} now={NOW} />);
    const page = document.body.textContent ?? "";
    expect(page).toContain("A place in the village");
    expect(page).toContain("One place in the village: €200,000");
    expect(page).toContain("€40,000 per open place, with 7 open");
    expect(page).not.toMatch(/\bseats?\b/i);
  });

  it("loads the named co-founders only after a tap", () => {
    namesQuery.mockImplementation((_input: unknown, opts: { enabled: boolean }) => ({ data: opts.enabled ? [{ displayName: "Ana", seatKind: "household" }] : undefined }));
    render(<VillageCampaignBody view={view("village-share-v1.2-all-public.json")} now={NOW} />);
    expect(document.body.textContent).not.toContain("Ana");
    expect(namesQuery).toHaveBeenLastCalledWith({ id: 7 }, expect.objectContaining({ enabled: false }));
    fireEvent.click(screen.getByRole("button", { name: /Show the 1 co-founder who chose to be named/ }));
    expect(screen.getByText("Ana")).toBeTruthy();
    expect(screen.getByText("(household)")).toBeTruthy();
  });

  it("says when the copy is stale, with its age", () => {
    namesQuery.mockReturnValue({ data: undefined });
    render(<VillageCampaignBody view={{ ...view("village-share-v1.2-all-public.json"), stale: true }} now={new Date("2027-01-03T14:00:00.000Z")} />);
    expect(screen.getByRole("status").textContent).toMatch(/last copy that checked out, from 3 hours ago/);
  });
});

describe("the first screen stays uncovered (HUB-4)", () => {
  it("holds the first screen on a village campaign page and nowhere else", () => {
    expect(holdsFirstScreen("/campaigns/village/7")).toBe(true);
    expect(holdsFirstScreen("/campaigns/village/7/")).toBe(true);
    expect(holdsFirstScreen("/campaigns")).toBe(false);
    expect(holdsFirstScreen("/campaigns/village")).toBe(false);
    expect(holdsFirstScreen("/project/x")).toBe(false);
  });

  it("App keeps the welcome closed there, and the cookie banner waits for a scroll", () => {
    const app = readFileSync("client/src/App.tsx", "utf8");
    expect(app).toMatch(/skipsIntroGate[\s\S]{0,400}holdsFirstScreen\(path\)/);
    const banner = readFileSync("client/src/components/CookieConsent.tsx", "utf8");
    expect(banner).toMatch(/holdsFirstScreen\(location\)[\s\S]{0,600}addEventListener\("scroll"/);
  });

  it("index.html never preloads the welcome's photo on a page that keeps its first screen", () => {
    // index.html carries its own copy of skipsIntroGate, run before the app loads. Run that line as written.
    const html = readFileSync("client/index.html", "utf8");
    const line = /var skips = ([^\n;]+);/.exec(html);
    expect(line, "client/index.html no longer has its `var skips = ...;` line").not.toBeNull();
    const skips = new Function("p", `return ${line![1]};`) as (p: string) => boolean;
    for (const p of ["/campaigns/village/7", "/campaigns/village/7/", "/campaigns", "/campaigns/village", "/project/x", "/offer", "/"]) {
      expect(skips(p) || p === "/offer", p).toBe(holdsFirstScreen(p) || p === "/offer");
    }
  });
});
