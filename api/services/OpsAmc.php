<?php
declare(strict_types=1);

/**
 * AMC rules, shared by the AMC page and the project form.
 *
 * An AMC record is one contract, tracked a year at a time: start_date to
 * renewal_date is the current year, and contract_start is when the contract
 * began. term_paid says whether the current year is paid for (or is the free
 * first year). The next payment is due on renewal_date when it is, and from
 * start_date when it is not.
 *
 * The plan is asked as one of three:
 *   second_year  AMC from the 2nd year: the first year is free.
 *   first_year   AMC from the 1st year: charged from the start; paid or not.
 *   none         No AMC.
 *
 * Each answer carries a reason (kept on the project, since "no AMC" has no AMC
 * row), and an AMC can include storage: the GB the base price covers, and the
 * price of each extra block a year (20 GB in ₹4,000; every 10 GB more, ₹500).
 *
 * It can also be priced by users, per category: ERP with 5 users in the base and
 * ₹500 for each user more; Web APK with 10 in the base and ₹500 for each 5 more.
 * The users there are now, and the storage used now, are kept on the AMC, and
 * `amount` — the yearly price Finance, the dashboard and the renewals read — is
 * the base price plus what they add. base_amount keeps the base.
 *
 * The first-year answers stay editable until the contract renews. Paying,
 * unpaying or repricing a first year changes its AMC payment in Finance to
 * match, so Finance always shows what the AMC says. AMC payments never touch
 * a project's received amount or balance.
 *
 * Each AMC payment knows its AMC and the year it paid (amc_id, amc_from,
 * amc_to), and a collected one keeps the AMC as it was just before
 * (amc_prev), so the latest collection can be reverted exactly.
 */
final class OpsAmc
{
    public const MODES = ['cash', 'bank_transfer', 'upi', 'cheque', 'other'];
    public const PLANS = ['second_year', 'first_year', 'none'];

    public const SELECT = "SELECT a.*, c.name AS client_name, c.company AS client_company, c.client_code, c.phone AS client_phone,
                                  p.name AS project_name,
                                  p.project_code, p.amc_reason, pay.payment_date AS paid_on,
                                  IF(a.term_paid, a.renewal_date, a.start_date) AS due_date,
                                  DATEDIFF(IF(a.term_paid, a.renewal_date, a.start_date), CURDATE()) AS days_until_due
                             FROM ops_amc_records a
                             JOIN ops_clients  c ON c.id = a.client_id  AND c.tenant_id = a.tenant_id
                             JOIN ops_projects p ON p.id = a.project_id AND p.tenant_id = a.tenant_id
                             LEFT JOIN ops_payments pay ON pay.id = a.payment_id AND pay.tenant_id = a.tenant_id";

    /**
     * Checks an AMC answer and fills in its defaults. Throws a 422 for a bad
     * one, so a form can be checked before anything is saved.
     *
     * $in: plan (or first_year_free), amount, start_date, renewal_date,
     *      first_year_paid, payment_date, payment_mode, notes, reason,
     *      storage_gb, storage_step_gb, storage_step_price.
     * A reason left out is left as it is (null here).
     * $current: the record being edited, for the values left out.
     */
    public static function normalise(array $in, ?array $current = null): array
    {
        $plan = $in['plan'] ?? null;
        if ($plan === null && array_key_exists('first_year_free', $in)) $plan = !empty($in['first_year_free']) ? 'second_year' : 'first_year';
        if ($plan === null && $current) $plan = (int)$current['first_year_free'] === 1 ? 'second_year' : 'first_year';
        if (!in_array($plan, self::PLANS, true)) Response::error('Choose the AMC: from the 2nd year, from the 1st year, or no AMC', 422);
        $reason = array_key_exists('reason', $in) ? mb_substr(trim((string)$in['reason']), 0, 300) : null;
        if ($plan === 'none') return ['plan' => 'none', 'reason' => $reason];

        // `amount` from a form is the BASE price; the yearly price is worked out below.
        $base = isset($in['amount']) && $in['amount'] !== '' ? (float)$in['amount'] : self::baseOf($current);
        if ($base <= 0) Response::error('Enter the AMC base price per year', 422);

        $start   = self::date($in['start_date'] ?? null) ?? ($current['start_date'] ?? date('Y-m-d'));
        $renewal = self::date($in['renewal_date'] ?? null) ?? ($current && !self::date($in['start_date'] ?? null) ? $current['renewal_date'] : self::yearAfter($start));
        if ($renewal <= $start) Response::error('The AMC renewal date must be after its start date', 422);

        $paid = $plan === 'first_year' && (array_key_exists('first_year_paid', $in)
            ? !empty($in['first_year_paid'])
            : ($current ? (int)$current['first_year_free'] === 0 && (int)$current['term_paid'] === 1 : false));

        $storage = self::storage($in, $current);
        $users   = self::userPlans($in, $current);
        $used    = self::storageUsed($in, $current);
        $priced  = ['base_amount' => $base, 'user_plans' => $users, 'storage_used_gb' => $used] + $storage;

        return [
            'plan'         => $plan,
            'free'         => $plan === 'second_year',
            'paid'         => $paid,
            'amount'       => self::price($priced),
            'base_amount'  => $base,
            'user_plans'   => $users,
            'storage_used_gb' => $used,
            'start_date'   => $start,
            'renewal_date' => $renewal,
            'payment_date' => self::date($in['payment_date'] ?? null) ?? ($current['paid_on'] ?? null) ?? date('Y-m-d'),
            'payment_mode' => in_array($in['payment_mode'] ?? '', self::MODES, true) ? $in['payment_mode'] : (($current['payment_mode'] ?? '') ?: 'bank_transfer'),
            'notes'        => array_key_exists('notes', $in) ? trim((string)$in['notes']) : ($current['notes'] ?? ''),
            'reason'       => $reason,
        ] + $storage;
    }

    /** A saved AMC's base price: older rows have none, and their amount was the base. */
    public static function baseOf(?array $row): float
    {
        if (!$row) return 0.0;
        return isset($row['base_amount']) && $row['base_amount'] !== null ? (float)$row['base_amount'] : (float)$row['amount'];
    }

    /**
     * The yearly price: the base, plus each extra block of users started in
     * every category, plus each extra block of storage started.
     * $amc: base_amount, user_plans, storage_gb, storage_step_gb, storage_step_price, storage_used_gb.
     */
    public static function price(array $amc): float
    {
        $total = (float)$amc['base_amount'];
        foreach ($amc['user_plans'] ?? [] as $u) {
            $total += self::blocks((float)$u['users'], (float)$u['included'], (float)$u['step']) * (float)$u['price'];
        }
        if (!empty($amc['storage_gb']) && !empty($amc['storage_step_gb']) && $amc['storage_used_gb'] !== null) {
            $total += self::blocks((float)$amc['storage_used_gb'], (float)$amc['storage_gb'], (float)$amc['storage_step_gb'])
                * (float)$amc['storage_step_price'];
        }
        return round($total, 2);
    }

    /** Extra blocks started: 7 users with 5 included, 1 a block -> 2; with 5 a block -> 1. */
    private static function blocks(float $now, float $included, float $step): int
    {
        if ($step <= 0 || $now <= $included) return 0;
        return (int)ceil(($now - $included) / $step - 1e-9);
    }

    /**
     * The user plans: per category, users in the base, users per extra block,
     * the block's price a year, and the users now. Left out, they stay as saved.
     */
    private static function userPlans(array $in, ?array $current): array
    {
        if (!array_key_exists('user_plans', $in)) return self::decodePlans($current['user_plans'] ?? null);
        $plans = [];
        $seen  = [];
        foreach ((array)($in['user_plans'] ?? []) as $u) {
            if (!is_array($u)) continue;
            $category = mb_substr(trim((string)($u['category'] ?? '')), 0, 60);
            if ($category === '') Response::error('Name each user category — ERP, Web APK…', 422);
            $key = mb_strtolower($category);
            if (isset($seen[$key])) Response::error("$category is listed twice", 422);
            $seen[$key] = true;
            $included = (int)($u['included'] ?? -1);
            $step     = (int)($u['step'] ?? 0);
            $price    = $u['price'] ?? null;
            $users    = $u['users'] ?? null;
            if ($included < 0) Response::error("Enter how many $category users the base price covers", 422);
            if ($step < 1) Response::error("Enter how many $category users make one extra block (1 for each user)", 422);
            if (!is_numeric($price) || (float)$price < 0) Response::error("Enter the price a year for each extra block of $category users", 422);
            $users = $users === null || $users === '' ? $included : (int)$users;
            if ($users < 0) Response::error("$category users now cannot be negative", 422);
            $plans[] = ['category' => $category, 'included' => $included, 'step' => $step, 'price' => round((float)$price, 2), 'users' => $users];
        }
        return $plans;
    }

    /** The storage in use now; left out, it stays as saved. */
    private static function storageUsed(array $in, ?array $current): ?float
    {
        if (!array_key_exists('storage_used_gb', $in)) {
            return isset($current['storage_used_gb']) && $current['storage_used_gb'] !== null ? (float)$current['storage_used_gb'] : null;
        }
        $v = $in['storage_used_gb'];
        if ($v === null || trim((string)$v) === '') return null;
        if (!is_numeric($v) || (float)$v < 0) Response::error('Storage used must be a number of GB', 422);
        return round((float)$v, 2);
    }

    public static function decodePlans(mixed $json): array
    {
        if (is_array($json)) return $json;
        if (!is_string($json) || $json === '') return [];
        $plans = json_decode($json, true);
        return is_array($plans) ? $plans : [];
    }

    /**
     * Users or storage in use changed: the yearly price follows, and with it
     * what Finance and the dashboard expect at the next payment. A payment
     * already recorded is history and stays as it was.
     * $usage: users (category => count), storage_used_gb.
     */
    public static function updateUsage(int $tenantId, array $current, array $usage, string $by): void
    {
        $plans   = self::decodePlans($current['user_plans'] ?? null);
        $changes = [];
        foreach ($plans as &$p) {
            if (!array_key_exists($p['category'], $usage['users'] ?? [])) continue;
            $n = $usage['users'][$p['category']];
            if (!is_numeric($n) || (int)$n < 0) Response::error("{$p['category']} users must be a number", 422);
            if ((int)$n !== (int)$p['users']) $changes[] = "{$p['category']} users " . (int)$p['users'] . ' → ' . (int)$n;
            $p['users'] = (int)$n;
        }
        unset($p);
        $used = self::storageUsed($usage, $current);
        $oldUsed = isset($current['storage_used_gb']) && $current['storage_used_gb'] !== null ? (float)$current['storage_used_gb'] : null;
        if ($used !== $oldUsed) $changes[] = 'storage ' . ($oldUsed === null ? '—' : self::gb($oldUsed)) . ' → ' . ($used === null ? '—' : self::gb($used));
        if (!$changes) return;

        $priced = [
            'base_amount' => self::baseOf($current), 'user_plans' => $plans, 'storage_used_gb' => $used,
            'storage_gb' => $current['storage_gb'], 'storage_step_gb' => $current['storage_step_gb'], 'storage_step_price' => $current['storage_step_price'],
        ];
        $amount = self::price($priced);
        Database::update('ops_amc_records', [
            'user_plans'      => json_encode($plans, JSON_UNESCAPED_UNICODE),
            'storage_used_gb' => $used,
            'amount'          => $amount,
        ], ['id' => (int)$current['id'], 'tenant_id' => $tenantId]);

        $was = (float)$current['amount'];
        self::log($tenantId, (int)$current['client_id'], 'amc_usage', 'AMC usage updated — ' . implode(', ', $changes)
            . (abs($amount - $was) > 0.004 ? '; price ₹' . number_format($was) . ' → ₹' . number_format($amount) . ' a year' : '; price unchanged'), $by);
    }

    private static function gb(float $n): string
    {
        return (floor($n) == $n ? (string)(int)$n : (string)$n) . ' GB';
    }

    /**
     * The storage an AMC includes: blank GB means none is stated; with GB, the
     * size of an extra block and its price a year are needed too.
     */
    private static function storage(array $in, ?array $current): array
    {
        $keys = ['storage_gb', 'storage_step_gb', 'storage_step_price'];
        if (!array_intersect($keys, array_keys($in))) {
            return array_combine($keys, array_map(fn ($k) => isset($current[$k]) ? (float)$current[$k] : null, $keys));
        }
        $num = fn ($k) => isset($in[$k]) && trim((string)$in[$k]) !== '' ? (float)$in[$k] : null;
        $gb = $num('storage_gb');
        if ($gb === null || $gb <= 0) return array_fill_keys($keys, null);
        $step  = $num('storage_step_gb');
        $price = $num('storage_step_price');
        if ($step === null || $step <= 0 || $price === null || $price < 0) {
            Response::error('Enter how many GB each extra block adds, and its price a year', 422);
        }
        return ['storage_gb' => $gb, 'storage_step_gb' => $step, 'storage_step_price' => $price];
    }

    /** The reason for a project's AMC answer; null leaves it as it is. */
    public static function setReason(int $tenantId, int $projectId, ?string $reason): void
    {
        if ($reason === null) return;
        Database::execute('UPDATE ops_projects SET amc_reason = ? WHERE id = ? AND tenant_id = ?', [$reason, $projectId, $tenantId]);
    }

    /** A new AMC for $project (id, client_id, name). Returns its id. */
    public static function create(int $tenantId, array $project, array $amc, string $by): int
    {
        $id = Database::insert('ops_amc_records', [
            'tenant_id'       => $tenantId,
            'client_id'       => (int)$project['client_id'],
            'project_id'      => (int)$project['id'],
            'amount'          => $amc['amount'],
            'base_amount'     => $amc['base_amount'],
            'user_plans'      => json_encode($amc['user_plans'], JSON_UNESCAPED_UNICODE),
            'storage_used_gb' => $amc['storage_used_gb'],
            'storage_gb'         => $amc['storage_gb'],
            'storage_step_gb'    => $amc['storage_step_gb'],
            'storage_step_price' => $amc['storage_step_price'],
            'first_year_free' => $amc['free'] ? 1 : 0,
            'term_paid'       => ($amc['free'] || $amc['paid']) ? 1 : 0,
            'contract_start'  => $amc['start_date'],
            'start_date'      => $amc['start_date'],
            'renewal_date'    => $amc['renewal_date'],
            'status'          => self::statusFor(($amc['free'] || $amc['paid']) ? $amc['renewal_date'] : $amc['start_date']),
            'payment_mode'    => $amc['paid'] ? $amc['payment_mode'] : null,
            'notes'           => $amc['notes'],
        ]);
        if ($amc['paid']) {
            $payId = self::insertPayment($tenantId, $id, (int)$project['client_id'], (int)$project['id'], $amc['amount'], $amc['payment_mode'],
                $amc['payment_date'], $amc['start_date'], $amc['renewal_date'], '', $by);
            Database::update('ops_amc_records', ['payment_id' => $payId], ['id' => $id]);
        }
        self::setReason($tenantId, (int)$project['id'], $amc['reason']);
        self::log($tenantId, (int)$project['client_id'], 'amc_added', 'AMC added for ' . $project['name'] . ' — ' . self::describe($amc), $by);
        return $id;
    }

    /**
     * Edit an AMC to match $amc (normalised). Before the contract has renewed,
     * everything can change, and the first year's Finance payment follows:
     * added when it becomes paid, changed with its amount or date, removed
     * when it becomes unpaid or free. After a renewal the past years are
     * history, so only the price, dates and notes change.
     */
    public static function update(int $tenantId, array $current, array $amc, string $by): void
    {
        $id      = (int)$current['id'];
        $renewed = self::renewed($current);
        $updates = ['amount' => $amc['amount'], 'notes' => $amc['notes'], 'renewal_date' => $amc['renewal_date'],
                    'base_amount' => $amc['base_amount'], 'user_plans' => json_encode($amc['user_plans'], JSON_UNESCAPED_UNICODE),
                    'storage_used_gb' => $amc['storage_used_gb'],
                    'storage_gb' => $amc['storage_gb'], 'storage_step_gb' => $amc['storage_step_gb'],
                    'storage_step_price' => $amc['storage_step_price']];
        // More users or storage since the year was paid is next year's price, not
        // a correction of what was received: the recorded payment keeps its amount.
        $usageChanged = self::usageKey(self::decodePlans($current['user_plans'] ?? null), $current['storage_used_gb'] ?? null)
                     !== self::usageKey($amc['user_plans'], $amc['storage_used_gb']);
        self::setReason($tenantId, (int)$current['project_id'], $amc['reason']);

        if ($renewed) {
            $updates['start_date'] = $amc['start_date'];
            $updates['status']     = self::statusFor((int)$current['term_paid'] ? $amc['renewal_date'] : $amc['start_date']);
            Database::update('ops_amc_records', $updates, ['id' => $id, 'tenant_id' => $tenantId]);
            self::log($tenantId, (int)$current['client_id'], 'amc_updated', 'AMC updated — ₹' . number_format($amc['amount']) . ' a year, renews ' . self::human($amc['renewal_date']), $by);
            return;
        }

        $updates += [
            'first_year_free' => $amc['free'] ? 1 : 0,
            'term_paid'       => ($amc['free'] || $amc['paid']) ? 1 : 0,
            'contract_start'  => $amc['start_date'],
            'start_date'      => $amc['start_date'],
            'status'          => self::statusFor(($amc['free'] || $amc['paid']) ? $amc['renewal_date'] : $amc['start_date']),
        ];

        $payId = $current['payment_id'] ? (int)$current['payment_id'] : null;
        $payment = $payId ? Database::fetch('SELECT * FROM ops_payments WHERE id = ? AND tenant_id = ? LIMIT 1', [$payId, $tenantId]) : null;
        if ($amc['paid']) {
            if ($payment) {
                $change = ['payment_date' => $amc['payment_date'], 'mode' => $amc['payment_mode'],
                           'amc_id' => $id, 'amc_from' => $amc['start_date'], 'amc_to' => $amc['renewal_date']];
                if (!$usageChanged) $change['amount'] = $amc['amount'];
                // A reference typed in Finance stays; the generated one follows the dates.
                if ((string)$payment['reference'] === 'AMC ' . $current['start_date'] . ' to ' . $current['renewal_date']) {
                    $change['reference'] = 'AMC ' . $amc['start_date'] . ' to ' . $amc['renewal_date'];
                }
                Database::update('ops_payments', $change, ['id' => $payId, 'tenant_id' => $tenantId]);
            } else {
                $payId = self::insertPayment($tenantId, $id, (int)$current['client_id'], (int)$current['project_id'], $amc['amount'],
                    $amc['payment_mode'], $amc['payment_date'], $amc['start_date'], $amc['renewal_date'], '', $by);
            }
            $updates['payment_id']   = $payId;
            $updates['payment_mode'] = $amc['payment_mode'];
        } else {
            if ($payment) Database::execute('DELETE FROM ops_payments WHERE id = ? AND tenant_id = ?', [$payId, $tenantId]);
            $updates['payment_id']   = null;
            $updates['payment_mode'] = null;
        }

        Database::update('ops_amc_records', $updates, ['id' => $id, 'tenant_id' => $tenantId]);
        self::log($tenantId, (int)$current['client_id'], 'amc_updated', 'AMC updated — ' . self::describe($amc)
            . ($payment && !$amc['paid'] ? ' (first-year payment of ₹' . number_format((float)$payment['amount']) . ' removed from Finance)' : ''), $by);
    }

    /** Users per category and storage used, as one comparable string. */
    private static function usageKey(array $plans, mixed $used): string
    {
        $users = [];
        foreach ($plans as $p) $users[mb_strtolower((string)$p['category'])] = (int)$p['users'];
        ksort($users);
        return json_encode($users) . '|' . ($used === null || $used === '' ? '' : (string)round((float)$used, 2));
    }

    /**
     * Removes an AMC. A first-year payment it recorded goes too, so Finance
     * does not keep money for an AMC that no longer exists; after a renewal,
     * the payments already made stay in Finance.
     */
    public static function remove(int $tenantId, array $current, string $by): void
    {
        if (!self::renewed($current) && $current['payment_id']) {
            Database::execute("DELETE FROM ops_payments WHERE id = ? AND tenant_id = ? AND type = 'amc'", [(int)$current['payment_id'], $tenantId]);
        }
        Database::execute('DELETE FROM ops_amc_records WHERE id = ? AND tenant_id = ?', [(int)$current['id'], $tenantId]);
        self::log($tenantId, (int)$current['client_id'], 'amc_removed', 'AMC removed for ' . ($current['project_name'] ?? 'the project'), $by);
    }

    /**
     * The project form's answer: create, change or remove the project's AMC.
     * A project has one AMC; the earliest record is the one the form edits.
     */
    public static function saveForProject(int $tenantId, array $project, array $amc, string $by): void
    {
        $current = Database::fetch(self::SELECT . ' WHERE a.project_id = ? AND a.tenant_id = ? ORDER BY a.id LIMIT 1', [(int)$project['id'], $tenantId]);
        if ($amc['plan'] === 'none') {
            if ($current) self::remove($tenantId, $current, $by);
            self::setReason($tenantId, (int)$project['id'], $amc['reason']);
            return;
        }
        if ($current) self::update($tenantId, $current, $amc, $by);
        else          self::create($tenantId, $project, $amc, $by);
    }

    /** Collect the current year's AMC; a paid year renews to the next. */
    public static function collect(int $tenantId, array $current, float $amount, string $mode, string $paidOn, string $reference, string $by): void
    {
        $renewing = (int)$current['term_paid'] === 1;
        $start    = $renewing ? (string)$current['renewal_date'] : (string)$current['start_date'];
        $renewal  = $renewing ? self::yearAfter($start) : (string)$current['renewal_date'];
        // What the AMC was before, so this collection can be reverted exactly.
        $before = [];
        foreach (self::REVERTIBLE as $k) $before[$k] = $current[$k] ?? null;
        $payId = self::insertPayment($tenantId, (int)$current['id'], (int)$current['client_id'], (int)$current['project_id'], $amount, $mode,
            $paidOn, $start, $renewal, $reference, $by, $before);
        Database::update('ops_amc_records', [
            'start_date'   => $start,
            'renewal_date' => $renewal,
            'term_paid'    => 1,
            'payment_id'   => $payId,
            'payment_mode' => $mode,
            'status'       => self::statusFor($renewal),
        ], ['id' => (int)$current['id'], 'tenant_id' => $tenantId]);
        self::log($tenantId, (int)$current['client_id'], 'amc_paid',
            'AMC ' . ($renewing ? 'renewed' : 'paid') . ' — ₹' . number_format($amount) . ' for ' . self::human($start) . ' to ' . self::human($renewal), $by);
    }

    /** What a collection changes on the AMC, and so what reverting it puts back. */
    private const REVERTIBLE = ['start_date', 'renewal_date', 'term_paid', 'payment_id', 'payment_mode'];

    /**
     * A Finance payment of $paymentId is being deleted: if it is an AMC's
     * current payment, the AMC goes back to how it was before it was
     * collected (or, for an older payment, that year is unpaid again).
     */
    public static function paymentRemoved(int $tenantId, int $paymentId, string $by = ''): void
    {
        $amc = Database::fetch('SELECT * FROM ops_amc_records WHERE payment_id = ? AND tenant_id = ? LIMIT 1', [$paymentId, $tenantId]);
        $payment = Database::fetch('SELECT * FROM ops_payments WHERE id = ? AND tenant_id = ? LIMIT 1', [$paymentId, $tenantId]);
        if (!$amc || !$payment) return;
        self::restoreBefore($tenantId, $amc, $payment, $by);
    }

    /**
     * The AMC payment $payment (the AMC's current one) is going: put the AMC
     * back as it was before it was collected. A payment recorded before that
     * was kept (or entered with the first year) leaves the year unpaid.
     * Returns what the AMC went back to, in words. The caller deletes the payment.
     */
    public static function restoreBefore(int $tenantId, array $amc, array $payment, string $by): string
    {
        $prev = json_decode((string)($payment['amc_prev'] ?? ''), true);
        if (is_array($prev) && !empty($prev['start_date']) && !empty($prev['renewal_date'])) {
            $paid = (int)($prev['term_paid'] ?? 0) === 1;
            $payId = !empty($prev['payment_id']) ? (int)$prev['payment_id'] : null;
            // The earlier payment must still be there to be the current one again.
            if ($payId && !Database::fetch('SELECT id FROM ops_payments WHERE id = ? AND tenant_id = ? LIMIT 1', [$payId, $tenantId])) $payId = null;
            Database::update('ops_amc_records', [
                'start_date'   => $prev['start_date'],
                'renewal_date' => $prev['renewal_date'],
                'term_paid'    => $paid ? 1 : 0,
                'payment_id'   => $payId,
                'payment_mode' => $prev['payment_mode'] ?? null,
                'status'       => self::statusFor($paid ? (string)$prev['renewal_date'] : (string)$prev['start_date']),
            ], ['id' => (int)$amc['id'], 'tenant_id' => $tenantId]);
            $now = self::human((string)$prev['start_date']) . ' to ' . self::human((string)$prev['renewal_date'])
                 . ($paid ? ', next due ' . self::human((string)$prev['renewal_date']) : ', not paid');
        } else {
            Database::update('ops_amc_records', [
                'term_paid'    => 0,
                'payment_id'   => null,
                'payment_mode' => null,
                'status'       => self::statusFor((string)$amc['start_date']),
            ], ['id' => (int)$amc['id'], 'tenant_id' => $tenantId]);
            $now = self::human((string)$amc['start_date']) . ' to ' . self::human((string)$amc['renewal_date']) . ', not paid';
        }
        self::log($tenantId, (int)$amc['client_id'], 'amc_reverted',
            'AMC collection of ₹' . number_format((float)$payment['amount']) . ' on ' . self::human((string)$payment['payment_date'])
            . ' reverted — back to ' . $now, $by);
        return $now;
    }

    /** Undo the latest collection: its payment leaves Finance and the AMC goes back. */
    public static function revert(int $tenantId, array $current, string $by): string
    {
        $payId = (int)($current['payment_id'] ?? 0);
        $payment = $payId ? Database::fetch("SELECT * FROM ops_payments WHERE id = ? AND tenant_id = ? AND type = 'amc' LIMIT 1", [$payId, $tenantId]) : null;
        if (!$payment) throw new AppException('There is no collection to revert on this AMC', 409);
        $now = self::restoreBefore($tenantId, $current, $payment, $by);
        Database::execute('DELETE FROM ops_payments WHERE id = ? AND tenant_id = ?', [$payId, $tenantId]);
        return $now;
    }

    /** Every AMC payment of this AMC, newest first, with the year it paid. */
    public static function history(int $tenantId, array $amc): array
    {
        $rows = Database::fetchAll(
            "SELECT * FROM ops_payments
              WHERE tenant_id = ? AND type = 'amc' AND (amc_id = ? OR (amc_id IS NULL AND project_id = ?))
              ORDER BY payment_date DESC, id DESC",
            [$tenantId, (int)$amc['id'], (int)$amc['project_id']]
        );
        return array_map(fn($r) => [
            'id'           => (int)$r['id'],
            'amount'       => (float)$r['amount'],
            'payment_date' => $r['payment_date'],
            'mode'         => $r['mode'],
            'reference'    => $r['reference'],
            'recorded_by'  => $r['recorded_by'],
            'notes'        => $r['notes'],
            'year_from'    => $r['amc_from'] ?? null,
            'year_to'      => $r['amc_to'] ?? null,
            // The AMC's current payment: the one Revert undoes.
            'current'      => (int)$r['id'] === (int)($amc['payment_id'] ?? 0),
        ], $rows);
    }

    /** True once the contract has rolled on past its first year. */
    public static function renewed(array $row): bool
    {
        return !empty($row['contract_start']) && (string)$row['start_date'] > (string)$row['contract_start'];
    }

    /** overdue once the due date has passed, due within 30 days, active before that. */
    public static function statusFor(string $dueDate): string
    {
        $days = (int) round((strtotime($dueDate) - strtotime(date('Y-m-d'))) / 86400);
        if ($days < 0)   return 'overdue';
        if ($days <= 30) return 'due';
        return 'active';
    }

    public static function find(int $id, int $tenantId): ?array
    {
        return Database::fetch(self::SELECT . ' WHERE a.id = ? AND a.tenant_id = ? LIMIT 1', [$id, $tenantId]) ?: null;
    }

    public static function format(array $row): array
    {
        $free    = (int)($row['first_year_free'] ?? 0) === 1;
        $paid    = (int)($row['term_paid'] ?? 1) === 1;
        $renewed = self::renewed($row);
        return [
            'id'              => (int)$row['id'],
            'client_id'       => (int)$row['client_id'],
            'client_name'     => $row['client_name'] ?? null,
            'client_company'  => $row['client_company'] ?? '',
            'client_code'     => $row['client_code'] ?? null,
            'client_phone'    => $row['client_phone'] ?? null,
            'project_id'      => (int)$row['project_id'],
            'project_name'    => $row['project_name'] ?? null,
            'project_code'    => $row['project_code'] ?? null,
            'amount'          => (float)$row['amount'],
            'base_amount'     => self::baseOf($row),
            'user_plans'      => self::decodePlans($row['user_plans'] ?? null),
            'storage_used_gb' => isset($row['storage_used_gb']) ? (float)$row['storage_used_gb'] : null,
            'storage_gb'         => isset($row['storage_gb']) ? (float)$row['storage_gb'] : null,
            'storage_step_gb'    => isset($row['storage_step_gb']) ? (float)$row['storage_step_gb'] : null,
            'storage_step_price' => isset($row['storage_step_price']) ? (float)$row['storage_step_price'] : null,
            'reason'          => $row['amc_reason'] ?? '',
            'plan'            => $free ? 'second_year' : 'first_year',
            'first_year_free' => $free,
            'term_paid'       => $paid,
            // Still in the free first year: free, and not renewed yet.
            'in_free_year'    => $free && $paid && !$renewed,
            // The first-year answers can still be changed.
            'renewed'         => $renewed,
            'contract_start'  => $row['contract_start'] ?? $row['start_date'],
            'start_date'      => $row['start_date'],
            'renewal_date'    => $row['renewal_date'],
            'due_date'        => $row['due_date'] ?? $row['renewal_date'],
            'days_until_due'  => isset($row['days_until_due']) ? (int)$row['days_until_due'] : null,
            'status'          => $row['status'],
            'payment_id'      => $row['payment_id'] ? (int)$row['payment_id'] : null,
            'paid_on'         => $row['paid_on'] ?? null,
            'payment_mode'    => $row['payment_mode'],
            'notes'           => $row['notes'],
        ];
    }

    public static function date(mixed $value): ?string
    {
        $value = trim((string)$value);
        $d = \DateTime::createFromFormat('!Y-m-d', $value);
        return $d && $d->format('Y-m-d') === $value ? $value : null;
    }

    public static function yearAfter(string $date): string
    {
        return date('Y-m-d', strtotime($date . ' +1 year'));
    }

    private static function describe(array $amc): string
    {
        $price = '₹' . number_format($amc['amount']) . ' a year';
        if ($amc['free']) return "from the 2nd year, $price, first due " . self::human($amc['renewal_date']);
        return "from the 1st year, $price, first year " . ($amc['paid'] ? 'paid' : 'not paid yet');
    }

    private static function insertPayment(int $tenantId, int $amcId, int $clientId, int $projectId, float $amount, string $mode,
                                           string $paidOn, string $from, string $to, string $reference, string $by,
                                           ?array $before = null): int
    {
        return Database::insert('ops_payments', [
            'amc_id'       => $amcId,
            'amc_from'     => $from,
            'amc_to'       => $to,
            'amc_prev'     => $before !== null ? json_encode($before) : null,
            'tenant_id'    => $tenantId,
            'client_id'    => $clientId,
            'project_id'   => $projectId,
            'amount'       => $amount,
            'type'         => 'amc',
            'mode'         => $mode,
            'reference'    => trim($reference) !== '' ? trim($reference) : 'AMC ' . $from . ' to ' . $to,
            'recorded_by'  => $by,
            'payment_date' => $paidOn,
            'notes'        => 'AMC payment',
        ]);
    }

    private static function log(int $tenantId, int $clientId, string $action, string $description, string $by): void
    {
        Database::insert('ops_activity_log', [
            'tenant_id'   => $tenantId,
            'entity_type' => 'client',
            'entity_id'   => $clientId,
            'action'      => $action,
            'description' => $description,
            'done_by'     => $by,
        ]);
    }

    private static function human(string $date): string
    {
        return date('j M Y', strtotime($date));
    }
}
