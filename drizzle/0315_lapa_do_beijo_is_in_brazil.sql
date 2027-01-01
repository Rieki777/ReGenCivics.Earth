-- Lapa do Beijo is in Lagoa Santa, Minas Gerais, Brazil, as its own place says.
-- The country beside it was stored as Colombia, so its page, the map, the
-- public project list and the words for AI readers all said both.
--
-- DATA ONLY, one field of one row. A second run changes nothing.
UPDATE `applications`
SET `country` = 'Brazil'
WHERE `id` = 1231551
  AND `country` = 'Colombia'
  AND `location` LIKE '%Brazil%';
