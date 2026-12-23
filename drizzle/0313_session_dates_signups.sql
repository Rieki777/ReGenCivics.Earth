-- Who asked, on the quiet /schedule page, to hear when the next session dates
-- are set (drizzle/schema.ts sessionDatesSignups).
--
-- Safe before or after the code that uses it: without this table a sign-up
-- still joins the newsletter, and the letter's preview counts nobody here. People
-- who asked before it exists are in the newsletter with the source "other", among
-- others: the letter's preview counts them as "may have asked", and an admin
-- decides (server/db/newsletter.ts datesSignupAudience). So nothing is copied here.

CREATE TABLE IF NOT EXISTS `session_dates_signups` (
  `email` VARCHAR(320) NOT NULL,
  `source` VARCHAR(32) NOT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
