-- Schema reconciliation for the Ops and Sales API and registered legacy reads.
-- Ops comment dates and Sales definitions match the corresponding legacy scripts.
SET @schema = DATABASE();

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'ops_activity_log' AND COLUMN_NAME = 'due_date'),
  'ALTER TABLE `ops_activity_log` ADD COLUMN `due_date` DATE DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'ops_activity_comments' AND COLUMN_NAME = 'due_date'),
  'ALTER TABLE `ops_activity_comments` ADD COLUMN `due_date` DATE DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'ops_bug_comments' AND COLUMN_NAME = 'due_date'),
  'ALTER TABLE `ops_bug_comments` ADD COLUMN `due_date` DATE DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_comments' AND COLUMN_NAME = 'task_id'),
  'ALTER TABLE `sales_comments` ADD COLUMN `task_id` INT UNSIGNED DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_comments' AND COLUMN_NAME = 'mention_count'),
  'ALTER TABLE `sales_comments` ADD COLUMN `mention_count` INT UNSIGNED NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_comment_mentions' AND COLUMN_NAME = 'read_at'),
  'ALTER TABLE `sales_comment_mentions` ADD COLUMN `read_at` DATETIME DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND COLUMN_NAME = 'edited_at'),
  'ALTER TABLE `sales_followups` ADD COLUMN `edited_at` DATETIME DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND COLUMN_NAME = 'edited_by'),
  'ALTER TABLE `sales_followups` ADD COLUMN `edited_by` INT UNSIGNED DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND COLUMN_NAME = 'edited_by_name'),
  'ALTER TABLE `sales_followups` ADD COLUMN `edited_by_name` VARCHAR(200) NOT NULL DEFAULT ''''', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND COLUMN_NAME = 'edit_reason'),
  'ALTER TABLE `sales_followups` ADD COLUMN `edit_reason` VARCHAR(300) DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_followups' AND COLUMN_NAME = 'edit_count'),
  'ALTER TABLE `sales_followups` ADD COLUMN `edit_count` INT UNSIGNED NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'invoices' AND COLUMN_NAME = 'status'),
  'ALTER TABLE `invoices` ADD COLUMN `status` VARCHAR(20) DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'invoices' AND COLUMN_NAME = 'updated_at'),
  'ALTER TABLE `invoices` ADD COLUMN `updated_at` DATETIME DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'delivery_fee'),
  'ALTER TABLE `orders` ADD COLUMN `delivery_fee` DECIMAL(12,2) DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'chat_messages' AND COLUMN_NAME = 'role'),
  'ALTER TABLE `chat_messages` ADD COLUMN `role` VARCHAR(20) DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'chat_messages' AND COLUMN_NAME = 'content'),
  'ALTER TABLE `chat_messages` ADD COLUMN `content` TEXT', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'sales_comments' AND INDEX_NAME = 'idx_sc_task'),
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

-- The public chat API generates hexadecimal session IDs.
SET @sql = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = 'chat_messages' AND COLUMN_NAME = 'session_id' AND DATA_TYPE = 'int'),
  'ALTER TABLE `chat_messages` MODIFY COLUMN `session_id` VARCHAR(64) NOT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS chat_sessions (
  tenant_id  INT NOT NULL DEFAULT 1,
  session_id VARCHAR(64) NOT NULL,
  user_id    INT DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, session_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The legacy sales report uses this expense ledger separately from Ops finance.
CREATE TABLE IF NOT EXISTS expenses (
  expense_id   INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id    INT NOT NULL DEFAULT 1,
  expense_code VARCHAR(80) DEFAULT NULL,
  expense_date DATE DEFAULT NULL,
  category     VARCHAR(100) DEFAULT NULL,
  vendor       VARCHAR(190) DEFAULT NULL,
  amount       DECIMAL(12,2) NOT NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_expenses_t_expense_code (tenant_id, expense_code),
  INDEX idx_expenses_t_date (tenant_id, expense_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Customer details still read the legacy portal's machines and tickets.
CREATE TABLE IF NOT EXISTS `machines` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `tenant_id` int(11) NOT NULL DEFAULT 1,
  `machine_id` varchar(30) NOT NULL COMMENT 'Human-readable code e.g. KA-001',
  `model` varchar(150) NOT NULL,
  `category` varchar(80) DEFAULT NULL,
  `customer_id` int(11) NOT NULL,
  `location_name` varchar(150) NOT NULL,
  `address` text DEFAULT NULL,
  `latitude` decimal(10,7) DEFAULT NULL,
  `longitude` decimal(10,7) DEFAULT NULL,
  `geofence_radius_m` int(11) NOT NULL DEFAULT 100,
  `installed_date` date DEFAULT NULL,
  `warranty_expiry` date DEFAULT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'active',
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_machine_id_tenant` (`tenant_id`, `machine_id`),
  KEY `idx_machines_tenant` (`tenant_id`),
  KEY `idx_machines_customer` (`customer_id`),
  CONSTRAINT `fk_machines_customer` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tickets` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `tenant_id` int(11) NOT NULL DEFAULT 1,
  `ticket_number` varchar(20) NOT NULL,
  `machine_id` int(11) NOT NULL,
  `customer_id` int(11) NOT NULL,
  `assigned_employee_id` int(11) DEFAULT NULL,
  `title` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `priority` varchar(20) NOT NULL DEFAULT 'medium',
  `status` varchar(20) NOT NULL DEFAULT 'open',
  `raised_by` varchar(20) NOT NULL DEFAULT 'customer',
  `work_notes` text DEFAULT NULL,
  `resolution_notes` text DEFAULT NULL,
  `assigned_at` datetime DEFAULT NULL,
  `started_at` datetime DEFAULT NULL,
  `resolved_at` datetime DEFAULT NULL,
  `closed_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ticket_number_tenant` (`tenant_id`, `ticket_number`),
  KEY `idx_tickets_tenant` (`tenant_id`),
  KEY `idx_tickets_machine` (`machine_id`),
  KEY `idx_tickets_customer` (`customer_id`),
  KEY `idx_tickets_employee` (`assigned_employee_id`),
  KEY `idx_tickets_status` (`status`),
  CONSTRAINT `fk_tickets_machine` FOREIGN KEY (`machine_id`) REFERENCES `machines` (`id`),
  CONSTRAINT `fk_tickets_customer` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`),
  CONSTRAINT `fk_tickets_employee` FOREIGN KEY (`assigned_employee_id`) REFERENCES `employees` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
