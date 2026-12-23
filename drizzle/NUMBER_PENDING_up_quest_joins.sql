-- United Planet: joining a Quest (ADR pending; Lucian Tarnowski's answers of
-- 2026-12-22, Rye's go of 2026-12-23).
--
-- ADDITIVE ONLY: one new table. Nothing existing is changed or removed. Safe to
-- apply BEFORE the deploy: the running code never reads it.
-- MariaDB and MySQL 8+ compatible.
--
-- The name has no number yet, so run-migration.ts --all skips it. It gets the
-- number the hub coordinator gives out before it goes anywhere near production.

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
