-- United Planet: founding Quest Councils, people standing for a Council, Quest
-- Partner letters, bioregions and past UP Games (Lucian Tarnowski's answers of
-- 2026-12-22; ADR in .ai/docs/DECISIONS.md).
--
-- ADDITIVE ONLY: seven new tables and three nullable-or-defaulted columns on
-- up_passports. Nothing existing is changed or removed. Safe to apply BEFORE
-- the deploy: the running code names no column that this file adds.
-- MariaDB and MySQL 8+ compatible.
--
--   npx tsx scripts/run-migration.ts drizzle/0309_up_councils.sql

ALTER TABLE `up_passports`
  ADD COLUMN `bioregionId` INT NULL DEFAULT NULL,
  ADD COLUMN `pastGameIds` JSON NULL,
  ADD COLUMN `playedEveryGame` TINYINT(1) NOT NULL DEFAULT 0;

-- One Council for a whole Quest (scopeKey = the Quest's slug), and one per
-- bioregion once a curator opens it (scopeKey = "slug:bioregionId").
CREATE TABLE IF NOT EXISTS `up_councils` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `scopeKey` VARCHAR(140) NOT NULL,
  `questSlug` VARCHAR(80) NOT NULL,
  `bioregionId` INT NULL DEFAULT NULL,
  `openedBy` INT NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_councils_scopeKey_idx` (`scopeKey`),
  KEY `up_councils_questSlug_idx` (`questSlug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Council Members and the invitations that make them. A name is public only
-- while status is 'accepted'. tokenHash is a SHA-256; the link itself is shown
-- once and never stored.
CREATE TABLE IF NOT EXISTS `up_council_members` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `councilId` INT NOT NULL,
  `userId` INT NULL DEFAULT NULL,
  `name` VARCHAR(200) NOT NULL,
  `kind` ENUM('member','steward','partner') NOT NULL DEFAULT 'member',
  `councilRole` VARCHAR(40) NULL DEFAULT NULL,
  `line` VARCHAR(240) NULL DEFAULT NULL,
  `organisation` VARCHAR(200) NULL DEFAULT NULL,
  `personalNote` VARCHAR(1000) NULL DEFAULT NULL,
  `perspectives` JSON NULL,
  `isFounding` TINYINT(1) NOT NULL DEFAULT 1,
  `status` ENUM('invited','accepted','declined','withdrawn','stepped_down') NOT NULL DEFAULT 'invited',
  `tokenHash` CHAR(64) NULL DEFAULT NULL,
  `tokenExpiresAt` TIMESTAMP NULL DEFAULT NULL,
  `invitedBy` INT NOT NULL,
  `standingId` INT NULL DEFAULT NULL,
  `respondedAt` TIMESTAMP NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_council_members_tokenHash_idx` (`tokenHash`),
  KEY `up_council_members_council_idx` (`councilId`, `status`),
  KEY `up_council_members_userId_idx` (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A Gaian who puts themself forward for a Council. Public only once a curator
-- or the Quest's Steward lists them.
CREATE TABLE IF NOT EXISTS `up_council_standing` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `questSlug` VARCHAR(80) NOT NULL,
  `userId` INT NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `line` VARCHAR(400) NOT NULL,
  `status` ENUM('waiting','listed','invited','set_aside') NOT NULL DEFAULT 'waiting',
  `reviewedBy` INT NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_council_standing_quest_user_idx` (`questSlug`, `userId`),
  KEY `up_council_standing_status_idx` (`questSlug`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- "I stand behind this person." One per Gaian per Quest, moved at any time.
CREATE TABLE IF NOT EXISTS `up_council_backing` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `questSlug` VARCHAR(80) NOT NULL,
  `userId` INT NOT NULL,
  `standingId` INT NOT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_council_backing_quest_user_idx` (`questSlug`, `userId`),
  KEY `up_council_backing_standing_idx` (`standingId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- "You should invite this person." Private: read by curators and the Steward.
CREATE TABLE IF NOT EXISTS `up_council_recommendations` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `questSlug` VARCHAR(80) NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `why` VARCHAR(1000) NOT NULL,
  `contact` VARCHAR(320) NULL DEFAULT NULL,
  `recommendedBy` INT NOT NULL,
  `status` ENUM('new','invited','set_aside') NOT NULL DEFAULT 'new',
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `up_council_recommendations_quest_idx` (`questSlug`, `status`),
  KEY `up_council_recommendations_by_idx` (`recommendedBy`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What an organisation sees before it writes a letter of intent: the Quest and
-- the budget a curator typed in. Amounts live here and never in the repository.
-- A letter is an expression of interest: no money moves and nothing is owed.
CREATE TABLE IF NOT EXISTS `up_partner_packs` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `questSlug` VARCHAR(80) NOT NULL,
  `organisation` VARCHAR(200) NOT NULL,
  `intro` VARCHAR(2000) NULL DEFAULT NULL,
  `currency` CHAR(3) NOT NULL DEFAULT 'USD',
  `lines` JSON NOT NULL,
  `status` ENUM('draft','open','closed') NOT NULL DEFAULT 'draft',
  `tokenHash` CHAR(64) NULL DEFAULT NULL,
  `tokenExpiresAt` TIMESTAMP NULL DEFAULT NULL,
  -- Letters sent on the link that is open now. A new link starts again at 0.
  `lettersOnLink` INT NOT NULL DEFAULT 0,
  `createdBy` INT NOT NULL,
  `openedBy` INT NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_partner_packs_tokenHash_idx` (`tokenHash`),
  KEY `up_partner_packs_quest_idx` (`questSlug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `up_partner_letters` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `packId` INT NOT NULL,
  `signerName` VARCHAR(200) NOT NULL,
  `signerRole` VARCHAR(200) NULL DEFAULT NULL,
  `signerEmail` VARCHAR(320) NOT NULL,
  `interests` JSON NOT NULL,
  `message` VARCHAR(2000) NULL DEFAULT NULL,
  -- The pack exactly as the person saw it, so a later edit never rewrites it.
  `packSnapshot` JSON NOT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `up_partner_letters_packId_idx` (`packId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Past UP Games, for the passport's picker and the archive. Curators add the
-- rest. These four are the ones up.game names with dates (read 2026-12-22).
CREATE TABLE IF NOT EXISTS `up_past_games` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(160) NOT NULL,
  `place` VARCHAR(160) NOT NULL,
  `startsOn` DATE NOT NULL,
  `createdBy` INT NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_past_games_title_start_idx` (`title`, `startsOn`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `up_past_games` (`title`, `place`, `startsOn`) VALUES
  ('Nutritious Futures', 'Ibiza, Spain', '2026-06-28'),
  ('Planetary Eclipse', 'Ibiza, Spain', '2026-08-09'),
  ('Mindful Happiness', 'Bhutan', '2026-10-18'),
  ('Gaian Nation', 'Costa Rica', '2026-12-13');
