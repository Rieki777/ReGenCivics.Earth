-- Village campaigns on the hub (ADR-81). ADDITIVE ONLY: one new table, which
-- old code never reads. MariaDB and MySQL 8+ compatible.
--
-- A village on Village OS is the record for its own crowdpool campaign. When
-- its steward shares one, the village publishes a signed document, and a hub
-- admin links it here once. Each row is one linked campaign: the village's
-- origin and the campaign's slug, the identity and key pinned from the
-- village's /.well-known/village.json at link time, the link's state, and the
-- last document that verified under the pinned key (share-contract sections 2
-- and 7). The rows are also the fetch allow-list: the hub dials no origin an
-- admin has not linked.
--
-- `doc` holds the last verified document as the hub read it (known fields
-- only). It is replaced whole on every good fetch and set to NULL when the
-- village withdraws the campaign or it is gone for a day, so a co-founder's
-- name never outlives the village's own document.
--
-- `lastSignedAt` is the proof.signedAt of the newest document accepted (shared
-- or withdrawn). An older signed copy is refused, so a stale copy served again
-- cannot bring back a withdrawn campaign or a name the village has removed.
--
-- `pinnedStepWhole` is the public rounding step (whole units of the campaign's
-- currency) pinned the first time the campaign was read, as the key is (K20).
-- A later document with a smaller step, or a raise that isn't a whole multiple
-- of it, is refused; nothing but removing the link resets it.
--
-- Safe to apply before the deploy: old code reads none of it.
--   npx tsx scripts/run-migration.ts drizzle/0303_village_campaign_links.sql

CREATE TABLE IF NOT EXISTS `village_campaign_links` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `origin` VARCHAR(200) NOT NULL,
  `slug` VARCHAR(120) NOT NULL,
  `instanceId` VARCHAR(120) NOT NULL,
  `kid` VARCHAR(120) NOT NULL,
  `publicKeyB64` VARCHAR(64) NOT NULL,
  `pendingKid` VARCHAR(120) NULL DEFAULT NULL,
  `pendingPublicKeyB64` VARCHAR(64) NULL DEFAULT NULL,
  `state` ENUM('ok','paused-key-changed','unreachable','refused','withdrawn','not-found') NOT NULL DEFAULT 'ok',
  `lastProblem` VARCHAR(64) NULL DEFAULT NULL,
  `doc` MEDIUMTEXT NULL,
  `docFetchedAt` TIMESTAMP NULL DEFAULT NULL,
  `lastSignedAt` VARCHAR(40) NULL DEFAULT NULL,
  `pinnedStepWhole` INT NULL DEFAULT NULL,
  `refreshSeconds` INT NOT NULL DEFAULT 900,
  `lastAttemptAt` TIMESTAMP NULL DEFAULT NULL,
  `notFoundCount` INT NOT NULL DEFAULT 0,
  `firstNotFoundAt` TIMESTAMP NULL DEFAULT NULL,
  `linkedBy` INT NOT NULL,
  `linkedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `village_campaign_links_origin_slug_idx` (`origin`, `slug`)
);
