-- United Planet: from the archive to Upgrades. A curator pastes a game's
-- transcript, Upgrades are proposed from it with the exact words, speaker and
-- timecode, and nothing is public until a curator approves it.
--
-- ADDITIVE ONLY: three new tables. MariaDB and MySQL 8+ compatible.
--
--   npx tsx scripts/run-migration.ts drizzle/0310_up_archive.sql

-- Private. Passages a curator leaves out (living ceremony, anything someone
-- asked to keep back) are removed before the transcript is stored.
CREATE TABLE IF NOT EXISTS `up_archive_transcripts` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(200) NOT NULL,
  `pastGameId` INT NULL DEFAULT NULL,
  `recordingUrl` VARCHAR(500) NULL DEFAULT NULL,
  `segments` JSON NOT NULL,
  `partCount` INT NOT NULL,
  -- The next part to read. Moved before the model is called, so two curators
  -- pressing at once never read (or pay for) the same part twice.
  `nextPart` INT NOT NULL DEFAULT 0,
  -- Parts started and not finished, as [{part, since}]. `since` is 0 when the
  -- reading failed; one that never answers is offered again after ten minutes.
  `openParts` JSON NOT NULL,
  `consentConfirmedBy` INT NOT NULL,
  `createdBy` INT NOT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `up_upgrade_candidates` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `transcriptId` INT NOT NULL,
  `part` INT NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `story` VARCHAR(2000) NOT NULL,
  `questSlugs` JSON NOT NULL,
  -- Copied from the transcript by code, never written by the model.
  `quote` VARCHAR(1200) NOT NULL,
  `speaker` VARCHAR(120) NULL DEFAULT NULL,
  `startSec` INT NOT NULL,
  `status` ENUM('new','approved','set_aside') NOT NULL DEFAULT 'new',
  `upgradeId` INT NULL DEFAULT NULL,
  `reviewedBy` INT NULL DEFAULT NULL,
  `reviewedAt` TIMESTAMP NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `up_upgrade_candidates_transcript_idx` (`transcriptId`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Where an Upgrade was said. The speaker's name, their words and the clip each
-- show only when a curator has said so; all three start off.
CREATE TABLE IF NOT EXISTS `up_upgrade_sources` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `upgradeId` INT NOT NULL,
  `candidateId` INT NULL DEFAULT NULL,
  `pastGameId` INT NULL DEFAULT NULL,
  `quote` VARCHAR(1200) NOT NULL,
  `speaker` VARCHAR(120) NULL DEFAULT NULL,
  `startSec` INT NOT NULL,
  `clipUrl` VARCHAR(500) NULL DEFAULT NULL,
  `showSpeaker` TINYINT(1) NOT NULL DEFAULT 0,
  `showQuote` TINYINT(1) NOT NULL DEFAULT 0,
  `createdBy` INT NOT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_upgrade_sources_candidate_idx` (`candidateId`),
  KEY `up_upgrade_sources_upgradeId_idx` (`upgradeId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
