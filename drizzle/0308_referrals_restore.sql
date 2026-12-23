-- Invites need somewhere to be written down. 0095_referrals.sql is recorded as
-- applied, but its two tables are in no database (ADR-37), so every ?ref= visit,
-- every counted share and every invite sign-up failed, and the invite card on
-- the profile could only ever show zeros.
--
-- ADDITIVE ONLY and safe to run twice: two new tables, nothing existing is
-- touched. Columns match drizzle/schema.ts, which includes the two that
-- 0098_citizenship_tiers_and_game_expansion.sql meant to add (referralCode,
-- rewardsEarned), because a drizzle insert names every declared column.
-- MariaDB and MySQL 8+ compatible.
--
--   referrals     one row per visit through someone's invite link. referredUserId
--                 is filled in when that visitor opens an account. Its unique key
--                 means a person counts for one inviter, once.
--   share_events  one row each time a member copies or shares their link.
--
-- firstQuestAt, firstContributionAt, rewardsPaid and rewardsEarned are written by
-- nothing today. No code pays for invites.
--
-- The code runs quietly with or without these tables, so apply it any time:
--   npx tsx scripts/run-migration.ts drizzle/0308_referrals_restore.sql

CREATE TABLE IF NOT EXISTS `referrals` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `referrerUserId` INT NOT NULL,
  `referredUserId` INT NULL DEFAULT NULL,
  `referralCode` VARCHAR(100) NULL DEFAULT NULL,
  `source` VARCHAR(50) NULL DEFAULT NULL,
  `context` VARCHAR(100) NULL DEFAULT NULL,
  `landingUrl` VARCHAR(500) NULL DEFAULT NULL,
  `signedUpAt` TIMESTAMP NULL DEFAULT NULL,
  `firstQuestAt` TIMESTAMP NULL DEFAULT NULL,
  `firstContributionAt` TIMESTAMP NULL DEFAULT NULL,
  `rewardsPaid` INT NOT NULL DEFAULT 0,
  `rewardsEarned` DOUBLE NULL DEFAULT 0,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `referrals_referredUserId_idx` (`referredUserId`),
  KEY `referrals_referrer_created_idx` (`referrerUserId`, `createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `share_events` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NULL DEFAULT NULL,
  `contentType` VARCHAR(50) NOT NULL,
  `contentId` VARCHAR(100) NULL DEFAULT NULL,
  `platform` VARCHAR(50) NOT NULL,
  `sharedUrl` VARCHAR(500) NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `share_events_userId_idx` (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
