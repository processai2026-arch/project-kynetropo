-- The reminders the reminder job has already sent, so each one goes out once:
-- a follow-up at 3pm is announced at about 2:45 and not again every five
-- minutes, and the morning summary goes out once a day.
-- ref names what was sent, e.g. "fu:42:2026-11-02 15:00" or "digest:2026-11-02";
-- moving a follow-up to another time gives it a new ref, so it is announced again.
-- Idempotent (CREATE TABLE IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS push_reminder_log (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id   INT UNSIGNED NOT NULL,
  ref       VARCHAR(80)  NOT NULL,
  sent_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_prl_user_ref (user_id, ref),
  KEY idx_prl_sent (sent_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
