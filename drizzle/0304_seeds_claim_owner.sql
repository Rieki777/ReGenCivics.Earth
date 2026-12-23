-- Which account filed a SEEDS claim (ADR-86). ADDITIVE ONLY: one nullable
-- column and its index, then a backfill of that column.
--
-- Until now a claim row held only the SEEDS account name, which is public on
-- Telos, and an email somebody typed. Two things followed: anyone could file
-- again for the same name and replace the wallet on another person's claim, and
-- approving a custom claim had nobody to credit.
--
-- The backfill reads the ledger: a claim whose tokens went to exactly one
-- account belongs to that account. Claims filed signed out stay NULL and are
-- taken over by the account that signs in with the email on the claim.
--
-- MariaDB and MySQL 8+ compatible. Apply BEFORE the deploy: drizzle names every
-- declared column, so the new code fails on a table without this one.
--   npx tsx scripts/run-migration.ts drizzle/0304_seeds_claim_owner.sql

ALTER TABLE `seeds_claims`
  ADD COLUMN `userId` INT NULL DEFAULT NULL,
  ADD KEY `seeds_claims_user_idx` (`userId`);

UPDATE `seeds_claims` c
JOIN (
  SELECT `sourceId`, MIN(`userId`) AS `userId`
  FROM `user_token_ledger`
  WHERE `source` = 'seeds_claim' AND `sourceId` IS NOT NULL
  GROUP BY `sourceId`
  HAVING COUNT(DISTINCT `userId`) = 1
) l ON l.`sourceId` = c.`id`
SET c.`userId` = l.`userId`, c.`updatedAt` = c.`updatedAt`
WHERE c.`userId` IS NULL;
