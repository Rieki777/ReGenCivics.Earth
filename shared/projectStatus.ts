/**
 * Whether a land project's application has become a public project: accepted,
 * or running. One rule for the project's page, the map's detail view and the
 * public feed. Until then people have been told one thing, that their pin
 * appears on the map (Apply.tsx), and what they wrote is for the team that
 * reads it.
 */
export const isPublicProject = (status: string | null | undefined): boolean => status === "approved" || status === "active";
