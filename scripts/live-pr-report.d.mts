export type Result = { route: string; viewport: string; failures: string[] };
export type Row = {
  route: string;
  measured: boolean;
  total: number;
  counts: Record<string, number | null>;
  findings: { viewport: string; text: string }[];
};
export type Judged = Row & { zero: boolean; status: "held" | "slipped" | "unmeasured" | "zero" | "findings" };
export const UNMEASURED: RegExp;
export function summarise(results: Result[], order?: string[]): Row[];
export function heldRoutes(json: unknown): string[];
export function judge(rows: Row[], held?: string[]): { rows: Judged[]; zero: string[]; slipped: Judged[]; newlyZero: string[] };
export function render(judged: ReturnType<typeof judge>, opts?: { heldCount?: number }): string;
