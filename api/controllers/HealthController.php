<?php
declare(strict_types=1);

class HealthController
{
    public function show(Request $request): void
    {
        $ready = false;
        if (DB_HOST !== '' && DB_NAME !== '' && DB_USER !== '') {
            try {
                $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s', DB_HOST, DB_PORT, DB_NAME);
                $db = new PDO($dsn, DB_USER, DB_PASS, [PDO::ATTR_TIMEOUT => 2]);
                $ready = (int) $db->query('SELECT 1')->fetchColumn() === 1;

                // Only the local QA router enables this proof of fixture database identity.
                if ($ready && defined('KYNETROPO_QA')) {
                    $nonce = $db->query("SELECT fixture_value FROM qa_fixture_state WHERE fixture_key = 'instance_nonce'")->fetchColumn();
                    if (is_string($nonce)) {
                        header('X-QA-Database: ' . hash('sha256', 'qa-instance:' . $nonce));
                    }
                }
            } catch (Throwable) {
                // Readiness responses never expose connection details or exceptions.
            }
        }

        header('Cache-Control: no-store');
        http_response_code($ready ? 200 : 503);
        echo json_encode([
            'status' => $ready ? 'ok' : 'error',
            'db' => $ready ? 'ok' : 'down',
            'time' => gmdate(DATE_ATOM),
            'version' => APP_VERSION,
        ], JSON_UNESCAPED_SLASHES);
    }
}
