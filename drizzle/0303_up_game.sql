-- United Planet (UP Games) module, ADR-81. United Planet's game site runs at
-- up.regencivics.earth (and regencivics.earth/up) from this monorepo. Every
-- table is prefixed up_ so the module can move to its own instance later.
--
-- ADDITIVE ONLY: eight new tables, nothing existing is touched. Stars live in
-- up_star_ledger and never in user_token_ledger (STEERING.md section 5).
-- MariaDB and MySQL 8+ compatible.
--
-- Apply BEFORE the deploy:
--   npx tsx scripts/run-migration.ts drizzle/0303_up_game.sql
-- Then load the sample Upgrades (idempotent):
--   npx tsx scripts/seed-up-upgrades.ts

CREATE TABLE IF NOT EXISTS `up_upgrades` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(120) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `story` TEXT NOT NULL,
  `questSlugs` JSON NOT NULL,
  `status` ENUM('sample','proposed','curated','retired') NOT NULL DEFAULT 'proposed',
  `sourceNote` VARCHAR(500) NULL DEFAULT NULL,
  `createdBy` INT NULL DEFAULT NULL,
  `updatedBy` INT NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_upgrades_slug_idx` (`slug`),
  KEY `up_upgrades_status_idx` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `up_passports` (
  `userId` INT NOT NULL,
  `league` ENUM('water','fire','air','earth') NULL DEFAULT NULL,
  `archetypeKey` VARCHAR(40) NULL DEFAULT NULL,
  `councilRoles` JSON NULL,
  `homePlace` VARCHAR(120) NULL DEFAULT NULL,
  `gamesPlayed` VARCHAR(500) NULL DEFAULT NULL,
  `consentRecall` TINYINT(1) NOT NULL DEFAULT 0,
  `consentAttribution` TINYINT(1) NOT NULL DEFAULT 0,
  `consentAgent` TINYINT(1) NOT NULL DEFAULT 0,
  `availability` JSON NULL,
  `inviteCode` VARCHAR(24) NOT NULL,
  `invitedBy` INT NULL DEFAULT NULL,
  `completedAt` TIMESTAMP NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`userId`),
  UNIQUE KEY `up_passports_inviteCode_idx` (`inviteCode`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `up_signals` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `upgradeId` INT NOT NULL,
  `userId` INT NOT NULL,
  `note` VARCHAR(280) NULL DEFAULT NULL,
  `teamId` INT NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_signals_upgrade_user_idx` (`upgradeId`, `userId`),
  KEY `up_signals_userId_idx` (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `up_teams` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `upgradeId` INT NOT NULL,
  `meetingAt` TIMESTAMP NULL DEFAULT NULL,
  `meetingLink` VARCHAR(500) NULL DEFAULT NULL,
  `formedBy` INT NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `up_teams_upgradeId_idx` (`upgradeId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `up_team_members` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `teamId` INT NOT NULL,
  `userId` INT NOT NULL,
  `status` ENUM('joined','left') NOT NULL DEFAULT 'joined',
  `joinedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_team_members_team_user_idx` (`teamId`, `userId`),
  KEY `up_team_members_userId_idx` (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `up_star_ledger` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `amount` INT NOT NULL,
  `source` VARCHAR(40) NOT NULL,
  `refKey` VARCHAR(191) NOT NULL,
  `note` VARCHAR(200) NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_star_ledger_refKey_idx` (`refKey`),
  KEY `up_star_ledger_userId_idx` (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `up_invitations` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `token` VARCHAR(64) NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `email` VARCHAR(320) NULL DEFAULT NULL,
  `league` ENUM('water','fire','air','earth') NULL DEFAULT NULL,
  `gamesPlayed` VARCHAR(500) NULL DEFAULT NULL,
  `personalNote` VARCHAR(1000) NULL DEFAULT NULL,
  `status` ENUM('draft','approved','accepted','withdrawn') NOT NULL DEFAULT 'draft',
  `createdBy` INT NOT NULL,
  `approvedBy` INT NULL DEFAULT NULL,
  `approvedAt` TIMESTAMP NULL DEFAULT NULL,
  `acceptedBy` INT NULL DEFAULT NULL,
  `acceptedAt` TIMESTAMP NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `up_invitations_token_idx` (`token`),
  KEY `up_invitations_status_idx` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `up_curators` (
  `userId` INT NOT NULL,
  `addedBy` INT NULL DEFAULT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
