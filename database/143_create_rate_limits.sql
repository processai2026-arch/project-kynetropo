-- Rate limiter storage for api/middleware/RateLimitMiddleware.php.
--
-- The middleware has always used this table, but no numbered migration created
-- it (only database/legacy/auth_tables.sql did), so the live database never had
-- it. Nothing called the limiter until the public enquiry form (142), whose
-- first request failed with "Table 'rate_limits' doesn't exist".
--
-- created_at holds Unix seconds: the middleware writes time() and compares
-- against time() - window. (The legacy definition's DATETIME column would
-- reject those values.) ip also carries other keys, e.g. a hashed email.
-- Global table: no tenant_id (see GLOBAL_TABLES in migrate.php).
-- Idempotent (CREATE TABLE IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS rate_limits (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ip         VARCHAR(45)  NOT NULL,
  bucket     VARCHAR(30)  NOT NULL,
  created_at INT UNSIGNED NOT NULL,
  INDEX idx_rate_ip_bucket (ip, bucket, created_at),
  INDEX idx_rate_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
