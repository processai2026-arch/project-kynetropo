-- Website enquiries: every lead the public websites collect (pricing unlock,
-- demo request, contact form, a meeting booked through Cal.com) lands here for
-- the sales team to review and turn into a sales lead.
--
-- Created at 100+, so the tenant pass never stamps it: tenant_id is declared
-- here, like every other feature table. The public endpoint fills it from
-- WEBSITE_ENQUIRY_TENANT_ID in .env.
--
-- external_ref holds the Cal.com booking uid, so a repeated webhook delivery
-- does not make a second enquiry. Unique per tenant when set (MySQL allows any
-- number of NULLs in a unique key, so form enquiries are unaffected).
-- ip_hash is a keyed SHA-256 of the sender's IP, never the IP itself.
-- Idempotent (CREATE TABLE IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS website_enquiries (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tenant_id    INT UNSIGNED NOT NULL DEFAULT 1,
  kind         ENUM('price_unlock','demo_request','contact','meeting_booking') NOT NULL,
  name         VARCHAR(100) NOT NULL,
  email        VARCHAR(190) NOT NULL,
  phone        VARCHAR(30)  NOT NULL DEFAULT '',
  company      VARCHAR(150) NOT NULL DEFAULT '',
  message      TEXT NULL,
  page         VARCHAR(300) NULL,
  external_ref VARCHAR(100) NULL,
  ip_hash      CHAR(64)     NULL,
  user_agent   VARCHAR(255) NULL,
  status       ENUM('new','converted','dismissed','spam') NOT NULL DEFAULT 'new',
  lead_id      INT UNSIGNED NULL,
  handled_by   INT UNSIGNED NULL,
  handled_at   DATETIME     NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_we_external_ref (tenant_id, external_ref),
  INDEX idx_we_status (tenant_id, status, created_at),
  INDEX idx_we_email (tenant_id, email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
