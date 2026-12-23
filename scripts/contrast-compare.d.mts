export type Report = { routes?: string[]; totalFailures?: number; findings: Record<string, unknown> };
export function measured(report: Report, route: string): number | null;
export function compareReports(
  pr: Report,
  main: Report,
): {
  delta: number;
  notMeasuredHere: string[];
  notMeasuredOnMain: string[];
  newRoutes: string[];
  shared: string[];
  problems: string[];
  body: string;
};
