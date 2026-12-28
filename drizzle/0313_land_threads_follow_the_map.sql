-- Eight threads in the Land Projects forum say no more than the map says.
--
-- An approval wrote these threads on 2026-09-02, from a template that has since
-- changed (server/lib/approvalHandoff.ts, ADR-102). They still held three kinds
-- of lines that a new thread no longer gets:
--
--   1. where a project's money comes from. Nobody was told, when they applied,
--      that everybody would read it (FUNDING_SAID_PUBLIC_SINCE).
--   2. one answer the map holds back (OFFERS_OWNERSHIP in
--      server/lib/public-projects.ts).
--   3. the address of a file somebody sent with an application
--      (shared/ownAddress.ts).
--
-- Rye's yes: 2026-12-28.
--
-- DATA ONLY. Lines leave and nothing is added. What a project needs stays, and
-- so does every other line. Each statement finds its line by the label the
-- template wrote, in these eight threads and nowhere else, so running it a
-- second time changes nothing, and on a database without them it does nothing.

-- 1. From "Current funding" up to "Funding needs".
UPDATE `forumPosts` p
JOIN `forumCategories` c ON c.`id` = p.`categoryId` AND c.`slug` = 'land-projects'
SET p.`content` = CONCAT(
  SUBSTRING(p.`content`, 1, LOCATE('**Current funding:**', p.`content`) - 1),
  SUBSTRING(p.`content`, LOCATE('**Funding needs:**', p.`content`))
)
WHERE p.`id` BETWEEN 664 AND 671
  AND LOCATE('**Current funding:**', p.`content`) > 0
  AND LOCATE('**Funding needs:**', p.`content`) > LOCATE('**Current funding:**', p.`content`);

-- 2. From "Funding needs" up to "Time commitment", in the one thread whose
-- answer the map holds back.
UPDATE `forumPosts` p
JOIN `forumCategories` c ON c.`id` = p.`categoryId` AND c.`slug` = 'land-projects'
SET p.`content` = CONCAT(
  SUBSTRING(p.`content`, 1, LOCATE('**Funding needs:**', p.`content`) - 1),
  SUBSTRING(p.`content`, LOCATE('**Time commitment:**', p.`content`))
)
WHERE p.`id` = 664
  AND LOCATE('**Funding needs:**', p.`content`) > 0
  AND LOCATE('**Time commitment:**', p.`content`) > LOCATE('**Funding needs:**', p.`content`);

-- 3. The website line, where it leads to a shared file. It is the last line
-- before the rule that closes the thread.
UPDATE `forumPosts` p
JOIN `forumCategories` c ON c.`id` = p.`categoryId` AND c.`slug` = 'land-projects'
SET p.`content` = CONCAT(
  SUBSTRING(p.`content`, 1, LOCATE('**Website:**', p.`content`) - 1),
  SUBSTRING(p.`content`, LOCATE('\n---\n', p.`content`, LOCATE('**Website:**', p.`content`)))
)
WHERE p.`id` IN (664, 666)
  AND (LOCATE('**Website:** https://drive.google.com/', p.`content`) > 0
    OR LOCATE('**Website:** https://canva.link/', p.`content`) > 0)
  AND LOCATE('\n---\n', p.`content`, LOCATE('**Website:**', p.`content`)) > 0;
