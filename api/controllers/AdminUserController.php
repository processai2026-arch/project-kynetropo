<?php
declare(strict_types=1);

/**
 * Admin User Controller
 * GET    /admin/users              — List all users (paginated, searchable)
 * GET    /admin/users/{id}/stats  — Per-status order breakdown for one user
 * POST   /admin/users              — Create a dealer/customer as admin
 * PUT    /admin/users/{id}         — Update any user's profile
 * PUT    /admin/users/{id}/status  — Activate / deactivate a user
 * DELETE /admin/users/{id}         — Soft-deactivate a user (preserves order history)
 *
 * Customer-master + retention-intelligence additions (database/105_create_customers_extra.sql):
 * GET    /admin/users/{id}/detail        — Full customer master incl. address/last order/health
 * POST   /admin/users/{id}/reset-password — Admin-initiated reset; generates + emails a new credential
 * GET    /admin/customers/health          — Tenant-scoped retention dashboard (segments, at-risk, high-value)
 * POST   /admin/users/{id}/recompute-health — Recompute one customer's health score on demand
 */
class AdminUserController
{
    /** Current tenant's company name from settings, with a neutral fallback. */
    private static function companyName(): string
    {
        try {
            $row = Database::fetch(
                "SELECT setting_value FROM settings WHERE tenant_id = ? AND setting_key = 'company_name' LIMIT 1",
                [Database::tenantId()]
            );
            if (!empty($row['setting_value'])) {
                return $row['setting_value'];
            }
        } catch (\Throwable $e) {
            // fall through to default
        }
        return 'Your Company';
    }

    /** Current tenant's company support email from settings, with a neutral fallback. */
    private static function companyEmail(): string
    {
        try {
            $row = Database::fetch(
                "SELECT setting_value FROM settings WHERE tenant_id = ? AND setting_key = 'company_email' LIMIT 1",
                [Database::tenantId()]
            );
            if (!empty($row['setting_value'])) {
                return $row['setting_value'];
            }
        } catch (\Throwable $e) {
            // fall through to default
        }
        return 'noreply@kynetropo.com';
    }

    // ─── GET /admin/users ────────────────────────────────────────────────────

    public function index(Request $request): void
    {
        $page = max(1, (int) $request->query('page', 1));
        $limit = min(100, max(1, (int) $request->query('limit', 500)));

        $where = ['u.tenant_id = ?'];
        $params = [Database::tenantId()];

        // Filter by user_type
        $userType = $request->query('user_type');
        if ($userType && in_array($userType, ['customer', 'dealer', 'admin'], true)) {
            $where[] = 'u.user_type = ?';
            $params[] = $userType;
        }

        // Filter by is_active
        $isActive = $request->query('is_active');
        if ($isActive !== null && $isActive !== '') {
            $where[] = 'u.is_active = ?';
            $params[] = $isActive === 'false' ? 0 : 1;
        }

        $staffRole = $request->query('staff_role');
        if ($staffRole !== null && $staffRole !== '' && User::hasStaffRoleColumn()) {
            $staffRole = AdminMiddleware::normalizeStaffRole($staffRole);
            if ($staffRole === null) {
                Response::error('Invalid staff_role', 422);
            }
            $where[] = 'u.staff_role = ?';
            $params[] = $staffRole;
        }

        // Search name / email / phone
        $search = $request->query('search');
        if ($search && trim($search) !== '') {
            $like = '%' . trim($search) . '%';
            $where[] = '(u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)';
            $params[] = $like;
            $params[] = $like;
            $params[] = $like;
        }

        // Sort
        $allowedSort = ['created_at' => 'u.created_at', 'name' => 'u.name'];
        $sortField = $allowedSort[$request->query('sort', 'created_at')] ?? 'u.created_at';
        $sortDir = strtoupper($request->query('order', 'desc')) === 'ASC' ? 'ASC' : 'DESC';

        $whereClause = implode(' AND ', $where);
        $total = Database::count("SELECT COUNT(*) AS cnt FROM users u WHERE $whereClause", $params);
        $offset = ($page - 1) * $limit;
        $staffRoleSelect = User::hasStaffRoleColumn() ? 'u.staff_role,' : 'NULL AS staff_role,';
        $hasHealth = Database::tableExists('customer_health_scores');
        $healthSelect = $hasHealth
            ? 'chs.health_score, chs.segment, chs.is_at_risk, chs.is_high_value'
            : 'NULL AS health_score, NULL AS segment, NULL AS is_at_risk, NULL AS is_high_value';
        $healthJoin = $hasHealth
            ? 'LEFT JOIN customer_health_scores chs ON chs.customer_id = u.user_id AND chs.tenant_id = u.tenant_id'
            : '';

        $rows = Database::fetchAll(
            "SELECT u.user_id, u.name, u.email, u.phone, u.user_type,
                    $staffRoleSelect
                    u.company_name, u.address, u.city, u.state, u.pincode,
                    u.udyam_number, u.gst_number, u.is_active, u.created_at,
                    $healthSelect
             FROM users u
             $healthJoin
             WHERE $whereClause
             ORDER BY $sortField $sortDir
             LIMIT ? OFFSET ?",
            [...$params, $limit, $offset]
        );

        foreach ($rows as &$r) {
            $r['is_active'] = (bool) $r['is_active'];
            $r['health_score'] = $r['health_score'] !== null ? (float) $r['health_score'] : null;
            $r['is_at_risk'] = $r['is_at_risk'] !== null ? (bool) $r['is_at_risk'] : false;
            $r['is_high_value'] = $r['is_high_value'] !== null ? (bool) $r['is_high_value'] : false;
        }

        Response::paginated($rows, [
            'page' => $page,
            'limit' => $limit,
            'total' => $total,
            'total_pages' => (int) ceil($total / $limit),
        ]);
    }

    // ─── POST /admin/users ───────────────────────────────────────────────────

    public function store(Request $request): void
    {
        Validator::make($request->only(['name', 'phone', 'password', 'user_type']), [
            'user_type' => 'required|in:customer,dealer',
            'name' => 'required|string|min:2|max:100',
            'phone' => 'required|phone',
            'password' => 'required|min:6|max:72',
        ])->validate();

        $phone = preg_replace('/\D/', '', (string) $request->input('phone'));
        $rawEmail = trim((string) ($request->input('email') ?? ''));
        $hasEmail = $rawEmail !== '';
        $email = $hasEmail ? $rawEmail : $phone . '@noemail.kynetropo.local';

        $name = (string) $request->input('name');
        $rawPassword = (string) $request->input('password');
        $userType = (string) $request->input('user_type');
        $companyName = (string) ($request->input('company_name') ?? '');
        $slug = TenantContext::row()['slug'] ?? '';
        $portalUrl = 'https://customer.app.kynetropo.com/?store=' . rawurlencode($slug);

        try {
            $userId = User::create([
                'name' => $name,
                'email' => $email,
                'phone' => $phone,
                'user_type' => $userType,
                'company_name' => $request->input('company_name'),
                'address' => $request->input('address'),
                'city' => $request->input('city'),
                'state' => $request->input('state'),
                'pincode' => $request->input('pincode'),
                'gst_number' => $request->input('gst_number'),
                'udyam_number' => $request->input('udyam_number'),
                'password' => $rawPassword,
            ]);
        } catch (AppException $e) {
            Response::error($e->getMessage(), $e->getCode());
        }

        $user = User::findById($userId);

        // ── Send credential emails ──────────────────────────────────────────
        $tenantCompanyName = self::companyName();
        $adminEmail = $request->user['email'] ?? self::companyEmail();
        $displayType = ucfirst($userType);
        $headers = "MIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\nFrom: " . $tenantCompanyName . " <" . self::companyEmail() . ">\r\n";

        // Email to the new user (only when a real email was provided). Route through the
        // config-driven SMTP Mailer (no-ops + logs if SMTP unset) — same transport the rest
        // of the app uses — and report email_sent based on ACTUAL delivery, not just presence.
        $emailSent = false;
        if ($hasEmail) {
            $dealerSubject = "Welcome to {$tenantCompanyName} – Your Login Credentials";
            $dealerBody = $userType === 'customer'
                ? self::credentialEmailBody($name, $phone, $rawPassword, $companyName, $displayType, false, $tenantCompanyName, $tenantCompanyName, $portalUrl, $rawEmail)
                : self::credentialEmailBody($name, $phone, $rawPassword, $companyName, $displayType, false, $tenantCompanyName);
            $emailSent = Mailer::send($rawEmail, $dealerSubject, $dealerBody);
        }

        // Notification copy to admin
        $adminSubject = "New {$displayType} Added – {$name}";
        $adminBody = self::credentialEmailBody($name, $phone, $rawPassword, $companyName, $displayType, true, $tenantCompanyName);
        Mailer::send($adminEmail, $adminSubject, $adminBody);

        Response::success(
            array_merge(User::sanitizeForResponse($user), ['email_sent' => $emailSent]),
            'User created successfully',
            201
        );
    }

    private static function credentialEmailBody(
        string $name,
        string $phone,
        string $password,
        string $companyName,
        string $userType,
        bool $isAdminCopy,
        ?string $tenantCompanyName = null,
        ?string $storeName = null,
        ?string $portalUrl = null,
        ?string $loginEmail = null
    ): string {
        $tenantCompanyName = $tenantCompanyName ?: self::companyName();
        $title = $isAdminCopy ? "New {$userType} Account Created" : "Welcome to {$tenantCompanyName}";
        $intro = $isAdminCopy
            ? "A new {$userType} account has been created. Here are the details:"
            : "Your {$userType} account on the {$tenantCompanyName} platform is ready. Use the credentials below to log in to the mobile app.";
        $company = $companyName ? "<tr><td style='padding:6px 0;color:#6b7280;'>Business Name</td><td style='padding:6px 0;font-weight:600;'>" . htmlspecialchars($companyName) . "</td></tr>" : '';
        $store = $storeName ? "<tr><td style='padding:6px 0;color:#6b7280;'>Store</td><td style='padding:6px 0;font-weight:600;'>" . htmlspecialchars($storeName) . "</td></tr>" : '';
        $portal = $portalUrl ? "<tr><td style='padding:6px 0;color:#6b7280;'>Customer Portal</td><td style='padding:6px 0;font-weight:600;'><a href='" . htmlspecialchars($portalUrl) . "'>" . htmlspecialchars($portalUrl) . "</a></td></tr>" : '';
        $emailLogin = $loginEmail ? "<tr><td style='padding:6px 0;color:#6b7280;'>Login (Email)</td><td style='padding:6px 0;font-weight:600;font-family:monospace;'>" . htmlspecialchars($loginEmail) . "</td></tr>" : '';

        return <<<HTML
        <!DOCTYPE html>
        <html>
        <body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,sans-serif;">
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 0;">
            <tr><td align="center">
              <table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);">
                <tr>
                  <td style="background:#2ea0da;padding:28px 36px;">
                    <h1 style="margin:0;color:#ffffff;font-size:22px;">{$tenantCompanyName}</h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding:32px 36px;">
                    <h2 style="margin:0 0 8px;color:#111827;font-size:18px;">{$title}</h2>
                    <p style="margin:0 0 24px;color:#4b5563;font-size:14px;line-height:1.6;">{$intro}</p>
                    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border-radius:8px;padding:16px 20px;font-size:14px;">
                      <tr><td style="padding:6px 0;color:#6b7280;">Name</td><td style="padding:6px 0;font-weight:600;">{$name}</td></tr>
                      {$company}
                      {$store}
                      {$portal}
                      {$emailLogin}
                      <tr><td style="padding:6px 0;color:#6b7280;">Login (Phone)</td><td style="padding:6px 0;font-weight:600;font-family:monospace;">{$phone}</td></tr>
                      <tr><td style="padding:6px 0;color:#6b7280;">Password</td><td style="padding:6px 0;font-weight:600;font-family:monospace;">{$password}</td></tr>
                    </table>
                    <p style="margin:20px 0 0;color:#6b7280;font-size:12px;">Please change your password after first login. Do not share these credentials.</p>
                  </td>
                </tr>
                <tr>
                  <td style="background:#f9fafb;padding:16px 36px;border-top:1px solid #e5e7eb;">
                    <p style="margin:0;color:#9ca3af;font-size:12px;">© {$tenantCompanyName} · This is an automated message, please do not reply.</p>
                  </td>
                </tr>
              </table>
            </td></tr>
          </table>
        </body>
        </html>
HTML;
    }

    // ─── PUT /admin/users/{id} ───────────────────────────────────────────────

    public function update(Request $request): void
    {
        $userId = (int) $request->param('id');
        if ($userId <= 0) {
            Response::error('Invalid user ID', 400);
        }

        $staffRoleSelect = User::hasStaffRoleColumn() ? ', staff_role' : '';
        $existing = Database::fetch("SELECT user_id, user_type{$staffRoleSelect} FROM users WHERE user_id = ? AND tenant_id = ? LIMIT 1", [$userId, Database::tenantId()]);
        if (!$existing) {
            Response::error('User not found', 404);
        }

        $newPassword = trim((string) ($request->input('new_password') ?? ''));
        $input = $request->only(['name', 'email', 'phone', 'company_name', 'address', 'city', 'state', 'pincode', 'gst_number', 'udyam_number', 'staff_role']);

        if (empty($input) && $newPassword === '') {
            Response::error('Provide at least one field to update', 400);
        }

        if (array_key_exists('staff_role', $input)) {
            if (!User::hasStaffRoleColumn()) {
                Response::error('staff_role migration has not been applied', 500);
            }
            if (($existing['user_type'] ?? '') !== 'admin') {
                Response::error('staff_role only applies to admin users', 422);
            }

            $normalizedRole = AdminMiddleware::normalizeStaffRole($input['staff_role']);
            if ($normalizedRole === null) {
                Response::error('staff_role must be one of: ' . implode(', ', AdminMiddleware::validStaffRoles()), 422);
            }
            $input['staff_role'] = $normalizedRole;
        }

        if (!empty($input)) {
            Validator::make($input, [
                'name' => 'string|min:2|max:100',
                'email' => 'email|max:100',
                'phone' => 'phone',
                'company_name' => 'string|max:150',
                'address' => 'string|max:500',
                'city' => 'string|max:50',
                'state' => 'string|max:50',
                'pincode' => 'string|max:10',
                'gst_number' => 'gst',
                'udyam_number' => 'string|max:50',
                'staff_role' => 'string|in:owner,accountant,store_keeper,hr,sales',
            ])->validate();

            if (isset($input['email']) && User::existsByEmailExcluding($input['email'], $userId)) {
                Response::error('Email already in use by another user', 409);
            }
            if (isset($input['phone']) && User::existsByPhoneExcluding($input['phone'], $userId)) {
                Response::error('Phone number already in use by another user', 409);
            }

            try {
                $beforeStaffRole = $existing['staff_role'] ?? null;
                User::update($userId, $input);
                if (array_key_exists('staff_role', $input) && $beforeStaffRole !== $input['staff_role']) {
                    $this->auditStaffRoleChange(
                        (int)($request->user['user_id'] ?? 0),
                        $userId,
                        $beforeStaffRole,
                        $input['staff_role'],
                        $request->ip()
                    );
                }
            } catch (AppException $e) {
                Response::error($e->getMessage(), $e->getCode());
            }
        }

        // Handle password change
        if ($newPassword !== '') {
            if (strlen($newPassword) < 6) {
                Response::error('New password must be at least 6 characters', 422);
            }
            User::updatePassword($userId, $newPassword);

            // Notify admin of password change
            $updated = User::findById($userId);
            $tenantCompanyName = self::companyName();
            $adminEmail = $request->user['email'] ?? self::companyEmail();
            $dealerName = $updated['name'] ?? 'Dealer';
            $dealerPhone = $updated['phone'] ?? '';
            $dealerEmail = $updated['email'] ?? '';
            $hasRealEmail = !str_ends_with($dealerEmail, '@noemail.kynetropo.local');
            $headers = "MIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\nFrom: " . $tenantCompanyName . " <" . self::companyEmail() . ">\r\n";

            // Notify the user if they have a real email (via the SMTP Mailer)
            if ($hasRealEmail) {
                $body = self::passwordChangedEmailBody($dealerName, $dealerPhone, $newPassword, false, $tenantCompanyName);
                Mailer::send($dealerEmail, "Your {$tenantCompanyName} Login Password Has Been Changed", $body);
            }

            // Always notify admin
            $adminBody = self::passwordChangedEmailBody($dealerName, $dealerPhone, $newPassword, true, $tenantCompanyName);
            Mailer::send($adminEmail, "Password Changed – {$dealerName}", $adminBody);
        }

        Response::success(User::sanitizeForResponse(User::findById($userId)), 'User updated successfully');
    }

    private function auditStaffRoleChange(int $actorId, int $targetUserId, ?string $before, string $after, string $ip): void
    {
        try {
            Database::insertTenant('audit_log', [
                'user_id'    => $actorId ?: null,
                'action'     => 'staff_role_changed',
                'table_name' => 'users',
                'record_id'  => $targetUserId,
                'old_value'  => json_encode(['staff_role' => $before]),
                'new_value'  => json_encode(['staff_role' => $after]),
                'ip_address' => $ip,
                'created_at' => date('Y-m-d H:i:s'),
            ]);
        } catch (Throwable $e) {
            error_log('Staff role audit failed: ' . $e->getMessage());
        }
    }

    private static function passwordChangedEmailBody(
        string $name,
        string $phone,
        string $newPassword,
        bool $isAdminCopy,
        ?string $tenantCompanyName = null
    ): string {
        $tenantCompanyName = $tenantCompanyName ?: self::companyName();
        $title = $isAdminCopy ? "Dealer Password Changed" : "Your Password Has Been Updated";
        $intro = $isAdminCopy
            ? "An admin has changed the login password for the following dealer:"
            : "Your login password on the {$tenantCompanyName} platform has been updated by an admin. Use the new credentials below.";

        return <<<HTML
        <!DOCTYPE html>
        <html>
        <body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,sans-serif;">
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 0;">
            <tr><td align="center">
              <table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);">
                <tr>
                  <td style="background:#2ea0da;padding:28px 36px;">
                    <h1 style="margin:0;color:#ffffff;font-size:22px;">{$tenantCompanyName}</h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding:32px 36px;">
                    <h2 style="margin:0 0 8px;color:#111827;font-size:18px;">{$title}</h2>
                    <p style="margin:0 0 24px;color:#4b5563;font-size:14px;line-height:1.6;">{$intro}</p>
                    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border-radius:8px;padding:16px 20px;font-size:14px;">
                      <tr><td style="padding:6px 0;color:#6b7280;">Name</td><td style="padding:6px 0;font-weight:600;">{$name}</td></tr>
                      <tr><td style="padding:6px 0;color:#6b7280;">Login (Phone)</td><td style="padding:6px 0;font-weight:600;font-family:monospace;">{$phone}</td></tr>
                      <tr><td style="padding:6px 0;color:#6b7280;">New Password</td><td style="padding:6px 0;font-weight:600;font-family:monospace;">{$newPassword}</td></tr>
                    </table>
                    <p style="margin:20px 0 0;color:#6b7280;font-size:12px;">Please change your password after logging in. Do not share these credentials.</p>
                  </td>
                </tr>
                <tr>
                  <td style="background:#f9fafb;padding:16px 36px;border-top:1px solid #e5e7eb;">
                    <p style="margin:0;color:#9ca3af;font-size:12px;">© {$tenantCompanyName} · This is an automated message, please do not reply.</p>
                  </td>
                </tr>
              </table>
            </td></tr>
          </table>
        </body>
        </html>
HTML;
    }

    // ─── PUT /admin/users/{id}/status ────────────────────────────────────────

    public function updateStatus(Request $request): void
    {
        $userId = (int) $request->param('id');
        if ($userId <= 0) {
            Response::error('Invalid user ID', 400);
        }

        Validator::make($request->only(['is_active']), [
            'is_active' => 'required',
        ])->validate();

        $isActive = filter_var($request->input('is_active'), FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if ($isActive === null) {
            Response::error('is_active must be true or false', 422);
        }

        $user = Database::fetch('SELECT user_id, user_type FROM users WHERE user_id = ? AND tenant_id = ? LIMIT 1', [$userId, Database::tenantId()]);
        if (!$user) {
            Response::error('User not found', 404);
        }
        if ($user['user_type'] === 'admin') {
            Response::error('Cannot deactivate another admin account', 403);
        }

        Database::execute(
            'UPDATE users SET is_active = ?, updated_at = NOW() WHERE user_id = ? AND tenant_id = ?',
            [(int) $isActive, $userId, Database::tenantId()]
        );

        // ── Session revocation on deactivation ──────────────────────────────
        // When a user is deactivated, immediately invalidate all their active
        // sessions so the mobile app cannot silently refresh and stay logged in.
        if (!$isActive) {
            // 1. Delete all refresh tokens → next token refresh returns 401
            // Safe to scope by user_id alone: $userId was already fetched above
            // with "AND tenant_id = ? [Database::tenantId()]" (line 447), so this
            // user is confirmed to belong to the current tenant before we get here.
            Database::execute(
                'DELETE FROM refresh_tokens WHERE user_id = ?',
                [$userId]
            );
        }
        // Note: existing access tokens for this user will be rejected by
        // AuthMiddleware on the very next API call because it re-checks
        // is_active from the DB on every request.
        // ────────────────────────────────────────────────────────────────────

        Response::success(['user_id' => $userId, 'is_active' => $isActive], 'User status updated');
    }

    // ─── DELETE /admin/users/{id} ────────────────────────────────────────────
    // Soft-deactivates the user. Orders and history are preserved.

    public function destroy(Request $request): void
    {
        $userId = (int) $request->param('id');
        if ($userId <= 0) {
            Response::error('Invalid user ID', 400);
        }

        $user = Database::fetch('SELECT user_id, user_type FROM users WHERE user_id = ? AND tenant_id = ? LIMIT 1', [$userId, Database::tenantId()]);
        if (!$user) {
            Response::error('User not found', 404);
        }
        if ($user['user_type'] === 'admin') {
            Response::error('Cannot delete an admin account', 403);
        }

        User::deactivate($userId);

        // Revoke all refresh tokens so the mobile app cannot stay logged in.
        // Safe to scope by user_id alone: $userId was already fetched above with
        // "AND tenant_id = ? [Database::tenantId()]" (line 539), so this user is
        // confirmed to belong to the current tenant before we get here.
        Database::execute(
            'DELETE FROM refresh_tokens WHERE user_id = ?',
            [$userId]
        );

        Response::success(null, 'User deactivated successfully');
    }

    // ─── POST /admin/users/{id}/reset-password ───────────────────────────────
    // Admin-initiated password reset. Generates a new random credential, sets
    // it on the account immediately (the old password stops working), and
    // emails it to the customer via api/helpers/Mailer.php. Always logged to
    // customer_password_resets for support/audit, including delivery outcome.
    public function resetPassword(Request $request): void
    {
        $userId = (int) $request->param('id');
        if ($userId <= 0) {
            Response::error('Invalid user ID', 400);
        }

        $user = Database::fetch(
            'SELECT user_id, name, email, phone, user_type FROM users WHERE user_id = ? AND tenant_id = ? LIMIT 1',
            [$userId, Database::tenantId()]
        );
        if (!$user) {
            Response::error('User not found', 404);
        }

        $hasRealEmail = !empty($user['email']) && !str_ends_with((string)$user['email'], '@noemail.kynetropo.local');
        if (!$hasRealEmail) {
            Response::error('This customer has no email on file — add one before resetting the password', 422);
        }

        // Cryptographically random, readable temporary password (10 hex bytes -> 20 chars
        // is overkill for typing; use 6 random bytes -> 12 hex chars, mixed with a prefix).
        $newPassword = 'Tmp' . strtoupper(bin2hex(random_bytes(4)));

        User::updatePassword($userId, $newPassword);

        $tenantCompanyName = self::companyName();
        $title = "Your {$tenantCompanyName} Password Has Been Reset";
        $body = "<p>An administrator reset the password for your account.</p>"
            . "<table cellpadding=\"0\" cellspacing=\"0\" style=\"background:#f9fafb;border-radius:8px;padding:14px 18px;font-size:14px;margin:16px 0;\">"
            . "<tr><td style=\"padding:4px 12px 4px 0;color:#6b7280;\">Login (Phone)</td><td style=\"font-weight:600;font-family:monospace;\">" . htmlspecialchars((string)$user['phone']) . "</td></tr>"
            . "<tr><td style=\"padding:4px 12px 4px 0;color:#6b7280;\">New Password</td><td style=\"font-weight:600;font-family:monospace;\">" . htmlspecialchars($newPassword) . "</td></tr>"
            . "</table>"
            . "<p style=\"color:#6b7280;font-size:12px;\">Please change this password after logging in. If you did not expect this, contact support immediately.</p>";

        $emailSent = Mailer::send($user['email'], $title, Mailer::layout($title, $body));

        try {
            Database::insertTenant('customer_password_resets', [
                'user_id'         => $userId,
                'reset_by'        => (int) ($request->user['user_id'] ?? 0) ?: null,
                'email_sent'      => $emailSent ? 1 : 0,
                'delivery_method' => 'email',
                'ip_address'      => $request->ip(),
                'created_at'      => date('Y-m-d H:i:s'),
            ]);
        } catch (Throwable $e) {
            error_log('Customer password reset audit failed: ' . $e->getMessage());
        }

        // Revoke existing sessions so the old password can't keep a stale
        // refresh token alive after the credential changed.
        Database::execute('DELETE FROM refresh_tokens WHERE user_id = ?', [$userId]);

        if (!$emailSent) {
            // Password WAS reset (the account is now secured); email delivery is a
            // secondary concern. Tell the admin the truth so they can hand the
            // password to the customer manually instead of believing mail went out.
            Response::success([
                'user_id'     => $userId,
                'email_sent'  => false,
                'new_password'=> $newPassword,
            ], 'Password reset, but the email could not be delivered (SMTP not configured or send failed) — share the password shown below with the customer manually', 200);
            return;
        }

        Response::success([
            'user_id'    => $userId,
            'email_sent' => true,
        ], "Password reset and emailed to {$user['email']}");
    }

    /**
     * Get all pending users
     * GET /admin/users/pending
     */
    public function pending(Request $request): void
    {
        try {
            $db = Database::getInstance();

            $query = "
                SELECT
                    user_id,
                    name,
                    email,
                    phone,
                    user_type,
                    company_name,
                    address,
                    city,
                    state,
                    pincode,
                    gst_number,
                    udyam_number,
                    approval_status,
                    created_at
                FROM users
                WHERE tenant_id = ? AND approval_status = 'pending'
                ORDER BY created_at DESC
            ";

            $stmt = $db->prepare($query);
            $stmt->execute([Database::tenantId()]);
            $pendingUsers = $stmt->fetchAll(PDO::FETCH_ASSOC);

            Response::success([
                'users' => $pendingUsers,
                'count' => count($pendingUsers)
            ]);

        } catch (Exception $e) {
            error_log('Error fetching pending users: ' . $e->getMessage());
            Response::error('Failed to fetch pending users', 500);
        }
    }
    /**
     * Approve a user
     * POST /admin/users/{id}/approve
     */
    public function approve(Request $request): void
    {
        try {
            $id = (int) $request->param('id');
            $adminUser = $request->user ?? [];
            $adminId = $adminUser['user_id'] ?? 0;

            $db = Database::getInstance();

            // Get user details
            $userQuery = "SELECT user_id, name, email, approval_status FROM users WHERE user_id = ? AND tenant_id = ?";
            $userStmt = $db->prepare($userQuery);
            $userStmt->execute([$id, Database::tenantId()]);
            $user = $userStmt->fetch(PDO::FETCH_ASSOC);

            if (!$user) {
                Response::error('User not found', 404);
            }

            if ($user['approval_status'] === 'approved') {
                Response::error('User is already approved', 400);
            }

            // Update user status
            $updateQuery = "
                UPDATE users
                SET
                    approval_status = 'approved',
                    is_active = true,
                    approved_at = NOW(),
                    approved_by = ?
                WHERE user_id = ? AND tenant_id = ?
            ";

            $updateStmt = $db->prepare($updateQuery);
            $success = $updateStmt->execute([$adminId, $id, Database::tenantId()]);

            if (!$success) {
                Response::error('Failed to approve user', 500);
            }

            // Send approval email
            require_once ROOT_PATH . '/controllers/AuthController.php';
            $authController = new AuthController();
            $authController->sendApprovalEmail($user['email'], $user['name']);

            Response::success([
                'message' => 'User approved successfully',
                'user_id' => $id
            ]);

        } catch (Exception $e) {
            error_log('Error approving user: ' . $e->getMessage());
            Response::error('Failed to approve user', 500);
        }
    }
    /**
     * Reject a user
     * POST /admin/users/{id}/reject
     */
    public function reject(Request $request): void
    {
        try {
            $id = (int) $request->param('id');
            $reason = trim((string) $request->input('reason', 'No reason provided'));

            if (empty($reason)) {
                Response::error('Rejection reason is required', 400);
            }

            $db = Database::getInstance();

            // Get user details
            $userQuery = "SELECT user_id, name, email, approval_status FROM users WHERE user_id = ? AND tenant_id = ?";
            $userStmt = $db->prepare($userQuery);
            $userStmt->execute([$id, Database::tenantId()]);
            $user = $userStmt->fetch(PDO::FETCH_ASSOC);

            if (!$user) {
                Response::error('User not found', 404);
            }

            if ($user['approval_status'] === 'rejected') {
                Response::error('User is already rejected', 400);
            }

            // Update user status
            $updateQuery = "
                UPDATE users
                SET
                    approval_status = 'rejected',
                    is_active = false,
                    rejection_reason = ?
                WHERE user_id = ? AND tenant_id = ?
            ";

            $updateStmt = $db->prepare($updateQuery);
            $success = $updateStmt->execute([$reason, $id, Database::tenantId()]);

            if (!$success) {
                Response::error('Failed to reject user', 500);
            }

            // Send rejection email
            require_once ROOT_PATH . '/controllers/AuthController.php';
            $authController = new AuthController();
            $authController->sendRejectionEmail($user['email'], $user['name'], $reason);

            Response::success([
                'message' => 'User rejected successfully',
                'user_id' => $id
            ]);

        } catch (Exception $e) {
            error_log('Error rejecting user: ' . $e->getMessage());
            Response::error('Failed to reject user', 500);
        }
    }
}
