<?php
declare(strict_types=1);

require_once __DIR__ . '/../../api/config/qa.php';

const QA_ADMIN = 'admin@qa.example.test';
const QA_SALES = 'sales@qa.example.test';
const QA_OTHER = 'other@qa.example.test';
const QA_TENANTS = [1 => 'qa-one', 2 => 'qa-two'];

function qaConnect(array $config, bool $selectDatabase = true): PDO
{
    $dsn = sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $config['DB_HOST'], $config['DB_PORT']);
    if ($selectDatabase) $dsn .= ';dbname=' . $config['DB_NAME'];
    return new PDO($dsn, $config['DB_USER'], $config['DB_PASS'], [
        PDO::ATTR_TIMEOUT => 3,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
}

function qaFixtureValue(PDO $db, string $key): string
{
    $stmt = $db->prepare('SELECT fixture_value FROM qa_fixture_state WHERE fixture_key = ?');
    $stmt->execute([$key]);
    return (string) $stmt->fetchColumn();
}

function qaFixturePassword(string $nonce): string
{
    return hash('sha256', 'qa-fixture:' . $nonce);
}
