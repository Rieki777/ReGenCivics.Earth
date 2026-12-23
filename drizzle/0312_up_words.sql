-- United Planet: an editor's words. Editors change what the site says, every
-- version is kept, and any of them can be put back.
--
-- ADDITIVE ONLY: two new tables. MariaDB and MySQL 8+ compatible.
-- Run it BEFORE deploying the code that reads it; until then every page shows
-- the words in the code.
--
--   npx tsx scripts/run-migration.ts drizzle/0312_up_words.sql

-- People who may change words and nothing else. Admins can too, without a row.
CREATE TABLE IF NOT EXISTS `up_word_editors` (
  `userId` INT NOT NULL,
  `addedBy` INT NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row for each save. Rows are only ever added.
CREATE TABLE IF NOT EXISTS `up_word_versions` (
  `id` INT NOT NULL AUTO_INCREMENT,
  -- A key from shared/upWordFields.ts. Compared byte for byte.
  `wordKey` VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  -- 1, 2, 3 for each key. Unique, so two saves can never both be the next one.
  `version` INT NOT NULL,
  -- NULL means the words in the code are back.
  `words` VARCHAR(2000) NULL DEFAULT NULL,
  -- NULL for the words an Upgrade had before anyone edited it here.
  `editedBy` INT NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_word_versions_key_version_idx` (`wordKey`, `version`),
  KEY `up_word_versions_createdAt_idx` (`createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
