<?php
declare(strict_types=1);

/**
 * WebsiteEnquiry — a lead collected by one of the public websites (pricing
 * unlock, demo request, contact form) or a meeting booked through Cal.com,
 * waiting for the sales team to review it and turn it into a sales lead.
 *
 * Every query here names its tenant explicitly. The public endpoints have no
 * signed-in user, so the tenant comes from WEBSITE_ENQUIRY_TENANT_ID in .env;
 * the admin screens pass Database::tenantId() like the rest of the app.
 */
class WebsiteEnquiry
{
    public const KINDS = [
        'price_unlock'    => 'Pricing unlock',
        'demo_request'    => 'Demo request',
        'contact'         => 'Contact form',
        'meeting_booking' => 'Meeting booked',
    ];

    public const STATUSES = ['new', 'converted', 'dismissed', 'spam'];

    /** The kinds a website form may post; meeting_booking only comes from the Cal.com webhook. */
    public const FORM_KINDS = ['price_unlock', 'demo_request', 'contact'];

    private static ?array $env = null;

    /**
     * One value out of .env. Read here rather than through a config file,
     * like WebPush does: there is no shared config class, and these keys are
     * only needed by this feature.
     */
    public static function env(string $key): string
    {
        if (self::$env === null) {
            self::$env = [];
            $path = dirname(__DIR__, 2) . '/.env';
            if (is_file($path)) {
                foreach (file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
                    if (str_starts_with(trim($line), '#') || !str_contains($line, '=')) {
                        continue;
                    }
                    [$k, $v] = array_map('trim', explode('=', $line, 2));
                    self::$env[$k] = trim($v, "\"'");
                }
            }
        }
        return self::$env[$key] ?? '';
    }

    public static function kindLabel(string $kind): string
    {
        return self::KINDS[$kind] ?? ucfirst(str_replace('_', ' ', $kind));
    }

    // ── Reads ───────────────────────────────────────────────────────────────

    public static function find(int $tenantId, int $id): ?array
    {
        $row = Database::fetch(
            'SELECT e.*, u.name AS handled_by_name, l.lead_code, l.name AS lead_name
               FROM website_enquiries e
               LEFT JOIN users u ON u.user_id = e.handled_by
               LEFT JOIN sales_leads l ON l.id = e.lead_id AND l.tenant_id = e.tenant_id
              WHERE e.id = ? AND e.tenant_id = ? LIMIT 1',
            [$id, $tenantId]
        );
        return $row ? self::format($row) : null;
    }

    public static function findByExternalRef(int $tenantId, string $ref): ?array
    {
        return Database::fetch(
            'SELECT id FROM website_enquiries WHERE tenant_id = ? AND external_ref = ? LIMIT 1',
            [$tenantId, $ref]
        );
    }

    /**
     * @param array $filters status (one of STATUSES, or 'all') | kind | search
     * @return array{rows: array, pagination: array}
     */
    public static function all(int $tenantId, array $filters, int $page = 1, int $limit = 50): array
    {
        $page  = max(1, $page);
        $limit = min(100, max(1, $limit));

        $where  = 'e.tenant_id = ?';
        $params = [$tenantId];

        $status = (string)($filters['status'] ?? 'new');
        if (in_array($status, self::STATUSES, true)) {
            $where   .= ' AND e.status = ?';
            $params[] = $status;
        }

        $kind = (string)($filters['kind'] ?? '');
        if (isset(self::KINDS[$kind])) {
            $where   .= ' AND e.kind = ?';
            $params[] = $kind;
        }

        $search = trim((string)($filters['search'] ?? ''));
        if ($search !== '') {
            $like     = '%' . addcslashes(mb_substr($search, 0, 100), '%_\\') . '%';
            $where   .= ' AND (e.name LIKE ? OR e.email LIKE ? OR e.phone LIKE ? OR e.company LIKE ? OR e.message LIKE ? OR e.page LIKE ?)';
            array_push($params, $like, $like, $like, $like, $like, $like);
        }

        $total = Database::count("SELECT COUNT(*) AS cnt FROM website_enquiries e WHERE $where", $params);

        $offset = ($page - 1) * $limit;
        $rows   = Database::fetchAll(
            "SELECT e.*, u.name AS handled_by_name, l.lead_code, l.name AS lead_name
               FROM website_enquiries e
               LEFT JOIN users u ON u.user_id = e.handled_by
               LEFT JOIN sales_leads l ON l.id = e.lead_id AND l.tenant_id = e.tenant_id
              WHERE $where
              ORDER BY e.created_at DESC, e.id DESC
              LIMIT $limit OFFSET $offset",
            $params
        );

        return [
            'rows'       => array_map([self::class, 'format'], $rows),
            'pagination' => [
                'page'        => $page,
                'limit'       => $limit,
                'total'       => $total,
                'total_pages' => (int)ceil($total / $limit),
            ],
        ];
    }

    /** How many enquiries sit in each status, for the tabs and the "new" badge. */
    public static function counts(int $tenantId): array
    {
        $counts = array_fill_keys(self::STATUSES, 0);
        $rows = Database::fetchAll(
            'SELECT status, COUNT(*) AS cnt FROM website_enquiries WHERE tenant_id = ? GROUP BY status',
            [$tenantId]
        );
        foreach ($rows as $r) {
            if (isset($counts[$r['status']])) {
                $counts[$r['status']] = (int)$r['cnt'];
            }
        }
        return $counts;
    }

    // ── Writes ──────────────────────────────────────────────────────────────

    /** Inserts one enquiry for the tenant and returns its id. */
    public static function create(int $tenantId, array $data): int
    {
        return Database::insert('website_enquiries', [
            'tenant_id'    => $tenantId,
            'kind'         => $data['kind'],
            'name'         => mb_substr((string)$data['name'], 0, 100),
            'email'        => mb_substr((string)$data['email'], 0, 190),
            'phone'        => mb_substr((string)($data['phone'] ?? ''), 0, 30),
            'company'      => mb_substr((string)($data['company'] ?? ''), 0, 150),
            'message'      => ($data['message'] ?? '') !== '' ? mb_substr((string)$data['message'], 0, 5000) : null,
            'page'         => ($data['page'] ?? '') !== '' ? mb_substr((string)$data['page'], 0, 300) : null,
            'external_ref' => ($data['external_ref'] ?? '') !== '' ? mb_substr((string)$data['external_ref'], 0, 100) : null,
            'ip_hash'      => $data['ip_hash'] ?? null,
            'user_agent'   => ($data['user_agent'] ?? '') !== '' ? mb_substr((string)$data['user_agent'], 0, 255) : null,
            'status'       => 'new',
            'created_at'   => date('Y-m-d H:i:s'),
        ]);
    }

    public static function setStatus(int $tenantId, int $id, string $status, ?int $userId): void
    {
        Database::execute(
            'UPDATE website_enquiries
                SET status = ?, handled_by = ?, handled_at = ?
              WHERE id = ? AND tenant_id = ?',
            [
                $status,
                $status === 'new' ? null : $userId,
                $status === 'new' ? null : date('Y-m-d H:i:s'),
                $id,
                $tenantId,
            ]
        );
    }

    public static function markConverted(int $tenantId, int $id, int $leadId, ?int $userId): void
    {
        Database::execute(
            "UPDATE website_enquiries
                SET status = 'converted', lead_id = ?, handled_by = ?, handled_at = NOW()
              WHERE id = ? AND tenant_id = ?",
            [$leadId, $userId, $id, $tenantId]
        );
    }

    // ── Notifications ───────────────────────────────────────────────────────

    /**
     * Tells everyone who can see sales leads that an enquiry arrived. Runs in
     * the public request, so the tenant context must already be the
     * enquiry's tenant. Never throws: the enquiry is already saved.
     */
    public static function notifyNew(int $tenantId, int $id, string $name, string $kind): void
    {
        try {
            $users = Database::fetchAll(
                "SELECT user_id, user_type, staff_role FROM users
                  WHERE tenant_id = ? AND user_type = 'admin' AND is_active = 1",
                [$tenantId]
            );
            $targets = [];
            foreach ($users as $u) {
                if (SalesPermissions::has($u, 'sales.leads.view')) {
                    $targets[] = (int)$u['user_id'];
                }
            }
            if ($targets) {
                Notifier::push(
                    $targets,
                    'New website enquiry',
                    $name . ' · ' . self::kindLabel($kind),
                    '/sales/enquiries?enquiry=' . $id,
                    null,
                    'enquiry-' . $id
                );
            }
        } catch (Throwable $e) {
            error_log('[WebsiteEnquiry] notify failed: ' . $e->getMessage());
        }
    }

    // ── Shape ───────────────────────────────────────────────────────────────

    /** What the admin screens see. ip_hash and user_agent stay on the server. */
    public static function format(array $row): array
    {
        return [
            'id'              => (int)$row['id'],
            'kind'            => (string)$row['kind'],
            'kind_label'      => self::kindLabel((string)$row['kind']),
            'name'            => (string)$row['name'],
            'email'           => (string)$row['email'],
            'phone'           => (string)$row['phone'],
            'company'         => (string)$row['company'],
            'message'         => $row['message'] !== null ? (string)$row['message'] : null,
            'page'            => $row['page'] !== null ? (string)$row['page'] : null,
            'external_ref'    => $row['external_ref'] !== null ? (string)$row['external_ref'] : null,
            'status'          => (string)$row['status'],
            'lead_id'         => $row['lead_id'] !== null ? (int)$row['lead_id'] : null,
            'lead_code'       => isset($row['lead_code']) ? (string)$row['lead_code'] : null,
            'lead_name'       => isset($row['lead_name']) ? (string)$row['lead_name'] : null,
            'handled_by'      => $row['handled_by'] !== null ? (int)$row['handled_by'] : null,
            'handled_by_name' => isset($row['handled_by_name']) ? (string)$row['handled_by_name'] : null,
            'handled_at'      => $row['handled_at'],
            'created_at'      => $row['created_at'],
        ];
    }
}
