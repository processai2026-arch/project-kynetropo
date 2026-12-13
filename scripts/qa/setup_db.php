<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') exit(1);
require_once __DIR__ . '/support.php';

function applyBaselineFile(PDO $db, string $file, bool $ddlOnly = false): void
{
    $sql = file_get_contents($file);
    if ($sql === false) throw new RuntimeException('Could not read baseline SQL.');
    if ($ddlOnly) {
        // These legacy files contain simple CREATE statements followed by seed INSERTs.
        // Select only the CREATE statements so the QA account seed is the only user data.
        $sql = preg_replace('/^[ \t]*--[^\r\n]*/m', '', $sql);
        preg_match_all('/(?:\A|;)\s*(CREATE\s+TABLE\b[^;]+)/i', $sql, $tables);
        $sql = implode(";\n", $tables[1]);
        if ($sql === '') throw new RuntimeException('No CREATE TABLE statements in legacy baseline file.');
    }
    $statement = $db->query($sql);
    while ($statement->nextRowset()) { /* Surface errors from later statements. */ }
}

function runMigrations(string $root, array $config, int $run): array
{
    $env = array_replace(getenv(), $config);
    $process = proc_open([PHP_BINARY, $root . '/database/migrate.php', '--env-only'], [
        0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['redirect', 1],
    ], $pipes, $root, $env);
    if (!is_resource($process)) throw new RuntimeException('Could not start migrate.php.');
    fclose($pipes[0]);
    $output = stream_get_contents($pipes[1]);
    fclose($pipes[1]);
    $exit = proc_close($process);

    preg_match_all('/^\[migrate\] applied (\d{3}_[a-zA-Z0-9_]+\.sql)/m', $output, $applied);
    preg_match_all('/^\[migrate\] FAILED (\d{3}_[a-zA-Z0-9_]+\.sql): (SQLSTATE\[[A-Z0-9]+\](?:: [^:\r\n]+: [0-9]+)?)/m', $output, $failed, PREG_SET_ORDER);
    foreach ($failed as [, $file, $code]) fwrite(STDERR, "Migration failed in $file ($code).\n");
    if ($exit !== 0 || str_contains($output, '[migrate] WARN') || !str_contains($output, '[migrate] complete.')) {
        throw new RuntimeException("Migration run $run did not complete cleanly (exit $exit).");
    }
    printf("Migration run %d: exit %d, %d numbered migrations applied.\n", $run, $exit, count($applied[1]));
    return [
        'exit_code' => $exit,
        'applied' => count($applied[1]),
        'schema_changes' => preg_match('/\[migrate\] (?:\+ tenant_id|widened)/', $output) === 1,
    ];
}

$stage = 'validate QA configuration';
try {
    $config = qaDatabaseConfig();
    $name = $config['DB_NAME'];
    $root = dirname(__DIR__, 2);
    $legacy = $root . '/database/legacy';

    $stage = 'connect to local QA MySQL';
    $server = qaConnect($config, false);
    $stage = 'reset test-only database';
    $server->exec("DROP DATABASE IF EXISTS `$name`");
    $server->exec("CREATE DATABASE `$name` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $server = null;
    $db = qaConnect($config);
    $db->setAttribute(PDO::ATTR_EMULATE_PREPARES, true); // Allow baseline SQL batches.

    // Move tables with dependent files ahead of the remaining legacy Ops DDL.
    $first = ['auth_tables.sql', 'create_customers.sql', 'create_employees.sql', 'create_orders.sql',
        'create_products.sql', 'create_ops_document_checklist.sql', 'create_ops_meetings.sql',
        'create_ops_projects.sql', 'create_ops_sop.sql'];
    $ops = array_map('basename', glob($legacy . '/create_ops_*.sql') ?: []);
    foreach (array_unique([...$first, ...$ops]) as $file) {
        $stage = "load $file";
        applyBaselineFile($db, "$legacy/$file", true);
    }
    $stage = 'load legacy project due dates';
    applyBaselineFile($db, "$legacy/add_ops_project_due_dates.sql");
    $stage = 'load migration prerequisites';
    applyBaselineFile($db, __DIR__ . '/baseline.sql');

    $stage = 'apply numbered migrations';
    $firstRun = runMigrations($root, $config, 1);
    $expected = array_map('basename', glob($root . '/database/[0-9][0-9][0-9]_*.sql') ?: []);
    sort($expected);
    $history = static fn() => $db->query('SELECT migration, applied_at FROM schema_migrations ORDER BY migration')->fetchAll();
    $before = $history();
    if (array_column($before, 'migration') !== $expected || $firstRun['applied'] !== count($expected)) {
        throw new RuntimeException('Migration history does not match the numbered files.');
    }
    $stage = 'verify second migration run';
    $secondRun = runMigrations($root, $config, 2);
    if ($secondRun['applied'] !== 0 || $secondRun['schema_changes'] || $before !== $history()) {
        throw new RuntimeException('The second run changed the schema or migration history.');
    }

    $stage = 'seed synthetic fixtures';
    $nonce = bin2hex(random_bytes(32));
    $hash = password_hash(qaFixturePassword($nonce), PASSWORD_BCRYPT, ['cost' => 12]);
    $db->beginTransaction();
    $tenant = $db->prepare("INSERT INTO tenants (tenant_id, slug, status) VALUES (?, ?, 'active')");
    $client = $db->prepare('INSERT INTO ops_clients (tenant_id, name, client_code) VALUES (?, ?, ?)');
    $project = $db->prepare('INSERT INTO ops_projects (tenant_id, client_id, name, project_code, quoted, balance) VALUES (?, ?, ?, ?, 1000, 1000)');
    foreach (QA_TENANTS as $id => $slug) {
        $tenant->execute([$id, $slug]);
        $client->execute([$id, "QA Seed Client $id", 'CL-0001']);
        $project->execute([$id, $db->lastInsertId(), "QA Seed Project $id", 'PRJ-0001']);
    }
    $user = $db->prepare("INSERT INTO users (tenant_id, name, email, phone, password_hash, user_type, staff_role)
        VALUES (?, ?, ?, ?, ?, 'admin', ?)");
    $user->execute([1, 'QA Admin', QA_ADMIN, '0000000001', $hash, 'owner']);
    $user->execute([1, 'QA Sales', QA_SALES, '0000000002', $hash, 'sales']);
    $user->execute([2, 'QA Other Admin', QA_OTHER, '0000000003', $hash, 'owner']);
    $state = $db->prepare('INSERT INTO qa_fixture_state (fixture_key, fixture_value) VALUES (?, ?)');
    $state->execute(['instance_nonce', $nonce]);
    $state->execute(['migration_replay', json_encode([$firstRun, $secondRun], JSON_THROW_ON_ERROR)]);
    $db->commit();
    echo "QA database $name is ready.\n";
} catch (Throwable $error) {
    $detail = match (true) {
        $error instanceof PDOException => sprintf(' (SQLSTATE %s, MySQL code %d)', $error->getCode(), $error->errorInfo[1] ?? 0),
        get_class($error) === RuntimeException::class, $error instanceof InvalidArgumentException => ': ' . $error->getMessage(),
        default => '',
    };
    fwrite(STDERR, "QA setup could not $stage$detail\n");
    exit(1);
}
