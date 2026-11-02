<?php
declare(strict_types=1);
date_default_timezone_set('Asia/Kolkata');

/**
 * Sales Reminders — phone notifications for follow-ups, tasks and meetings.
 * Run every 5 minutes:
 *   php api/cron/sales_reminders.php        (from cron, as the site user)
 *
 * Two kinds, each sent once (push_reminder_log remembers what went out):
 *
 *   At the time: a follow-up, task or meeting with a time is announced about
 *   15 minutes before it ("Follow-up at 3:00 PM — Annai Enterprise"). A run
 *   that comes late still sends it, up to an hour after the time.
 *
 *   The morning summary: at 9am (or the first run after it, before noon), one notification per person with the day's
 *   follow-ups, tasks and meetings and how many are overdue.
 *
 * Only people with a phone or browser registered for notifications are told.
 */

define('ROOT_PATH', dirname(__DIR__));
$LOG_FILE = __DIR__ . '/cron.log';

const LEAD_MINUTES  = 15;   // how long before the time the reminder goes out
const LATE_MINUTES  = 60;   // a late run still sends up to this long after the time
const SUMMARY_FROM  = '09:00';  // the morning summary goes out between these
const SUMMARY_UNTIL = '12:00';

function cron_log(string $msg, string $logFile): void {
    @file_put_contents($logFile, '[' . date('Y-m-d H:i:s') . '] [sales_reminders] ' . $msg . PHP_EOL, FILE_APPEND);
}

try {
    require_once ROOT_PATH . '/config/app.php';
    require_once ROOT_PATH . '/config/tenancy.php';
    require_once ROOT_PATH . '/config/database.php';
    require_once ROOT_PATH . '/core/AppException.php';
    require_once ROOT_PATH . '/core/Database.php';
    require_once ROOT_PATH . '/helpers/WebPush.php';
    require_once ROOT_PATH . '/models/PushSubscription.php';
} catch (Throwable $e) { cron_log('BOOTSTRAP FAILED: ' . $e->getMessage(), $LOG_FILE); exit(1); }

$isCli = (PHP_SAPI === 'cli');
if (!$isCli) {
    header('Content-Type: application/json');
    $envPath = dirname(__DIR__, 2) . '/.env';
    $expectedKey = '';
    if (file_exists($envPath)) {
        foreach (file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
            if (str_starts_with(trim($line), '#') || !str_contains($line, '=')) continue;
            [$k, $v] = array_map('trim', explode('=', $line, 2));
            if ($k === 'CRON_KEY') { $expectedKey = $v; break; }
        }
    }
    if ($expectedKey === '' || !hash_equals($expectedKey, $_GET['key'] ?? '')) {
        http_response_code(403); echo json_encode(['success' => false]); exit;
    }
}

if (!WebPush::configured()) { echo json_encode(['success' => true, 'sent' => 0]); exit; }

// One run at a time: a slow push service must not let two runs send the same reminder.
$lock = fopen(sys_get_temp_dir() . '/kyn_sales_reminders.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) { echo json_encode(['success' => true, 'skipped' => 'already running']); exit; }

/** "15:00:00" → "3:00 PM"; a missing or midnight time is no time. */
function timeLabel(?string $t): ?string {
    if (!$t || substr($t, 0, 5) === '00:00') return null;
    return date('g:i A', strtotime($t));
}

/** Records the reminder; false when it was sent before. */
function firstTime(int $userId, string $ref): bool {
    return Database::query('INSERT IGNORE INTO push_reminder_log (user_id, ref) VALUES (?, ?)', [$userId, $ref])->rowCount() > 0;
}

/** Sends one notification to each of a person's devices; returns how many arrived. */
function deliver(array $subs, array $payload): int {
    $ok = 0;
    foreach ($subs as $sub) {
        try {
            $res = WebPush::send($sub, $payload);
            if ($res['ok']) { PushSubscription::noteSuccess((int)$sub['id']); $ok++; }
            else PushSubscription::noteFailure((int)$sub['id'], (bool)$res['gone']);
        } catch (Throwable $e) { /* one device failing must not stop the rest */ }
    }
    return $ok;
}

try {
    $today = date('Y-m-d');
    $now   = time();

    // Who can be reached at all.
    $subsByUser = [];
    foreach (Database::fetchAll('SELECT DISTINCT user_id FROM push_subscriptions') as $r) {
        $subsByUser[(int)$r['user_id']] = PushSubscription::forUsers([(int)$r['user_id']]);
    }
    $subsByUser = array_filter($subsByUser);
    if (!$subsByUser) { echo json_encode(['success' => true, 'sent' => 0, 'users' => 0]); exit; }

    // Today's work, per person: [kind, id, time, title, body, url].
    $work = [];
    $add = function (int $uid, array $item) use (&$work, $subsByUser): void {
        if (isset($subsByUser[$uid])) $work[$uid][] = $item;
    };

    foreach (Database::fetchAll(
        "SELECT f.id, f.assigned_to, f.due_time, f.purpose, f.lead_id, l.name, l.company
           FROM sales_followups f
           LEFT JOIN sales_leads l ON l.id = f.lead_id AND l.tenant_id = f.tenant_id
          WHERE f.status = 'pending' AND f.due_date = ? AND f.assigned_to IS NOT NULL", [$today]) as $r) {
        $who = trim((string)($r['company'] ?: $r['name'])) ?: 'Lead';
        $add((int)$r['assigned_to'], ['fu', (int)$r['id'], timeLabel($r['due_time']) ? $r['due_time'] : null,
            'Follow-up', $who . ($r['purpose'] ? ' · ' . $r['purpose'] : ''),
            $r['lead_id'] ? "/sales/leads/{$r['lead_id']}" : '/sales/followups']);
    }

    foreach (Database::fetchAll(
        "SELECT id, title, assigned_to, due_time, priority FROM sales_tasks
          WHERE status IN ('open','in_progress') AND due_date = ? AND assigned_to IS NOT NULL", [$today]) as $r) {
        $flag = $r['priority'] === 'urgent' ? 'Urgent task' : ($r['priority'] === 'high' ? 'Important task' : 'Task');
        $add((int)$r['assigned_to'], ['tk', (int)$r['id'], timeLabel($r['due_time']) ? $r['due_time'] : null,
            $flag, (string)$r['title'], "/sales/tasks?task={$r['id']}"]);
    }

    foreach (Database::fetchAll(
        "SELECT m.id, m.title, m.meeting_time, m.created_by, m.lead_id, l.name, l.company, l.assigned_to
           FROM sales_meetings m
           LEFT JOIN sales_leads l ON l.id = m.lead_id AND l.tenant_id = m.tenant_id
          WHERE m.status = 'scheduled' AND m.meeting_date = ?", [$today]) as $r) {
        $what = trim((string)($r['title'] ?: $r['company'] ?: $r['name'])) ?: 'Meeting';
        foreach (array_unique(array_filter([(int)$r['created_by'], (int)($r['assigned_to'] ?? 0)])) as $uid) {
            $add($uid, ['mt', (int)$r['id'], timeLabel($r['meeting_time']) ? $r['meeting_time'] : null,
                'Meeting', $what, $r['lead_id'] ? "/sales/leads/{$r['lead_id']}" : '/sales/meetings']);
        }
    }

    $sent = 0;

    // ── At the time ─────────────────────────────────────────────────────────
    foreach ($work as $uid => $items) {
        foreach ($items as [$kind, $id, $time, $label, $body, $url]) {
            if (!$time) continue;
            $at = strtotime("{$today} {$time}");
            if ($now < $at - LEAD_MINUTES * 60 || $now > $at + LATE_MINUTES * 60) continue;
            if (!firstTime($uid, "{$kind}:{$id}:{$today} " . substr($time, 0, 5))) continue;
            $mins = (int)round(($at - $now) / 60);
            $when = $mins > 1 ? "in {$mins} min" : ($mins >= -1 ? 'now' : 'was at ' . timeLabel($time));
            $sent += deliver($subsByUser[$uid], [
                'title' => "{$label} at " . timeLabel($time) . " ({$when})",
                'body'  => mb_substr($body, 0, 300),
                'url'   => $url,
                'tag'   => "{$kind}-{$id}",
            ]);
        }
    }

    // ── The morning summary ─────────────────────────────────────────────────
    if (date('H:i') >= SUMMARY_FROM && date('H:i') < SUMMARY_UNTIL) {
        $overdue = [];
        foreach (Database::fetchAll("SELECT assigned_to AS uid, COUNT(*) n FROM sales_followups WHERE status = 'pending' AND due_date < ? AND assigned_to IS NOT NULL GROUP BY assigned_to", [$today]) as $r) {
            $overdue[(int)$r['uid']] = (int)$r['n'];
        }
        foreach (array_keys($subsByUser) as $uid) {
            $items = $work[$uid] ?? [];
            $late  = $overdue[$uid] ?? 0;
            if (!$items && !$late) continue;
            if (!firstTime($uid, "digest:{$today}")) continue;

            $count = fn(string $k) => count(array_filter($items, fn($i) => $i[0] === $k));
            $parts = array_filter([
                $count('fu') ? $count('fu') . ' follow-up' . ($count('fu') > 1 ? 's' : '') : null,
                $count('mt') ? $count('mt') . ' meeting' . ($count('mt') > 1 ? 's' : '') : null,
                $count('tk') ? $count('tk') . ' task' . ($count('tk') > 1 ? 's' : '') : null,
            ]);
            // The first thing with a time, so the day starts with what comes first.
            $timed = array_filter($items, fn($i) => $i[2]);
            usort($timed, fn($a, $b) => strcmp($a[2], $b[2]));
            $first = $timed ? "First: {$timed[0][4]} at " . timeLabel($timed[0][2]) . '. ' : '';

            $sent += deliver($subsByUser[$uid], [
                'title' => $parts ? 'Today: ' . implode(', ', $parts) : 'Nothing due today',
                'body'  => mb_substr($first . ($late ? "{$late} follow-up" . ($late > 1 ? 's' : '') . ' overdue.' : ''), 0, 300) ?: 'Open the app to see the day.',
                'url'   => $late && !$items ? '/sales/followups?bucket=overdue' : '/sales',
                'tag'   => 'digest',
            ]);
        }
        // Keep the log small: a month is plenty to know what was sent.
        Database::query('DELETE FROM push_reminder_log WHERE sent_at < ?', [date('Y-m-d H:i:s', $now - 31 * 86400)]);
    }

    if ($sent > 0) cron_log("sent {$sent}", $LOG_FILE);
    echo json_encode(['success' => true, 'sent' => $sent, 'users' => count($subsByUser), 'ranAt' => date('c')]);

} catch (Throwable $e) {
    cron_log('FAILED: ' . $e->getMessage(), $LOG_FILE);
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => $e->getMessage()]);
}
