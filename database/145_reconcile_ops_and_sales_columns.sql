-- Columns present on deployed instances through legacy setup and application changes.
-- Run before 124 on a fresh database because it positions quoted_amount after switch_reason.
SET @schema = DATABASE();

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_leads' AND COLUMN_NAME = 'current_software'),
  'ALTER TABLE `sales_leads` ADD COLUMN `current_software` VARCHAR(300) NOT NULL DEFAULT ''''', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_leads' AND COLUMN_NAME = 'switch_reason'),
  'ALTER TABLE `sales_leads` ADD COLUMN `switch_reason` TEXT DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_leads' AND COLUMN_NAME = 'converted_client_created'),
  'ALTER TABLE `sales_leads` ADD COLUMN `converted_client_created` TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_leads' AND COLUMN_NAME = 'acquired_on'),
  'ALTER TABLE `sales_leads` ADD COLUMN `acquired_on` DATE DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'ops_clients' AND COLUMN_NAME = 'current_software'),
  'ALTER TABLE `ops_clients` ADD COLUMN `current_software` VARCHAR(300) NOT NULL DEFAULT ''''', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'ops_clients' AND COLUMN_NAME = 'switch_reason'),
  'ALTER TABLE `ops_clients` ADD COLUMN `switch_reason` TEXT DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'ops_bugs' AND COLUMN_NAME = 'reported_date'),
  'ALTER TABLE `ops_bugs` ADD COLUMN `reported_date` DATE DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
