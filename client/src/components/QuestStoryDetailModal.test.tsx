import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { QuestStoryDetailModal } from "./QuestStoryDetailModal";

type Story = NonNullable<Parameters<typeof QuestStoryDetailModal>[0]["story"]>;
const story = (change: Partial<Story>) =>
  ({ id: 1, displayName: "Francois", questTitle: "Quest 0: Fire", artifactType: "text", artifactText: null, caption: null, createdAt: "2026-05-01T10:00:00Z", ...change }) as Story;

it("quotes what somebody wrote", () => {
  render(<QuestStoryDetailModal story={story({ artifactText: "I lit the fire." })} onClose={() => {}} />);
  expect(screen.getByText('"I lit the fire."')).toBeInTheDocument();
});

it("names the quest when they wrote nothing, with no empty quotation marks", () => {
  const { container } = render(<QuestStoryDetailModal story={story({ artifactText: " " })} onClose={() => {}} />);
  expect(container.textContent).not.toMatch(/"\s*"/);
  expect(screen.getByText("Quest story")).toBeInTheDocument();
  expect(screen.getAllByText(/Quest 0: Fire/).length).toBeGreaterThan(0);
});
