/**
 * A tab on a white sheet in the dark-themed app. The shared tab's dark:
 * colours (light grey words, a see-through chosen tab) beat plain ones there,
 * so the /calculator weights sheet's tabs read 1.35 to 2.46:1, and the
 * suggest-upgrades sheet's the same (UI audit, 2026-12-23). The dark:
 * variants say the same as the light ones.
 */
export const TAB_ON_WHITE =
  "text-xs text-[#2d5a3d] dark:text-[#2d5a3d] data-[state=active]:bg-[#7dd87d] dark:data-[state=active]:bg-[#7dd87d] data-[state=active]:text-[#1a472a] dark:data-[state=active]:text-[#1a472a] whitespace-normal leading-tight py-1.5";

/**
 * The list those tabs sit in: as tall as its tabs need. At 360 wide "Role
 * Suggestions" ran past its tab; it wraps now, and the list grows with it.
 */
export const TAB_LIST_ON_WHITE = "h-auto min-h-9 bg-[#f0f7f0]";
