export { indexFromSlug, songFromSlug } from "@shared/hymns"

export function toSlug(input: string): string {
  return input.toLowerCase().trim().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
}
