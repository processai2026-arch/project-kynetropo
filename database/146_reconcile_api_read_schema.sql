-- Schema reconciliation for the Ops and Sales API.
-- Ops comment dates and Sales definitions match the corresponding legacy scripts.
SET @schema = DATABASE();

SET @sql = IF(
  EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'ops_activity_log' AND TABLE_TYPE = 'BASE TABLE')
  AND NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'ops_activity_log' AND COLUMN_NAME = 'due_date'),
  'ALTER TABLE `ops_activity_log` ADD COLUMN `due_date` DATE DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'ops_activity_comments' AND TABLE_TYPE = 'BASE TABLE')
  AND NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'ops_activity_comments' AND COLUMN_NAME = 'due_date'),
  'ALTER TABLE `ops_activity_comments` ADD COLUMN `due_date` DATE DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'ops_bug_comments' AND TABLE_TYPE = 'BASE TABLE')
  AND NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'ops_bug_comments' AND COLUMN_NAME = 'due_date'),
  'ALTER TABLE `ops_bug_comments` ADD COLUMN `due_date` DATE DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_comments' AND TABLE_TYPE = 'BASE TABLE')
  AND NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_comments' AND COLUMN_NAME = 'task_id'),
  'ALTER TABLE `sales_comments` ADD COLUMN `task_id` INT UNSIGNED DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_comments' AND TABLE_TYPE = 'BASE TABLE')
  AND NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_comments' AND COLUMN_NAME = 'mention_count'),
  'ALTER TABLE `sales_comments` ADD COLUMN `mention_count` INT UNSIGNED NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_comment_mentions' AND TABLE_TYPE = 'BASE TABLE')
  AND NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_comment_mentions' AND COLUMN_NAME = 'read_at'),
  'ALTER TABLE `sales_comment_mentions` ADD COLUMN `read_at` DATETIME DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND TABLE_TYPE = 'BASE TABLE')
  AND NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND COLUMN_NAME = 'edited_at'),
  'ALTER TABLE `sales_followups` ADD COLUMN `edited_at` DATETIME DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND TABLE_TYPE = 'BASE TABLE')
  AND NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND COLUMN_NAME = 'edited_by'),
  'ALTER TABLE `sales_followups` ADD COLUMN `edited_by` INT UNSIGNED DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND TABLE_TYPE = 'BASE TABLE')
  AND NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND COLUMN_NAME = 'edited_by_name'),
  'ALTER TABLE `sales_followups` ADD COLUMN `edited_by_name` VARCHAR(200) NOT NULL DEFAULT ''''', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND TABLE_TYPE = 'BASE TABLE')
  AND NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND COLUMN_NAME = 'edit_reason'),
  'ALTER TABLE `sales_followups` ADD COLUMN `edit_reason` VARCHAR(300) DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND TABLE_TYPE = 'BASE TABLE')
  AND NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND COLUMN_NAME = 'edit_count'),
  'ALTER TABLE `sales_followups` ADD COLUMN `edit_count` INT UNSIGNED NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_comments' AND TABLE_TYPE = 'BASE TABLE')
  AND NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_comments' AND INDEX_NAME = 'idx_sc_task'),
  'ALTER TABLE `sales_comments` ADD INDEX `idx_sc_task` (`tenant_id`, `task_id`, `id`)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS sales_meeting_participants (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tenant_id  INT UNSIGNED NOT NULL DEFAULT 1,
  meeting_id INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  user_name  VARCHAR(200) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_smp (meeting_id, user_id),
  INDEX idx_smp_user (tenant_id, user_id, meeting_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tenant_id    INT UNSIGNED NOT NULL DEFAULT 1,
  user_id      INT UNSIGNED NOT NULL,
  endpoint     VARCHAR(500) NOT NULL,
  p256dh       VARCHAR(200) NOT NULL,
  auth         VARCHAR(100) NOT NULL,
  user_agent   VARCHAR(255) NOT NULL DEFAULT '',
  failures     INT UNSIGNED NOT NULL DEFAULT 0,
  last_sent_at DATETIME DEFAULT NULL,
  last_seen_at DATETIME DEFAULT NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ps_endpoint (endpoint(191)),
  INDEX idx_ps_user (tenant_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
