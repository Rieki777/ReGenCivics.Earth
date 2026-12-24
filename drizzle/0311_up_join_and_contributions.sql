-- United Planet: joining a Quest, and a record of contributions (ADR-94;
-- Lucian Tarnowski's answers of 2026-12-22, Rye's go of 2026-12-23).
--
-- ADDITIVE ONLY: two new tables. Nothing existing is changed or removed.
-- MariaDB and MySQL 8+ compatible.
--
-- APPLY THIS TO PRODUCTION BEFORE THE PUSH, never after. The public overview
-- reads up_quest_joins, and every United Planet page uses the overview, so
-- without the table every page's missions fail to load. The running code
-- never reads either table, so applying it early is safe.
--
--   npx tsx scripts/run-migration.ts drizzle/0311_up_join_and_contributions.sql

-- Who has joined which Quest. Open to anyone with a passport, no approval, and
-- leaving deletes the row. The site shows how many, never who.
CREATE TABLE IF NOT EXISTS `up_quest_joins` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `questSlug` VARCHAR(80) NOT NULL,
  `userId` INT NOT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_quest_joins_quest_user_idx` (`questSlug`, `userId`),
  KEY `up_quest_joins_userId_idx` (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What someone did, when, and for which Quest. Read by them, that Quest's
-- Steward and the curators, and by nobody else. It holds no amount of anything
-- and promises nothing. name is the one its writer gave with it: an account made
-- by email has none, and whoever confirms it has to know who did it. version goes up on every change, so nobody confirms
-- words that changed after they read them.
CREATE TABLE IF NOT EXISTS `up_contributions` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `questSlug` VARCHAR(80) NOT NULL,
  `upgradeId` INT NULL DEFAULT NULL,
  `what` VARCHAR(600) NOT NULL,
  `doneOn` DATE NOT NULL,
  `status` ENUM('waiting','confirmed','sent_back') NOT NULL DEFAULT 'waiting',
  `reviewedBy` INT NULL DEFAULT NULL,
  `reviewedAt` TIMESTAMP NULL DEFAULT NULL,
  `reviewNote` VARCHAR(300) NULL DEFAULT NULL,
  `version` INT NOT NULL DEFAULT 1,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `up_contributions_userId_idx` (`userId`),
  KEY `up_contributions_quest_status_idx` (`questSlug`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
