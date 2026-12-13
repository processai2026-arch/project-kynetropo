<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') exit(1);
require_once __DIR__ . '/support.php';
require_once __DIR__ . '/http.php';

const OPS = '/admin/ops';
const FINANCE = OPS . '/finance';
const FIXTURE_DATE = '2026-01-15';

function positiveId(mixed $value, string $label): int
{
    expectThat(is_int($value) && $value > 0, "$label must be a positive JSON integer.");
    return $value;
}

function money(mixed $value, int $cents, string $field): void
{
    expectThat((is_int($value) || is_float($value)) && (float)$value === (float)($cents / 100),
        "$field must be a JSON number equal to " . decimal($cents) . '.');
}

function decimal(int $cents): string
{
    return sprintf('%d.%02d', intdiv($cents, 100), $cents % 100);
}

function tokenPair(array $pair): void
{
    foreach (['token', 'refresh_token'] as $field) {
        expectThat(is_string($pair[$field] ?? null) && $pair[$field] !== '', "Missing $field in session response.");
    }
}

function login(ContractHttp $http, string $email, string $password, int $tenant, string $role): array
{
    $session = $http->json('POST', '/auth/login', 200, body: compact('email', 'password'), tenant: QA_TENANTS[$tenant]);
    tokenPair($session);
    $user = $session['user'] ?? [];
    positiveId($user['user_id'] ?? null, 'user_id');
    expectThat(($user['email'] ?? null) === $email && ($user['staff_role'] ?? null) === $role
        && ($user['user_type'] ?? null) === 'admin' && ($user['is_active'] ?? null) === true
        && !array_key_exists('password_hash', $user), 'Unexpected sign-in user fields.');
    return $session;
}

function parameterlessGetRoutes(): array
{
    // Load the same route declarations as the API without booting the API or dispatching a request.
    $router = new class {
        public array $routes = [];

        public function get(string $path, array $handler, bool|string $auth = false): void
        {
            if (!str_contains($path, '{')) $this->routes[$path] = $auth;
        }

        public function __call(string $method, array $arguments): void
        {
            expectThat(in_array($method, ['post', 'put', 'patch', 'delete'], true), "Unknown route method: $method.");
        }
    };
    $files = glob(dirname(__DIR__, 2) . '/api/routes/*.php') ?: [];
    sort($files, SORT_STRING);
    foreach ($files as $file) {
        (static function (object $router, string $file): void { require $file; })($router, $file);
    }
    expectThat($router->routes !== [], 'No parameterless GET routes were found.');
    return $router->routes;
}

function sweepGetRoutes(ContractHttp $http, string $admin, string $sales): array
{
    require_once __DIR__ . '/../../api/middleware/AdminMiddleware.php';
    $routes = parameterlessGetRoutes();
    $salesDenied = ['/admin/sales/users', '/admin/sales/permissions', '/admin/sales/lockouts'];
    $failures = [];
    foreach (['admin' => $admin, 'sales' => $sales] as $role => $token) {
        foreach ($routes as $path => $auth) {
            $expected = match ($path) {
                '/admin/sales/comments' => 422, // Requires an entity type and ID.
                '/chat/history' => 400, // Requires a session ID.
                default => 200,
            };
            if ($role === 'sales' && (in_array($path, $salesDenied, true)
                || (is_string($auth) && str_starts_with($auth, 'admin') && !AdminMiddleware::salesAppAllows('GET', $path)))) {
                $expected = 403;
            }
            try {
                $http->request('GET', $path, $expected, $token);
            } catch (ContractFailure $error) {
                $failures[] = "$role: " . $error->getMessage();
            }
            $http->trace[array_key_last($http->trace)]['role'] = $role;
        }
    }
    expectThat($failures === [], implode(' ', $failures));
    return ['routes_per_role' => count($routes)];
}

function paymentRow(array $row, int $client, int $project, int $amount): int
{
    expectThat(($row['client_id'] ?? null) === $client && ($row['project_id'] ?? null) === $project,
        'Payment must link to the project and its owning client using integer IDs.');
    money($row['amount'] ?? null, $amount, 'Payment amount');
    return positiveId($row['id'] ?? null, 'Payment id');
}

function reconcile(ContractHttp $http, PDO $db, string $admin, int $project, int $client, array $expected): array
{
    $paid = array_sum($expected);
    $balance = 100000 - $paid;
    $status = $paid === 0 ? 'pending' : 'partial';
    $totals = $http->json('GET', FINANCE . "/projects/$project", 200, $admin);
    money($totals['received'] ?? null, $paid, 'Finance project received');
    money($totals['balance'] ?? null, $balance, 'Finance project balance');
    expectThat(($totals['payment_status'] ?? null) === $status, 'Finance project payment status diverged.');

    $detail = $http->json('GET', OPS . "/projects/$project", 200, $admin);
    money($detail['received'] ?? null, $paid, 'CRM project received');
    money($detail['balance'] ?? null, $balance, 'CRM project balance');
    $clientDetail = $http->json('GET', OPS . "/clients/$client", 200, $admin);

    $rows = $db->prepare('SELECT received, balance, payment_status FROM ops_projects WHERE tenant_id = 1 AND id = ?');
    $rows->execute([$project]);
    expectThat($rows->fetch() === ['received' => decimal($paid), 'balance' => decimal($balance), 'payment_status' => $status],
        'Persisted project balance or paid total diverged.');

    ksort($expected);
    foreach ([$totals['payments'], $detail['payments'], $clientDetail['payments']] as $ledger) {
        expectThat(is_array($ledger) && array_is_list($ledger) && count($ledger) === count($expected), 'HTTP ledger count diverged.');
        $seen = [];
        foreach ($ledger as $row) {
            $id = positiveId($row['id'] ?? null, 'Ledger payment id');
            expectThat(isset($expected[$id]), 'Unexpected entry in HTTP payment ledger.');
            $seen[$id] = paymentRow($row, $client, $project, $expected[$id]);
        }
        ksort($seen);
        expectThat(array_keys($seen) === array_keys($expected), 'HTTP payment ledger IDs diverged.');
    }

    $query = $db->prepare('SELECT id, client_id, amount FROM ops_payments WHERE tenant_id = 1 AND project_id = ? ORDER BY id');
    $query->execute([$project]);
    $ledger = $query->fetchAll();
    $expectedRows = [];
    foreach ($expected as $id => $cents) $expectedRows[] = ['id' => $id, 'client_id' => $client, 'amount' => decimal($cents)];
    expectThat($ledger === $expectedRows, 'Persisted payment ledger diverged.');
    return ['received' => decimal($paid), 'balance' => decimal($balance), 'ledger_rows' => count($ledger)];
}

$options = getopt('', ['base:'], $restIndex);
$configuredBase = $options['base'] ?? 'http://127.0.0.1:8020/api';
$base = is_string($configuredBase) && $restIndex === $argc ? rtrim($configuredBase, '/') : '';
$startedAt = gmdate(DATE_ATOM);
$results = [];
$http = new ContractHttp($base);
printf("%-8s %s\n", 'Result', 'Contract');

$run = static function (string $name, callable $test) use (&$results, $http): bool {
    $http->trace = [];
    try {
        $details = $test();
        $result = ['case' => $name, 'status' => 'PASS', 'observations' => $details ?? []];
    } catch (Throwable $error) {
        // Evidence excludes raw server responses, SQL errors, config and credentials.
        $reason = $error instanceof ContractFailure ? $error->getMessage() : 'Unexpected ' . get_class($error) . ' during the case.';
        $result = ['case' => $name, 'status' => 'FAIL', 'failure' => $reason];
    }
    printf("%-8s %s%s\n", $result['status'], $name, isset($result['failure']) ? ' - ' . $result['failure'] : '');
    $results[] = $result + ['http' => $http->trace];
    return $result['status'] === 'PASS';
};

$config = $db = $nonce = null;
$safeBase = preg_match('#\Ahttp://(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]{1,5})?/api\z#i', $base) === 1;
$ready = $run('Unauthenticated health and QA database identity', static function () use ($safeBase, $http, &$config, &$db, &$nonce) {
    expectThat($safeBase, '--base must be a loopback HTTP URL ending in /api.');
    try {
        $config = qaDatabaseConfig();
        $db = qaConnect($config);
        $nonce = qaFixtureValue($db, 'instance_nonce');
    } catch (InvalidArgumentException $error) {
        throw new ContractFailure($error->getMessage());
    } catch (PDOException $error) {
        throw new ContractFailure(sprintf('QA fixture database unavailable (MySQL code %d). Run npm run qa:db.', $error->errorInfo[1] ?? 0));
    }
    expectThat(preg_match('/\A[a-f0-9]{64}\z/', $nonce) === 1, 'QA fixture marker missing. Run npm run qa:db.');
    // OPTIONS never opens an API database connection. Verify QA mode before probing readiness.
    $preflight = $http->request('OPTIONS', '/health', 204);
    expectThat(($preflight['headers']['x-qa-mode'] ?? null) === '1', 'Start the local API with KYNETROPO_QA=1 before running the contract.');
    $response = $http->request('GET', '/health', 200);
    $health = $http->decode($response, 'GET /health');
    $keys = array_keys($health);
    sort($keys);
    expectThat($keys === ['db', 'status', 'time', 'version'] && $health['db'] === 'ok' && $health['status'] === 'ok', 'Health readiness fields are incorrect.');
    expectThat(is_string($health['time']) && DateTimeImmutable::createFromFormat(DATE_ATOM, $health['time']) !== false
        && is_string($health['version']) && $health['version'] !== '', 'Health time or version has an incorrect type or format.');
    expectThat(hash_equals(hash('sha256', 'qa-instance:' . $nonce), $response['headers']['x-qa-database'] ?? ''),
        'The API is not running against the same QA database. Start api:serve in QA mode with matching QA_DB_* settings.');
    return ['status' => $health['status'], 'db' => $health['db'], 'version' => $health['version']];
});

if ($ready) {
    $run('Fresh migration and clean second run', static function () use ($db) {
        $runs = json_decode(qaFixtureValue($db, 'migration_replay'), true);
        $files = glob(dirname(__DIR__, 2) . '/database/[0-9][0-9][0-9]_*.sql') ?: [];
        $expected = array_map('basename', $files);
        sort($expected);
        $history = $db->query('SELECT migration FROM schema_migrations ORDER BY migration')->fetchAll(PDO::FETCH_COLUMN);
        expectThat($history === $expected && ($runs[0]['exit_code'] ?? null) === 0 && ($runs[0]['applied'] ?? null) === count($expected)
            && ($runs[1] ?? null) === ['exit_code' => 0, 'applied' => 0, 'schema_changes' => false], 'QA migration records do not confirm a fresh application and clean replay.');
        return $runs;
    });

    $password = qaFixturePassword($nonce);
    $admin = null;
    $run('Sign-in, refresh rotation and logout revocation', static function () use ($http, $password, &$admin) {
        $http->json('GET', '/auth/me', 401);
        $session = login($http, QA_ADMIN, $password, 1, 'owner');
        $admin = $session['token'];
        $user = $http->json('GET', '/auth/me', 200, $admin);
        expectThat(($user['user_id'] ?? null) === $session['user']['user_id'], 'Access token identifies the wrong user.');
        $old = ['refresh_token' => $session['refresh_token']];
        $rotated = $http->json('POST', '/auth/refresh', 200, body: $old);
        tokenPair($rotated);
        expectThat($rotated['token'] !== $session['token'] && $rotated['refresh_token'] !== $session['refresh_token'], 'Session tokens did not rotate.');
        $http->json('POST', '/auth/refresh', 401, body: $old);
        $http->json('GET', '/auth/me', 200, $rotated['token']);
        $refresh = ['refresh_token' => $rotated['refresh_token']];
        expectThat($http->json('POST', '/auth/logout', 200, $rotated['token'], $refresh) === null, 'Logout data must be null.');
        $http->json('GET', '/auth/me', 401, $rotated['token']);
        $http->json('POST', '/auth/refresh', 401, body: $refresh);
    });

    $run('Sales access and admin denial', static function () use ($http, $password) {
        $http->json('GET', '/admin/sales/mentions', 401);
        $session = login($http, QA_SALES, $password, 1, 'sales');
        $sales = $session['token'];
        $me = $http->json('GET', '/admin/sales/me', 200, $sales);
        expectThat(($me['erp_access'] ?? null) === false && ($me['staff_role'] ?? null) === 'sales', 'Sales account should be app-only.');
        $mentions = $http->json('GET', '/admin/sales/mentions', 200, $sales);
        expectThat(is_array($mentions['items'] ?? null) && array_is_list($mentions['items'])
            && is_int($mentions['unread'] ?? null), 'Mentions must return an item list and an integer unread count.');
        $http->json('GET', '/admin/users', 403, $sales);
        $http->json('GET', OPS . '/bugs', 403, $sales);
        $http->json('POST', OPS . '/projects', 403, $sales, ['name' => 'QA denied']);
        $http->json('POST', '/auth/logout', 200, $sales, ['refresh_token' => $session['refresh_token']]);
    });

    $run('Read-only GET sweep', static function () use ($http, $admin, $password) {
        expectThat($admin !== null, 'Admin sign-in prerequisite failed.');
        $session = login($http, QA_SALES, $password, 1, 'sales');
        try {
            return sweepGetRoutes($http, $admin, $session['token']);
        } finally {
            $http->json('POST', '/auth/logout', 200, $session['token'], ['refresh_token' => $session['refresh_token']]);
        }
    });

    $run('Dashboard chat history and ownership', static function () use ($http, $db, $admin, $password) {
        expectThat($admin !== null, 'Admin sign-in prerequisite failed.');
        $owner = $db->prepare('SELECT user_id FROM users WHERE tenant_id = 1 AND email = ?');
        $thread = $db->prepare('INSERT INTO chat_conversations (tenant_id, user_id, title) VALUES (1, ?, ?)');
        $message = $db->prepare('INSERT INTO chat_conversation_messages (tenant_id, conversation_id, role, content) VALUES (1, ?, ?, ?)');
        $sessions = [];
        foreach ([QA_ADMIN, QA_SALES] as $email) {
            $owner->execute([$email]);
            $thread->execute([(int)$owner->fetchColumn(), 'QA dashboard thread']);
            $sessions[$email] = (int)$db->lastInsertId();
            $message->execute([$sessions[$email], 'user', 'QA chat message']);
        }

        $path = '/chat/history?session_id=' . $sessions[QA_ADMIN];
        $http->json('GET', $path, 401);
        $history = $http->json('GET', $path, 200, $admin);
        expectThat(count($history) === 1 && ($history[0]['role'] ?? null) === 'user'
            && ($history[0]['content'] ?? null) === 'QA chat message', 'Dashboard history must return the owner’s messages as an array.');
        expectThat($http->json('GET', '/chat/history?session_id=' . $sessions[QA_SALES], 200, $admin) === [],
            'Dashboard history exposed a different user’s conversation.');
        expectThat($http->json('GET', '/chat/history?session_id=' . str_repeat('ab', 16), 200, $admin) === [],
            'An obsolete browser session must return empty history.');

        $other = login($http, QA_OTHER, $password, 2, 'owner');
        try {
            expectThat($http->json('GET', $path, 200, $other['token']) === [], 'Dashboard history exposed another tenant’s conversation.');
        } finally {
            $http->json('POST', '/auth/logout', 200, $other['token'], ['refresh_token' => $other['refresh_token']]);
        }
    });

    $run('Tenant-scoped client and project reads and writes', static function () use ($http, $db, $admin, $password) {
        expectThat($admin !== null, 'Admin sign-in prerequisite failed.');
        $session = login($http, QA_OTHER, $password, 2, 'owner');
        $other = $session['token'];
        $clients = $db->query("SELECT tenant_id, id FROM ops_clients WHERE name IN ('QA Seed Client 1', 'QA Seed Client 2')")->fetchAll(PDO::FETCH_KEY_PAIR);
        $projects = $db->query("SELECT tenant_id, id FROM ops_projects WHERE name IN ('QA Seed Project 1', 'QA Seed Project 2')")->fetchAll(PDO::FETCH_KEY_PAIR);
        expectThat(isset($clients[1], $clients[2], $projects[1], $projects[2]), 'Tenant fixtures are missing.');
        foreach ([[$admin, 1, 2], [$other, 2, 1]] as [$token, $own, $foreign]) {
            foreach (['clients' => $clients, 'projects' => $projects] as $module => $ids) {
                $path = OPS . '/' . $module;
                $list = $http->json('GET', $path, 200, $token, tenant: QA_TENANTS[$foreign]);
                $listed = array_column($list, 'id');
                expectThat(in_array($ids[$own], $listed, true) && !in_array($ids[$foreign], $listed, true), "$module list crossed tenant scope.");
                $http->json('GET', "$path/{$ids[$own]}", 200, $token);
                $http->json('GET', "$path/{$ids[$foreign]}", 404, $token);
                $http->json('PUT', "$path/{$ids[$foreign]}", 404, $token, ['name' => 'QA foreign write']);
            }
            $http->json('POST', OPS . '/projects', 404, $token, ['name' => 'QA foreign client', 'client_id' => $clients[$foreign]]);
            $http->json('POST', FINANCE . '/payments', 404, $token, ['project_id' => $projects[$foreign], 'amount' => 1]);
        }
        $http->json('POST', '/auth/logout', 200, $other, ['refresh_token' => $session['refresh_token']]);
    });

    $client = $project = null;
    $run('Client and project create, read and update', static function () use ($http, $db, $admin, &$client, &$project) {
        expectThat($admin !== null, 'Admin sign-in prerequisite failed.');
        $clients = OPS . '/clients';
        $projects = OPS . '/projects';
        $customer = $http->json('POST', $clients, 201, $admin, ['name' => 'QA Contract Client', 'current_software' => 'Synthetic Ledger']);
        $client = positiveId($customer['id'] ?? null, 'Client id');
        expectThat(is_string($customer['client_code'] ?? null) && $customer['client_code'] !== '', 'Created client code is missing.');
        $record = $http->json('GET', "$clients/$client", 200, $admin);
        expectThat($record['name'] === 'QA Contract Client' && $record['current_software'] === 'Synthetic Ledger'
            && ($record['sales_lead']['status'] ?? null) === 'converted', 'Created client or converted lead readback differs.');
        $leadId = positiveId($record['sales_lead']['id'] ?? null, 'Converted lead id');
        $lead = $db->prepare('SELECT converted_client_id FROM sales_leads WHERE tenant_id = 1 AND id = ?');
        $lead->execute([$leadId]);
        expectThat($lead->fetchColumn() === $client, 'Client is missing the persisted converted lead link.');
        $changed = $http->json('PUT', "$clients/$client", 200, $admin, ['company' => 'QA Contract Company']);
        expectThat($changed['id'] === $client && $changed['company'] === 'QA Contract Company', 'Updated client differs.');
        $record = $http->json('GET', "$clients/$client", 200, $admin);
        expectThat($record['company'] === 'QA Contract Company' && $record['name'] === 'QA Contract Client', 'Client partial update did not persist.');

        $created = $http->json('POST', $projects, 201, $admin, ['client_id' => $client, 'name' => 'QA Contract Project', 'quoted' => 950]);
        $project = positiveId($created['id'] ?? null, 'Project id');
        money($created['quoted'] ?? null, 95000, 'Created project quote');
        $record = $http->json('GET', "$projects/$project", 200, $admin);
        expectThat($record['client_id'] === $client && $record['name'] === 'QA Contract Project', 'Created project readback differs.');
        $changed = $http->json('PUT', "$projects/$project", 200, $admin, ['priority' => 'high', 'quoted' => 1000]);
        money($changed['balance'] ?? null, 100000, 'Updated project balance');
        $record = $http->json('GET', "$projects/$project", 200, $admin);
        expectThat($record['priority'] === 'high' && $record['client_id'] === $client, 'Project partial update did not persist.');
        money($record['quoted'] ?? null, 100000, 'Persisted project quote');
        return ['client_id' => $client, 'project_id' => $project];
    });

    $run('Payment writes, exact project totals and ledger reversal', static function () use ($http, $db, $admin, $client, $project) {
        expectThat($admin !== null && $client !== null && $project !== null, 'Client and project prerequisites failed.');
        $path = FINANCE . '/payments';
        $body = ['project_id' => $project, 'payment_date' => FIXTURE_DATE];
        $http->json('POST', $path, 422, $admin, $body + ['client_id' => $client + 1, 'amount' => 1]);
        $opening = reconcile($http, $db, $admin, $project, $client, []);
        $first = $http->json('POST', $path, 201, $admin, $body + ['client_id' => $client, 'amount' => 100.25]);
        $second = $http->json('POST', $path, 201, $admin, $body + ['amount' => 25.10]);
        $firstId = paymentRow($first, $client, $project, 10025);
        $secondId = paymentRow($second, $client, $project, 2510);
        expectThat($firstId !== $secondId, 'Consecutive payments must have different IDs.');
        $afterCreates = reconcile($http, $db, $admin, $project, $client, [$firstId => 10025, $secondId => 2510]);
        $updated = $http->json('PUT', "$path/$firstId", 200, $admin, ['amount' => 133.42]);
        expectThat(paymentRow($updated, $client, $project, 13342) === $firstId, 'Edited the wrong payment.');
        $readback = $http->json('GET', "$path/$firstId", 200, $admin);
        expectThat(paymentRow($readback, $client, $project, 13342) === $firstId, 'Payment readback differs.');
        $afterEdit = reconcile($http, $db, $admin, $project, $client, [$firstId => 13342, $secondId => 2510]);
        $http->json('DELETE', "$path/$firstId", 200, $admin);
        $http->json('GET', "$path/$firstId", 404, $admin);
        $afterFirstDelete = reconcile($http, $db, $admin, $project, $client, [$secondId => 2510]);
        $http->json('DELETE', "$path/$secondId", 200, $admin);
        $afterFinalDelete = reconcile($http, $db, $admin, $project, $client, []);

        $log = $db->prepare("SELECT action FROM ops_activity_log WHERE tenant_id = 1 AND entity_type = 'client' AND entity_id = ? AND action LIKE 'payment_%' ORDER BY id");
        $log->execute([$client]);
        expectThat($log->fetchAll(PDO::FETCH_COLUMN) === ['payment_received', 'payment_received', 'payment_updated', 'payment_deleted', 'payment_deleted'],
            'Payment activity did not match the ledger changes.');
        return compact('opening', 'afterCreates', 'afterEdit', 'afterFirstDelete', 'afterFinalDelete');
    });

    $run('Bug screenshot upload, download and removal', static function () use ($http, $db, $admin, $project) {
        expectThat($admin !== null && $project !== null, 'Project prerequisite failed.');
        $bug = $http->json('POST', OPS . '/bugs', 201, $admin, ['project_id' => $project, 'description' => 'QA screenshot fixture', 'reported_date' => FIXTURE_DATE]);
        $bugId = positiveId($bug['id'] ?? null, 'Bug id');
        $path = OPS . "/bugs/$bugId";
        $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/1XcAAAAASUVORK5CYII=', true);
        $temp = tmpfile();
        expectThat($temp !== false && fwrite($temp, $png) === strlen($png), 'Could not prepare the synthetic screenshot.');
        try {
            $file = new CURLFile(stream_get_meta_data($temp)['uri'], 'image/png', 'contract.png');
            $uploaded = $http->json('POST', "$path/screenshots", 201, $admin, ['file' => $file]);
            expectThat(count($uploaded) === 1, 'Expected one saved screenshot.');
            $id = positiveId($uploaded[0]['id'] ?? null, 'Screenshot id');
            expectThat(($uploaded[0]['bug_id'] ?? null) === $bugId, 'Screenshot belongs to the wrong bug.');
            $detail = $http->json('GET', $path, 200, $admin);
            expectThat(array_column($detail['screenshots'], 'id') === [$id], 'Screenshot did not persist on the bug.');
            $response = $http->request('GET', "$path/screenshots/$id", 200, $admin);
            expectThat(($response['headers']['content-type'] ?? '') === 'image/png' && $response['body'] === $png, 'Saved screenshot bytes or content type differ.');
            $filePath = $uploaded[0]['file_path'] ?? '';
            expectThat(preg_match('#\Auploads/bug_screenshots/\d+/\d+/[\w.-]+\.png\z#', $filePath) === 1, 'Unexpected screenshot storage path.');
            $disk = dirname(__DIR__, 2) . '/api/' . $filePath;
            expectThat(is_file($disk), 'Screenshot file was not saved by FileStore.');
            expectThat($http->json('DELETE', "$path/screenshots/$id", 200, $admin) === [], 'Removal left screenshots in the response.');
            $http->json('GET', "$path/screenshots/$id", 404, $admin);
            $detail = $http->json('GET', $path, 200, $admin);
            $stored = $db->prepare('SELECT COUNT(*) FROM ops_bug_screenshots WHERE tenant_id = 1 AND bug_id = ?');
            $stored->execute([$bugId]);
            clearstatcache(true, $disk);
            expectThat($detail['screenshots'] === [] && (int)$stored->fetchColumn() === 0 && !is_file($disk), 'Screenshot removal did not persist in the database and filesystem.');
            return ['stored_bytes' => strlen($png), 'deleted' => true];
        } finally {
            fclose($temp);
        }
    });

    $run('Expense create, edit and delete', static function () use ($http, $db, $admin, $project) {
        expectThat($admin !== null && $project !== null, 'Project prerequisite failed.');
        $path = FINANCE . '/expenses';
        $created = $http->json('POST', $path, 201, $admin, [
            'amount' => 12.35, 'description' => 'QA fixture expense', 'category' => 'tools',
            'project_id' => $project, 'date' => FIXTURE_DATE, 'time' => '14:25',
        ]);
        $id = positiveId($created['id'] ?? null, 'Expense id');
        money($created['amount'] ?? null, 1235, 'Created expense amount');
        expectThat($created['project_id'] === $project && $created['pitch_id'] === null, 'Expense link fields have incorrect types.');
        $record = $http->json('GET', "$path/$id", 200, $admin);
        expectThat($record['description'] === 'QA fixture expense' && $record['time'] === '14:25', 'Expense create did not persist.');
        $changed = $http->json('PUT', "$path/$id", 200, $admin, ['amount' => 14.67, 'notes' => 'QA edited expense']);
        money($changed['amount'] ?? null, 1467, 'Updated expense amount');
        $record = $http->json('GET', "$path/$id", 200, $admin);
        money($record['amount'] ?? null, 1467, 'Persisted expense amount');
        expectThat($record['project_id'] === $project && $record['notes'] === 'QA edited expense' && $record['date'] === FIXTURE_DATE, 'Expense partial update did not persist.');
        $stored = $db->prepare('SELECT amount FROM ops_expenses WHERE tenant_id = 1 AND id = ?');
        $stored->execute([$id]);
        expectThat($stored->fetchColumn() === '14.67', 'Persisted expense amount differs from the API.');
        $stored->closeCursor();
        $http->json('DELETE', "$path/$id", 200, $admin);
        $http->json('GET', "$path/$id", 404, $admin);
        $stored->execute([$id]);
        expectThat($stored->fetchColumn() === false, 'Expense remains in the database after deletion.');
        return ['created_amount' => '12.35', 'updated_amount' => '14.67', 'deleted' => true];
    });
}

$passed = count(array_filter($results, static fn(array $case) => $case['status'] === 'PASS'));
$failed = count($results) - $passed;
$evidence = [
    'started_at' => $startedAt, 'api' => $safeBase ? $base : null, 'database' => $config['DB_NAME'] ?? null,
    'passed' => $passed, 'failed' => $failed, 'cases' => $results,
];
$path = dirname(__DIR__, 2) . '/docs/qa/evidence/CONTRACT_EXECUTION.json';
if (!is_dir(dirname($path))) mkdir(dirname($path), 0777, true);
$written = file_put_contents($path, json_encode($evidence, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR) . "\n", LOCK_EX);
printf("\n%d passed, %d failed.\n", $passed, $failed);
if ($written === false) {
    fwrite(STDERR, "Could not write contract evidence.\n");
    exit(1);
}
echo "Evidence: docs/qa/evidence/CONTRACT_EXECUTION.json\n";
exit($failed === 0 ? 0 : 1);
