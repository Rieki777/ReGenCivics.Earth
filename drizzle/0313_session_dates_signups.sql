-- Who asked, on the quiet /schedule page, to hear when the next session dates
-- are set (drizzle/schema.ts sessionDatesSignups).
--
-- Safe before or after the code that uses it: without this table a sign-up
-- still joins the newsletter, and the letter's preview counts nobody here. Apply
-- it any time after the deploy: whoever signs up in between is caught below.

CREATE TABLE IF NOT EXISTS `session_dates_signups` (
  `email` VARCHAR(320) NOT NULL,
  `source` VARCHAR(32) NOT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The page has asked since 2026-12-23 21:13 UTC and saved people as "other",
-- with no name. The one other form that saves "other" (/opportunity) mostly
-- comes with a name, so a few of these may have joined there: they confirmed
-- the same newsletter, and one letter about dates does them no harm.
INSERT IGNORE INTO `session_dates_signups` (`email`, `source`, `createdAt`)
SELECT LOWER(TRIM(`email`)), 'quiet_schedule', `createdAt`
FROM `newsletter_subscribers`
WHERE `source` = 'other' AND `name` IS NULL AND `createdAt` >= '2026-12-23 21:00:00';
