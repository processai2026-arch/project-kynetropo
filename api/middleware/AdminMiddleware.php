<?php
declare(strict_types=1);

/**
 * AdminMiddleware — ensures the authenticated user has user_type = 'admin'.
 * Must be run AFTER AuthMiddleware has already attached $request->user.
 */
class AdminMiddleware
{
    private const STAFF_ROLES = ['owner', 'accountant', 'store_keeper', 'hr', 'sales'];

    /** ERP_WEB_USERS from .env, lower-cased; null until first read. */
    private static ?array $erpWebUsers = null;

    public static function handle(Request $request, string $guard = 'admin'): void
    {
        if (($request->user['user_type'] ?? '') !== 'admin') {
            self::auditDenied($request, $guard, 'not_admin');
            Response::error('Admin access required', 403);
        }

        $staffRole = self::staffRole($request);

        // An app-only account has the Sales app and nothing else (leads,
        // follow-ups, meetings… and the company's money, which the app shows).
        // The rest of the ERP (clients, projects, AMC, bugs, hiring, users,
        // settings) is refused.
        if (self::appOnly($request->user ?? []) && !self::salesAppAllows($request->method(), $request->path())) {
            self::auditDenied($request, $guard, 'app_only');
            Response::error('This account can use the Sales app only', 403);
        }

        $allowedRoles = self::rolesFromGuard($guard);
        if (empty($allowedRoles)) {
            return;
        }

        if (!$staffRole || !in_array($staffRole, $allowedRoles, true)) {
            self::auditDenied($request, $guard, $staffRole ?: 'missing_role');
            Response::error('Admin role not permitted. Required: ' . implode(', ', $allowedRoles), 403);
        }
    }

    /**
     * Does this account get only the app, not the web ERP?
     *
     * Role "sales" always does. Beyond that, ERP_WEB_USERS in .env (comma-
     * separated emails) names the accounts that keep the web ERP; when it is
     * set, every other account is app-only too, whatever its role. Left empty,
     * only the "sales" rule applies.
     */
    public static function appOnly(array $user): bool
    {
        if (self::normalizeStaffRole($user['staff_role'] ?? null) === 'sales') {
            return true;
        }
        $allowed = self::erpWebUsers();
        if ($allowed === []) {
            return false;
        }
        return !in_array(strtolower(trim((string)($user['email'] ?? ''))), $allowed, true);
    }

    private static function erpWebUsers(): array
    {
        if (self::$erpWebUsers === null) {
            $raw = '';
            $path = dirname(__DIR__, 2) . '/.env';
            if (!defined('KYNETROPO_QA') && is_file($path)) {
                foreach (file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
                    if (str_starts_with(trim($line), 'ERP_WEB_USERS=')) {
                        $raw = trim(explode('=', $line, 2)[1], " \t\"'");
                    }
                }
            }
            self::$erpWebUsers = array_values(array_filter(array_map(
                fn(string $e): string => strtolower(trim($e)),
                explode(',', $raw)
            )));
        }
        return self::$erpWebUsers;
    }

    /**
     * What the Sales app calls. Anything else is ERP and refused for "sales".
     * Clients, projects and settings are read-only for them: the client and
     * project lists fill pickers (quick add, adding an expense or a payment),
     * and settings carry the company's name and logo for quotations.
     */
    public static function salesAppAllows(string $method, string $path): bool
    {
        if (preg_match('#^/admin/(sales|sales-ai|push|notifications)(/|$)#', $path)) {
            return true;
        }
        if (preg_match('#^/admin/ops/finance/#', $path)) {
            return true;
        }
        $read = $method === 'GET' || $method === 'HEAD';
        return $read && preg_match('#^/admin/(ops/clients|ops/projects)(/\d+)?$|^/admin/settings$#', $path) === 1;
    }

    public static function validStaffRoles(): array
    {
        return self::STAFF_ROLES;
    }

    public static function normalizeStaffRole(mixed $role): ?string
    {
        $role = strtolower(trim((string)$role));
        if ($role === '') {
            return null;
        }

        return in_array($role, self::STAFF_ROLES, true) ? $role : null;
    }

    private static function rolesFromGuard(string $guard): array
    {
        if (!str_contains($guard, ':')) {
            return [];
        }

        [, $roles] = explode(':', $guard, 2);
        return array_values(array_filter(array_map(
            fn(string $role): ?string => self::normalizeStaffRole($role),
            explode(',', $roles)
        )));
    }

    private static function staffRole(Request $request): ?string
    {
        $role = self::normalizeStaffRole($request->user['staff_role'] ?? null);
        if ($role !== null) {
            return $role;
        }

        // Existing admin accounts predate staff_role; treat them as owner until assigned.
        return ($request->user['user_type'] ?? '') === 'admin' ? 'owner' : null;
    }

    private static function auditDenied(Request $request, string $guard, string $reason): void
    {
        try {
            Database::execute(
                'INSERT INTO audit_log (user_id, action, table_name, old_value, new_value, ip_address, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, NOW())',
                [
                    isset($request->user['user_id']) ? (int)$request->user['user_id'] : null,
                    'permission_denied',
                    'auth',
                    json_encode(['guard' => $guard]),
                    json_encode(['reason' => $reason, 'path' => $request->path()]),
                    $request->ip(),
                ]
            );
        } catch (Throwable $e) {
            error_log('Permission denial audit failed: ' . $e->getMessage());
        }
    }
}
