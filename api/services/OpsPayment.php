<?php
declare(strict_types=1);

/** Payment ledger writes and the shared read/write response shape. */
final class OpsPayment
{
    public const SELECT_WITH_NAMES = "SELECT p.*, c.name AS client_name, c.client_code, pr.name AS project_name, pr.project_code
                                    FROM ops_payments p
                                    LEFT JOIN ops_clients c ON c.id = p.client_id AND c.tenant_id = p.tenant_id
                                    LEFT JOIN ops_projects pr ON pr.id = p.project_id AND pr.tenant_id = p.tenant_id";

    public static function format(array $r): array
    {
        $r['id']         = (int)$r['id'];
        $r['client_id']  = (int)$r['client_id'];
        $r['project_id'] = (int)$r['project_id'];
        $r['amount']     = (float)$r['amount'];
        $r['amc_id']     = !empty($r['amc_id']) ? (int)$r['amc_id'] : null;
        unset($r['amc_prev']);
        return $r;
    }

    public static function create(int $tenantId, array $body, string $by): array
    {
        $projectId = (int)($body['project_id'] ?? 0);
        $amount    = (float)($body['amount']   ?? 0);

        if (!$projectId) throw new AppException('Project is required', 422);
        if ($amount <= 0) throw new AppException('Amount must be positive', 422);

        $payDate = $body['payment_date'] ?? date('Y-m-d');
        $recordedBy = trim((string)($body['recorded_by'] ?? '')) ?: $by;
        return self::paymentTransaction($projectId, $tenantId, function (array $project) use ($body, $tenantId, $projectId, $amount, $payDate, $recordedBy) {
            $clientId = self::paymentClient($project, $body);
            $id = Database::insert('ops_payments', [
                'tenant_id'    => $tenantId,
                'client_id'    => $clientId,
                'project_id'   => $projectId,
                'amount'       => $amount,
                'type'         => in_array($body['type'] ?? '', ['advance','mid','final','amc','other']) ? $body['type'] : 'advance',
                'mode'         => in_array($body['mode'] ?? '', ['cash','bank_transfer','upi','cheque','other']) ? $body['mode'] : 'bank_transfer',
                'reference'    => trim((string)($body['reference'] ?? '')) ?: null,
                'recorded_by'  => $recordedBy,
                'payment_date' => $payDate,
                'notes'        => trim((string)($body['notes'] ?? '')),
            ]);
            $row = self::readPaymentRow($id, $tenantId);
            self::adjustProject($project, $tenantId, self::projectShare($row['type'], $row['amount']));
            self::logPayment($tenantId, $clientId, 'payment_received',
                'Payment received ₹' . number_format($amount) . ' on ' . date('d M Y', strtotime($payDate)), $recordedBy);
            return $row;
        });
    }

    public static function update(int $tenantId, int $id, array $body, string $by): array
    {
        $projectId = self::paymentProjectId($id, $tenantId);
        return self::paymentTransaction($projectId, $tenantId, function (array $project) use ($id, $tenantId, $body, $by) {
            $pay = self::lockPayment($id, $tenantId);
            $clientId = self::paymentClient($project, $body);
            $newAmount = (float)($body['amount'] ?? $pay['amount']);
            if ($newAmount <= 0) throw new AppException('Amount must be positive', 422);

            $updates = ['client_id' => $clientId];
            if (isset($body['amount']))       $updates['amount']       = $newAmount;
            if (isset($body['type']))         $updates['type']         = in_array($body['type'], ['advance','mid','final','amc','other']) ? $body['type'] : $pay['type'];
            if (isset($body['mode']))         $updates['mode']         = in_array($body['mode'], ['cash','bank_transfer','upi','cheque','other']) ? $body['mode'] : $pay['mode'];
            if (isset($body['reference']))    $updates['reference']    = trim((string)$body['reference']) ?: null;
            if (isset($body['payment_date'])) $updates['payment_date'] = $body['payment_date'];
            if (isset($body['notes']))        $updates['notes']        = trim((string)$body['notes']);
            Database::update('ops_payments', $updates, ['id' => $id, 'tenant_id' => $tenantId]);

            $row = self::readPaymentRow($id, $tenantId);
            $delta = self::projectShare($row['type'], $row['amount'])
                - self::projectShare($pay['type'], (float)$pay['amount']);
            self::adjustProject($project, $tenantId, $delta);
            self::logPayment($tenantId, $clientId, 'payment_updated',
                'Payment updated to ₹' . number_format($row['amount']) . ' on ' . $row['payment_date'], $by);
            return $row;
        });
    }

    public static function delete(int $tenantId, int $id, string $by): void
    {
        $projectId = self::paymentProjectId($id, $tenantId);
        self::paymentTransaction($projectId, $tenantId, function (array $project) use ($id, $tenantId, $by) {
            $pay = self::lockPayment($id, $tenantId);
            if ($pay['type'] === 'amc') OpsAmc::paymentRemoved($tenantId, $id, $by);
            Database::execute('DELETE FROM ops_payments WHERE id = ? AND tenant_id = ?', [$id, $tenantId]);

            self::adjustProject($project, $tenantId, -self::projectShare($pay['type'], (float)$pay['amount']));
            self::logPayment($tenantId, (int)$project['client_id'], 'payment_deleted',
                'Payment of ₹' . number_format((float)$pay['amount']) . ' deleted (was recorded on ' . $pay['payment_date'] . ')', $by);
        });
    }

    private static function paymentProjectId(int $id, int $tenantId): int
    {
        // Locate the project before opening the transaction. Lock the project first,
        // then re-read the payment under lock before using any of its other fields.
        $row = Database::fetch('SELECT project_id FROM ops_payments WHERE id = ? AND tenant_id = ?', [$id, $tenantId])
            ?? throw new AppException('Payment not found', 404);
        return (int)$row['project_id'];
    }

    private static function paymentTransaction(int $projectId, int $tenantId, callable $write): mixed
    {
        $db = Database::getInstance();
        $db->beginTransaction();
        try {
            $project = Database::fetch(
                'SELECT id, client_id, quoted, received FROM ops_projects WHERE id = ? AND tenant_id = ? FOR UPDATE',
                [$projectId, $tenantId]
            ) ?? throw new AppException('Project not found', 404);
            $result = $write($project);
            $db->commit();
            return $result;
        } catch (Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            throw $e;
        }
    }

    private static function lockPayment(int $id, int $tenantId): array
    {
        return Database::fetch('SELECT * FROM ops_payments WHERE id = ? AND tenant_id = ? FOR UPDATE', [$id, $tenantId])
            ?? throw new AppException('Payment not found', 404);
    }

    private static function paymentClient(array $project, array $body): int
    {
        $clientId = (int)$project['client_id'];
        if (array_key_exists('client_id', $body) && filter_var($body['client_id'], FILTER_VALIDATE_INT) !== $clientId) {
            throw new AppException('Client does not match the project', 422);
        }
        return $clientId;
    }

    private static function readPaymentRow(int $id, int $tenantId): array
    {
        return self::format(Database::fetch(self::SELECT_WITH_NAMES . ' WHERE p.id = ? AND p.tenant_id = ?', [$id, $tenantId]));
    }

    private static function logPayment(int $tenantId, int $clientId, string $action, string $description, string $by): void
    {
        Database::insert('ops_activity_log', [
            'tenant_id' => $tenantId,
            'entity_type' => 'client',
            'entity_id' => $clientId,
            'action' => $action,
            'description' => $description,
            'done_by' => $by,
        ]);
    }

    /** AMC is a separate yearly charge and does not count toward the project price. */
    private static function projectShare(string $type, float $amount): float
    {
        return $type === 'amc' ? 0.0 : $amount;
    }

    /** Apply only this payment's change so the locked total retains manually recorded receipts. */
    private static function adjustProject(array $project, int $tenantId, float $delta): void
    {
        if ($delta === 0.0) return;
        $newReceived = max(0, round((float)$project['received'] + $delta, 2));
        $newBalance  = round((float)$project['quoted'] - $newReceived, 2);
        $newStatus   = $newBalance <= 0 ? 'paid' : ($newReceived > 0 ? 'partial' : 'pending');
        Database::update('ops_projects', [
            'received'       => $newReceived,
            'balance'        => max(0, $newBalance),
            'payment_status' => $newStatus,
        ], ['id' => $project['id'], 'tenant_id' => $tenantId]);
    }
}
