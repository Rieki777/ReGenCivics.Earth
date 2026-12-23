/**
 * A tab on a white sheet in the dark-themed app. The shared tab's dark:
 * colours (light grey words, a see-through chosen tab) beat plain ones there,
 * so the /calculator weights sheet's tabs read 1.35 to 2.46:1, and the
 * suggest-upgrades sheet's the same (UI audit, 2026-12-23). The dark:
 * variants say the same as the light ones.
 */
export const TAB_ON_WHITE =
  "text-xs text-[#2d5a3d] dark:text-[#2d5a3d] data-[state=active]:bg-[#7dd87d] dark:data-[state=active]:bg-[#7dd87d] data-[state=active]:text-[#1a472a] dark:data-[state=active]:text-[#1a472a]";
