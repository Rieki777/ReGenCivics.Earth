/**
 * Where a project is, in one line. People write "Lugo, Spain" as the place, and
 * the map pin adds the country, which read "Lugo, Spain, Spain".
 */
export function placeLine(location: string | null | undefined, country: string | null | undefined): string {
  const place = location?.trim() ?? "";
  const land = country?.trim() ?? "";
  if (!place || !land) return place || land;
  const last = place.split(",").at(-1)!.trim().toLowerCase();
  return last === land.toLowerCase() ? place : `${place}, ${land}`;
}
