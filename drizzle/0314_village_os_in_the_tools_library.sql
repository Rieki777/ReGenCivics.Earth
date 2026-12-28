-- Village OS in the tools library (/tools), beside the tools it works with.
--
-- Rye, 2026-12-28: the site says everywhere that Village OS is open for
-- villages to take and run on their own (ADR-103). The library listed fifteen
-- tools and not this one, so a land project could not say it uses it either.
--
-- DATA ONLY, one tool and its categories. Each statement does nothing when the
-- tool, or its place in a category, is there already.

INSERT INTO `regen_tools` (`name`, `slug`, `websiteUrl`, `shortSummary`, `longDescription`, `pricingModel`, `gettingStartedUrl`, `isOpenSource`, `isPhysical`, `toolKind`, `status`)
SELECT
  'Village OS',
  'village-os',
  'https://regencivics.earth/village-os',
  'Free and open source software for running a village: circles, roles, quests, gratitude and decisions.',
  'Village OS is the software Amora runs its village on. Members take on quests, thank each other, decide things together and can see who holds which power. A village runs it on its own server, chooses its settings and modules, and may change any part of the code. The code, a setup guide for your own AI assistant and a starter kit are free to take today, with no application and no help from us needed. Licence: AGPL-3.0.',
  'open_source',
  'https://github.com/ReGen-Civics/village-os',
  1, 0, 'software', 'approved'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `regen_tools` WHERE `slug` = 'village-os');

INSERT IGNORE INTO `regen_tool_category_map` (`toolId`, `categoryId`)
SELECT t.`id`, c.`id`
FROM `regen_tools` t
JOIN `regen_tool_categories` c ON c.`slug` IN ('governance', 'coordination', 'community')
WHERE t.`slug` = 'village-os';
