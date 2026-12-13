<?php
declare(strict_types=1);

function qaDatabaseConfig(): array
{
    $config = [
        'DB_HOST' => getenv('QA_DB_HOST') ?: '127.0.0.1',
        'DB_PORT' => getenv('QA_DB_PORT') ?: '3306',
        'DB_NAME' => getenv('QA_DB_NAME') === false ? 'kynetropo_qa_test' : getenv('QA_DB_NAME'),
        'DB_USER' => getenv('QA_DB_USER') ?: 'root',
        'DB_PASS' => getenv('QA_DB_PASS') === false ? '' : getenv('QA_DB_PASS'),
    ];
    if (!preg_match('/\A[a-z0-9_]{1,56}_qa_test\z/', $config['DB_NAME'])) {
        throw new InvalidArgumentException('QA_DB_NAME must end in _qa_test and contain only lowercase letters, digits or underscores.');
    }
    if (!in_array($config['DB_HOST'], ['127.0.0.1', 'localhost', '::1'], true)) {
        throw new InvalidArgumentException('QA_DB_HOST must be a loopback address.');
    }
    if (!filter_var($config['DB_PORT'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 65535]])) {
        throw new InvalidArgumentException('QA_DB_PORT must be between 1 and 65535.');
    }
    return $config;
}
