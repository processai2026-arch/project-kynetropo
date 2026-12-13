<?php
declare(strict_types=1);

require_once ROOT_PATH . '/models/ChatConversation.php';
require_once ROOT_PATH . '/models/ChatMessage.php';

/** Read-only dashboard assistant with tenant- and user-scoped conversation history. */
class ChatController
{
    private static function assistantPrompt(): string
    {
        $companyName = self::companyName();
        $today = date('l, j M Y');

        return "You are the Kynetropo Assistant for {$companyName}. Today is {$today}.\n"
            . "Use only the supplied business data for factual claims and amounts. "
            . "If the data cannot answer the question, say what information is missing. "
            . "Be concise and practical. You can explain and guide, but you cannot change business records.";
    }

    /** Current tenant's company name with a neutral fallback. */
    private static function companyName(): string
    {
        try {
            $row = Database::fetch(
                "SELECT setting_value FROM settings WHERE tenant_id = ? AND setting_key = 'company_name' LIMIT 1",
                [Database::tenantId()]
            );
            if (!empty($row['setting_value'])) {
                return (string)$row['setting_value'];
            }
        } catch (\Throwable $e) {
            // fall through
        }
        return 'this company';
    }

    public function send(Request $request): void
    {
        $message = trim((string)$request->input('message', ''));
        if ($message === '') {
            Response::error('Message is required', 400);
        }
        if (mb_strlen($message) > 2000) {
            Response::error('Message too long (max 2000 chars)', 400);
        }

        $userId = (int)$request->user['user_id'];
        $conversationId = $this->sessionConversationId($request->input('session_id'), $userId);
        $context = $this->buildContext($message, trim((string)$request->input('context', '')));
        $messages = [[
            'role' => 'system',
            'content' => self::assistantPrompt() . "\n\n## Live Business Data\n" . $context,
        ]];
        if ($conversationId !== null) {
            foreach (ChatMessage::recent($conversationId) as $row) {
                $messages[] = ['role' => $row['role'], 'content' => $row['content']];
            }
        }
        $messages[] = ['role' => 'user', 'content' => $message];
        $reply = $this->callGroq($messages, 700);

        Database::beginTransaction();
        try {
            $conversationId ??= ChatConversation::create($userId, $this->deriveTitle($message));
            ChatMessage::add($conversationId, ChatMessage::ROLE_USER, $message);
            ChatMessage::add($conversationId, ChatMessage::ROLE_ASSISTANT, $reply);
            Database::commit();
        } catch (\Throwable $error) {
            Database::rollBack();
            throw $error;
        }

        // Keep the dashboard widget's session_id field as a string.
        Response::success(['session_id' => (string)$conversationId, 'reply' => $reply], 'OK');
    }

    public function history(Request $request): void
    {
        $sessionId = trim((string)$request->query('session_id', ''));
        if ($sessionId === '') {
            Response::error('session_id is required', 400);
        }

        $conversationId = $this->sessionConversationId($sessionId, (int)$request->user['user_id']);
        Response::success($conversationId === null ? [] : ChatMessage::forConversation($conversationId));
    }

    private function sessionConversationId(mixed $sessionId, int $userId): ?int
    {
        // Old hexadecimal session IDs have no conversation in the current store.
        $id = filter_var($sessionId, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        return $id !== false && ChatConversation::find($id, $userId) ? $id : null;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    //  Intent / context layer (READ-ONLY, tenant-scoped)
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Pick the relevant intents from the question and assemble a compact context.
     */
    private function buildContext(string $message, string $pageContext = ''): string
    {
        $lower   = strtolower($message);
        $intents = $this->detectIntents($lower);

        $parts = [];
        foreach ($intents as $intent) {
            try {
                $block = $this->fetchIntent($intent);
                if ($block !== '') {
                    $parts[] = $block;
                }
            } catch (\Throwable $e) {
                error_log("[Chat] intent $intent error: " . $e->getMessage());
            }
        }

        if ($pageContext !== '') {
            $parts[] = "## The user is currently viewing\n- Page: " . mb_substr($pageContext, 0, 120);
        }

        $context = implode("\n\n", array_filter($parts));
        // Keep the prompt compact for the model / token budget.
        return mb_substr($context, 0, 9000);
    }

    /** Map question keywords → intent keys. */
    private function detectIntents(string $lower): array
    {
        $map = [
            'credit_notes'      => ['credit note', 'credit memo', 'invoice adjustment', 'invoice return'],
            'inventory'         => ['stock', 'inventory', 'sku', 'reorder', 'low stock', 'out of stock', 'warehouse'],
            'stock_movements'   => ['stock movement', 'inventory movement', 'stock in', 'stock out', 'transfer stock', 'damage stock', 'adjustment'],
            'procurement'       => ['purchase order', ' po ', 'procure', 'procurement', 'vendor', 'supplier'],
            'vendor_bills'      => ['vendor bill', 'supplier bill', 'vendor invoice', 'supplier invoice', 'accounts payable', 'payable'],
            'cash_summary'      => ['cash', 'cash flow', 'cashflow', 'cash in', 'cash out', 'liquidity', 'finance', 'money'],
            'payroll'           => ['payroll', 'salary', 'salaries', 'net pay', 'wages'],
            'payroll_runs'      => ['payroll run', 'pay run', 'salary run', 'payroll approval', 'bank advice', 'maker checker'],
            'attendance'        => ['attendance', 'present', 'absent', 'check in', 'check-in', 'check out', 'check-out', 'who is in'],
            'employees'         => ['employee', 'employees', 'staff', 'workforce', 'headcount', 'department', 'designation'],
            'leave'             => ['leave', 'leave request', 'leave approval', 'time off', 'holiday request'],
            'customers'         => ['customer', 'client', 'buyer'],
            'customer_health'   => ['customer health', 'customer segment', 'churn', 'slow payer', 'payment behavior', 'payment behaviour', 'dormant customer'],
            'crm'               => ['crm'],
            'crm_leads'         => ['lead', 'prospect'],
            'crm_deals'         => ['deal', 'opportunity'],
            'crm_pipeline'      => ['pipeline', 'sales funnel', 'funnel'],
            'quotes'            => ['quote', 'quotation', 'enquiry', 'enquiries', 'estimate'],
            'quote_requests'    => ['quote request', 'quotation request', 'pricing enquiry', 'pricing inquiry'],
            'sales_documents'   => ['formal quotation', 'sales quotation', 'quotation document', 'proforma', 'pro forma'],
            'tasks'             => ['task', 'todo', 'to-do', 'pending work', 'assignment'],
            'meetings'          => ['meeting', 'agenda', 'raci', 'action item', 'appointment', 'schedule'],
            'dealers'           => ['dealer', 'dealer network', 'channel partner', 'reseller', 'distributor'],
            'gst_compliance'    => ['gst', 'gstr', 'input tax', 'output tax', 'tax filing', 'tax compliance'],
            'sops'              => ['sop', 'standard operating', 'procedure document', 'work instruction'],
            'workflows'         => ['workflow', 'approval flow', 'escalation', 'workflow definition'],
            'hr_compliance'     => ['compliance', 'pf', 'esi', 'statutory', 'document expiry', 'expiring document'],
            'accounting'        => ['ledger', 'chart of accounts', 'journal', 'account balance', 'accounting', 'debit', 'credit balance'],
            'advance_register'  => ['advance', 'salary advance', 'employee advance', 'loan to employee', 'advance register'],
            'products'          => ['product', 'catalog', 'catalogue', 'item master', 'product master'],
            'pricing'           => ['price', 'pricing', 'rate', 'price list', 'dealer price', 'base price'],
            'attention'         => ['attention', 'briefing', 'overview', 'summary', 'what should', 'what needs', "what's up", 'whats up', 'today'],
        ];

        $hits = [];
        foreach ($map as $intent => $keywords) {
            foreach ($keywords as $kw) {
                if (str_contains($lower, trim($kw))) {
                    $hits[] = $intent;
                    break;
                }
            }
        }

        // Prefer the specific block when a phrase also hits its broader parent intent.
        if (in_array('quote_requests', $hits, true) || in_array('sales_documents', $hits, true)) {
            $hits = array_values(array_filter($hits, fn($h) => $h !== 'quotes'));
        }

        // "attention/overview" pulls the cross-module high-signal set.
        if (in_array('attention', $hits, true)) {
            $hits = array_merge($hits, [
                'inventory', 'payroll_runs', 'tasks', 'crm_pipeline',
                'vendor_bills', 'meetings', 'customer_health',
            ]);
        }

        $hits = array_values(array_unique(array_filter($hits, fn($h) => $h !== 'attention')));

        // Use a general overview when no keywords match.
        if (!$hits) {
            $hits = ['inventory', 'crm_pipeline', 'tasks'];
        }
        return $hits;
    }

    private function fetchIntent(string $intent): string
    {
        return match ($intent) {
            'credit_notes'    => $this->ctxCreditNotes(),
            'inventory'       => $this->ctxInventory(),
            'stock_movements' => $this->ctxStockMovements(),
            'procurement'     => $this->ctxProcurement(),
            'vendor_bills'    => $this->ctxVendorBills(),
            'cash_summary'    => $this->ctxCashSummary(),
            'payroll'         => $this->ctxPayroll(),
            'payroll_runs'    => $this->ctxPayrollRuns(),
            'attendance'      => $this->ctxAttendance(),
            'employees'       => $this->ctxEmployees(),
            'leave'           => $this->ctxLeave(),
            'customers'       => $this->ctxCustomers(),
            'customer_health' => $this->ctxCustomerHealth(),
            'crm'             => $this->ctxCrm(),
            'crm_leads'       => $this->ctxCrmLeads(),
            'crm_deals'       => $this->ctxCrmDeals(),
            'crm_pipeline'    => $this->ctxCrmPipeline(),
            'quotes'          => $this->ctxQuotes(),
            'quote_requests'  => $this->ctxQuoteRequests(),
            'sales_documents' => $this->ctxSalesDocuments(),
            'tasks'           => $this->ctxTasks(),
            'meetings'        => $this->ctxMeetings(),
            'dealers'         => $this->ctxDealers(),
            'gst_compliance'  => $this->ctxGstCompliance(),
            'sops'            => $this->ctxSops(),
            'workflows'       => $this->ctxWorkflows(),
            'hr_compliance'   => $this->ctxHrCompliance(),
            'accounting'      => $this->ctxAccounting(),
            'advance_register'=> $this->ctxAdvanceRegister(),
            'products'        => $this->ctxProducts(),
            'pricing'         => $this->ctxPricing(),
            default           => '',
        };
    }

    private function tid(): int
    {
        return Database::tenantId();
    }

    // ── Context blocks (each scoped by tenant_id) ───────────────────────────────

    private function ctxInventory(): string
    {
        $tid = $this->tid();
        $summary = $this->safeFetch(
            "SELECT COUNT(DISTINCT p.inv_product_id) AS sku_count,
                    COALESCE(SUM(s.current_quantity),0) AS current_qty,
                    COALESCE(SUM(s.available_quantity),0) AS available_qty,
                    COALESCE(SUM(s.current_quantity * p.standard_cost),0) AS stock_value
             FROM inventory_products p
             LEFT JOIN inventory_stock s
               ON s.inv_product_id = p.inv_product_id AND s.tenant_id = p.tenant_id
             WHERE p.tenant_id = ? AND p.is_deleted = 0", [$tid]
        );
        $low = $this->safeFetchAll(
            "SELECT p.name, p.sku, p.reorder_level, s.available_quantity
             FROM inventory_stock s
             JOIN inventory_products p ON p.inv_product_id = s.inv_product_id AND p.tenant_id = s.tenant_id
             WHERE s.tenant_id = ? AND s.is_low_stock = 1 AND p.is_deleted = 0
             ORDER BY s.available_quantity ASC LIMIT 15", [$tid]
        );
        $lines = ['## Inventory'];
        $lines[] = '- Tracked SKUs: ' . (int)($summary['sku_count'] ?? 0);
        $lines[] = '- Current / available quantity: '
            . (float)($summary['current_qty'] ?? 0) . ' / ' . (float)($summary['available_qty'] ?? 0);
        $lines[] = '- Stock value at standard cost: ₹'
            . number_format((float)($summary['stock_value'] ?? 0), 2);
        if ($low) {
            $lines[] = '- Below reorder level: ' . count($low);
            foreach ($low as $l) {
                $lines[] = "  - {$l['name']} ({$l['sku']}): "
                    . rtrim(rtrim((string)$l['available_quantity'], '0'), '.')
                    . ' avail / reorder at '
                    . rtrim(rtrim((string)$l['reorder_level'], '0'), '.');
            }
        } else {
            $lines[] = '- No SKUs below reorder level';
        }
        return implode("\n", $lines);
    }

    private function ctxProcurement(): string
    {
        $tid = $this->tid();
        $stats = $this->safeFetchAll(
            "SELECT status, COUNT(*) AS cnt, COALESCE(SUM(total),0) AS total
             FROM purchase_orders WHERE tenant_id = ? GROUP BY status ORDER BY cnt DESC", [$tid]
        );
        if (!$stats) return '';
        $lines = ['## Procurement (Purchase Orders)'];
        foreach ($stats as $s) {
            $lines[] = "- {$s['status']}: {$s['cnt']} (₹" . number_format((float)$s['total'], 2) . ')';
        }
        return implode("\n", $lines);
    }

    private function ctxPayroll(): string
    {
        $tid = $this->tid();
        $month = date('Y-m');
        $stats = $this->safeFetchAll(
            "SELECT status, COUNT(*) AS cnt, COALESCE(SUM(net_pay),0) AS total
             FROM payroll WHERE tenant_id = ? AND month = ? GROUP BY status", [$tid, $month]
        );
        $lines = ["## Payroll ($month)"];
        if ($stats) {
            foreach ($stats as $s) {
                $lines[] = "- {$s['status']}: {$s['cnt']} (net ₹" . number_format((float)$s['total'], 2) . ')';
            }
        } else {
            $lines[] = "- No payroll generated yet for $month";
        }
        return implode("\n", $lines);
    }

    private function ctxAttendance(): string
    {
        $tid   = $this->tid();
        $today = date('Y-m-d');
        $s = $this->safeFetch(
            "SELECT
                SUM(status = 'Present')  AS present,
                SUM(status = 'Absent')   AS absent,
                SUM(status = 'Half-day') AS half_day,
                SUM(status = 'Leave')    AS on_leave
             FROM attendance WHERE tenant_id = ? AND date = ?", [$tid, $today]
        );
        if (!$s) return '';
        return "## Attendance (today, $today)\n"
            . '- Present: ' . (int)($s['present'] ?? 0)
            . ', Absent: ' . (int)($s['absent'] ?? 0)
            . ', Half-day: ' . (int)($s['half_day'] ?? 0)
            . ', On leave: ' . (int)($s['on_leave'] ?? 0);
    }

    private function ctxCustomers(): string
    {
        $tid = $this->tid();
        $count = (int)($this->safeFetch(
            "SELECT COUNT(*) AS cnt FROM users WHERE tenant_id = ? AND user_type = 'customer' AND is_active = 1", [$tid]
        )['cnt'] ?? 0);
        return "## Customers\n- Active customers: $count";
    }

    private function ctxCrm(): string
    {
        $tid = $this->tid();
        $leads = $this->safeFetchAll(
            "SELECT status, COUNT(*) AS cnt FROM crm_leads WHERE tenant_id = ? GROUP BY status", [$tid]
        );
        $deals = $this->safeFetchAll(
            "SELECT stage, COUNT(*) AS cnt, COALESCE(SUM(value),0) AS value
             FROM crm_deals WHERE tenant_id = ? GROUP BY stage", [$tid]
        );
        $pipeline = (float)($this->safeFetch(
            "SELECT COALESCE(SUM(value),0) AS v FROM crm_deals
             WHERE tenant_id = ? AND stage NOT IN ('won','lost')", [$tid]
        )['v'] ?? 0);
        if (!$leads && !$deals) return '';
        $lines = ['## CRM'];
        if ($leads) {
            $lines[] = 'Leads: ' . implode(', ', array_map(fn($l) => "{$l['status']} {$l['cnt']}", $leads));
        }
        if ($deals) {
            $lines[] = 'Deals: ' . implode(', ', array_map(
                fn($d) => "{$d['stage']} {$d['cnt']} (₹" . number_format((float)$d['value'], 2) . ')', $deals
            ));
        }
        $lines[] = '- Open pipeline value: ₹' . number_format($pipeline, 2);
        return implode("\n", $lines);
    }

    private function ctxQuotes(): string
    {
        return implode("\n\n", array_filter([
            $this->ctxQuoteRequests(),
            $this->ctxSalesDocuments(),
        ]));
    }

    private function ctxTasks(): string
    {
        $tid = $this->tid();
        $stats = $this->safeFetchAll(
            "SELECT status, COUNT(*) AS cnt FROM tasks WHERE tenant_id = ? GROUP BY status", [$tid]
        );
        $overdue = (int)($this->safeFetch(
            "SELECT COUNT(*) AS cnt FROM tasks WHERE tenant_id = ? AND due_date < CURDATE() AND status <> 'Completed'", [$tid]
        )['cnt'] ?? 0);
        if (!$stats) return '';
        $lines = ['## Tasks'];
        foreach ($stats as $s) {
            $lines[] = "- {$s['status']}: {$s['cnt']}";
        }
        if ($overdue > 0) {
            $lines[] = "- Overdue: $overdue";
        }
        return implode("\n", $lines);
    }

    private function ctxCreditNotes(): string
    {
        $tid = $this->tid();
        $stats = $this->safeFetchAll(
            "SELECT status, COUNT(*) AS cnt, COALESCE(SUM(total),0) AS total
             FROM credit_notes WHERE tenant_id = ? GROUP BY status ORDER BY cnt DESC", [$tid]
        );
        if (!$stats) return '';
        $lines = ['## Credit Notes'];
        foreach ($stats as $s) {
            $lines[] = "- {$s['status']}: {$s['cnt']} (₹" . number_format((float)$s['total'], 2) . ')';
        }
        return implode("\n", $lines);
    }

    private function ctxStockMovements(): string
    {
        $tid = $this->tid();
        $stats = $this->safeFetchAll(
            "SELECT movement_type, approval_status, COUNT(*) AS cnt,
                    COALESCE(SUM(quantity),0) AS qty, COALESCE(SUM(total_value),0) AS value
             FROM inventory_stock_movements
             WHERE tenant_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
             GROUP BY movement_type, approval_status ORDER BY cnt DESC", [$tid]
        );
        $recent = $this->safeFetchAll(
            "SELECT m.movement_type, m.quantity, m.approval_status, m.created_at,
                    p.name AS product_name, p.sku, z.zone_name
             FROM inventory_stock_movements m
             JOIN inventory_products p
               ON p.inv_product_id = m.inv_product_id AND p.tenant_id = m.tenant_id
             JOIN inventory_zones z ON z.zone_id = m.zone_id AND z.tenant_id = m.tenant_id
             WHERE m.tenant_id = ?
             ORDER BY m.created_at DESC, m.movement_id DESC LIMIT 10", [$tid]
        );
        if (!$stats && !$recent) return '';
        $lines = ['## Inventory Movements'];
        foreach ($stats as $s) {
            $lines[] = "- {$s['movement_type']} / {$s['approval_status']}: {$s['cnt']} movements, "
                . (float)$s['qty'] . ' units, ₹' . number_format((float)$s['value'], 2);
        }
        if ($recent) {
            $lines[] = 'Recent movements:';
            foreach ($recent as $r) {
                $lines[] = "- {$r['created_at']} | {$r['product_name']} ({$r['sku']}) | "
                    . "{$r['movement_type']} " . (float)$r['quantity']
                    . " | {$r['zone_name']} | {$r['approval_status']}";
            }
        }
        return implode("\n", $lines);
    }

    private function ctxVendorBills(): string
    {
        $tid = $this->tid();
        $stats = $this->safeFetchAll(
            "SELECT status, payment_status, COUNT(*) AS cnt, COALESCE(SUM(total),0) AS total,
                    COALESCE(SUM(GREATEST(total - COALESCE(amount_paid,0),0)),0) AS due
             FROM vendor_bills WHERE tenant_id = ?
             GROUP BY status, payment_status ORDER BY cnt DESC", [$tid]
        );
        $overdue = $this->safeFetchAll(
            "SELECT vb.bill_number, vb.vendor_invoice_number, v.name AS vendor_name,
                    vb.total, GREATEST(vb.total - COALESCE(vb.amount_paid,0),0) AS due, vb.due_date
             FROM vendor_bills vb
             JOIN vendors v ON v.vendor_id = vb.vendor_id AND v.tenant_id = vb.tenant_id
             WHERE vb.tenant_id = ? AND vb.status <> 'void' AND vb.payment_status <> 'paid'
               AND vb.due_date IS NOT NULL AND vb.due_date < CURDATE()
             ORDER BY vb.due_date ASC LIMIT 10", [$tid]
        );
        if (!$stats && !$overdue) return '';
        $lines = ['## Vendor Bills'];
        foreach ($stats as $s) {
            $lines[] = "- {$s['status']} / {$s['payment_status']}: {$s['cnt']} bills, total ₹"
                . number_format((float)$s['total'], 2) . ', due ₹' . number_format((float)$s['due'], 2);
        }
        foreach ($overdue as $r) {
            $lines[] = "- Overdue #{$r['bill_number']} | {$r['vendor_name']} | due ₹"
                . number_format((float)$r['due'], 2) . " | due {$r['due_date']}";
        }
        return implode("\n", $lines);
    }

    private function ctxSops(): string
    {
        $tid = $this->tid();
        $summary = $this->safeFetchAll(
            "SELECT s.department, COUNT(*) AS cnt, COALESCE(sv.status, 'No version') AS version_status
             FROM sops s
             LEFT JOIN sop_versions sv ON sv.version_id = s.current_version_id AND sv.tenant_id = s.tenant_id
             WHERE s.tenant_id = ?
             GROUP BY s.department, version_status
             ORDER BY s.department, version_status", [$tid]
        );
        $recent = $this->safeFetchAll(
            "SELECT s.code, s.title, s.department, COALESCE(sv.version, '-') AS version,
                    COALESCE(sv.status, 'No version') AS version_status
             FROM sops s
             LEFT JOIN sop_versions sv ON sv.version_id = s.current_version_id AND sv.tenant_id = s.tenant_id
             WHERE s.tenant_id = ?
             ORDER BY s.updated_at DESC, s.sop_id DESC LIMIT 6", [$tid]
        );
        if (!$summary && !$recent) return '';
        $lines = ['## SOPs'];
        foreach ($summary as $s) {
            $lines[] = "- {$s['department']} / {$s['version_status']}: {$s['cnt']}";
        }
        foreach ($recent as $r) {
            $lines[] = "- {$r['code']} | {$r['title']} | {$r['department']} | v{$r['version']} {$r['version_status']}";
        }
        return implode("\n", $lines);
    }

    private function ctxWorkflows(): string
    {
        $tid = $this->tid();
        $stats = $this->safeFetchAll(
            "SELECT type, stage, COUNT(*) AS cnt, COALESCE(SUM(amount),0) AS amount
             FROM workflows WHERE tenant_id = ?
             GROUP BY type, stage ORDER BY type, stage", [$tid]
        );
        $definitions = $this->safeFetchAll(
            "SELECT type, SUM(is_active = 1) AS active, COUNT(*) AS cnt
             FROM workflow_definitions WHERE tenant_id = ?
             GROUP BY type ORDER BY type", [$tid]
        );
        $open = $this->safeFetchAll(
            "SELECT title, type, priority, stage, due_date
             FROM workflows
             WHERE tenant_id = ? AND stage NOT IN ('Completed','Rejected')
             ORDER BY due_date IS NULL, due_date ASC, workflow_id DESC LIMIT 6", [$tid]
        );
        if (!$stats && !$definitions && !$open) return '';
        $lines = ['## Workflows'];
        foreach ($definitions as $d) {
            $lines[] = "- Definitions {$d['type']}: {$d['active']} active / {$d['cnt']} total";
        }
        foreach ($stats as $s) {
            $amount = (float)$s['amount'] > 0 ? ' | ₹' . number_format((float)$s['amount'], 2) : '';
            $lines[] = "- {$s['type']} {$s['stage']}: {$s['cnt']}{$amount}";
        }
        foreach ($open as $w) {
            $lines[] = "- Open: {$w['title']} | {$w['type']} | {$w['priority']} | {$w['stage']}"
                . ($w['due_date'] ? " | due {$w['due_date']}" : '');
        }
        return implode("\n", $lines);
    }

    private function ctxHrCompliance(): string
    {
        $tid = $this->tid();
        $stats = $this->safeFetchAll(
            "SELECT type, status, COUNT(*) AS cnt
             FROM employee_compliance WHERE tenant_id = ?
             GROUP BY type, status ORDER BY type, status", [$tid]
        );
        $due = $this->safeFetchAll(
            "SELECT c.type, c.status, c.expiry_date, e.employee_key, e.name
             FROM employee_compliance c
             JOIN employees e ON e.employee_key = c.employee_key AND e.tenant_id = c.tenant_id
             WHERE c.tenant_id = ? AND (c.status IN ('expiring','expired') OR c.expiry_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY))
             ORDER BY c.expiry_date ASC LIMIT 8", [$tid]
        );
        $gst = $this->safeFetchAll(
            "SELECT period_key, status, net_payable
             FROM gst_compliance_periods WHERE tenant_id = ?
             ORDER BY period_key DESC LIMIT 3", [$tid]
        );
        if (!$stats && !$due && !$gst) return '';
        $lines = ['## HR Compliance'];
        foreach ($stats as $s) {
            $lines[] = "- {$s['type']} {$s['status']}: {$s['cnt']}";
        }
        foreach ($due as $d) {
            $lines[] = "- {$d['name']} ({$d['employee_key']}) | {$d['type']} {$d['status']} | expires {$d['expiry_date']}";
        }
        foreach ($gst as $g) {
            $lines[] = "- GST {$g['period_key']}: {$g['status']} | payable ₹" . number_format((float)$g['net_payable'], 2);
        }
        return implode("\n", $lines);
    }

    private function ctxAccounting(): string
    {
        $tid = $this->tid();
        $byType = $this->safeFetchAll(
            "SELECT type, COUNT(*) AS cnt, SUM(is_active = 1) AS active
             FROM accounts WHERE tenant_id = ?
             GROUP BY type ORDER BY FIELD(type, 'asset', 'liability', 'equity', 'income', 'expense')", [$tid]
        );
        $balances = $this->safeFetchAll(
            "SELECT a.code, a.name, a.type,
                    COALESCE(SUM(jl.debit),0) AS debit,
                    COALESCE(SUM(jl.credit),0) AS credit
             FROM accounts a
             LEFT JOIN journal_lines jl ON jl.account_id = a.account_id AND jl.tenant_id = a.tenant_id
             WHERE a.tenant_id = ? AND a.is_active = 1
             GROUP BY a.account_id, a.code, a.name, a.type
             ORDER BY a.code ASC LIMIT 8", [$tid]
        );
        if (!$byType && !$balances) return '';
        $lines = ['## Accounting'];
        foreach ($byType as $t) {
            $lines[] = "- {$t['type']}: {$t['active']} active / {$t['cnt']} total";
        }
        foreach ($balances as $b) {
            $balance = (float)$b['debit'] - (float)$b['credit'];
            $lines[] = "- {$b['code']} {$b['name']} ({$b['type']}): balance ₹" . number_format($balance, 2);
        }
        return implode("\n", $lines);
    }

    private function ctxAdvanceRegister(): string
    {
        $tid = $this->tid();
        $summary = $this->safeFetch(
            "SELECT COUNT(*) AS cnt, COALESCE(SUM(amount),0) AS total
             FROM employee_advances WHERE tenant_id = ?", [$tid]
        );
        $recent = $this->safeFetchAll(
            "SELECT a.advance_date, a.payroll_month, a.amount, e.employee_key, e.name
             FROM employee_advances a
             JOIN employees e ON e.employee_key = a.employee_key AND e.tenant_id = a.tenant_id
             WHERE a.tenant_id = ?
             ORDER BY a.advance_date DESC, a.advance_id DESC LIMIT 8", [$tid]
        );
        if (!$summary && !$recent) return '';
        $lines = ['## Advance Register'];
        $lines[] = '- Advances recorded: ' . (int)($summary['cnt'] ?? 0)
            . ' | outstanding total ₹' . number_format((float)($summary['total'] ?? 0), 2);
        foreach ($recent as $r) {
            $lines[] = "- {$r['name']} ({$r['employee_key']}) | ₹" . number_format((float)$r['amount'], 2)
                . " | {$r['advance_date']} | payroll {$r['payroll_month']}";
        }
        return implode("\n", $lines);
    }

    private function ctxCashSummary(): string
    {
        $tid = $this->tid();
        $cash = $this->safeFetch(
            "SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE 0 END),0) AS cash_in,
                    COALESCE(SUM(CASE WHEN direction = 'out' THEN amount ELSE 0 END),0) AS cash_out
             FROM payments
             WHERE tenant_id = ? AND status = 'posted'
               AND MONTH(paid_on) = MONTH(CURDATE()) AND YEAR(paid_on) = YEAR(CURDATE())", [$tid]
        );
        $payable = $this->safeFetch(
            "SELECT COALESCE(SUM(GREATEST(total - COALESCE(amount_paid,0),0)),0) AS v
             FROM vendor_bills WHERE tenant_id = ? AND status <> 'void' AND payment_status <> 'paid'", [$tid]
        );
        if (!$cash && !$payable) return '';
        $lines = ['## Cash Summary (this month)'];
        if ($cash) {
            $in = (float)$cash['cash_in'];
            $out = (float)$cash['cash_out'];
            $lines[] = '- Posted cash in: ₹' . number_format($in, 2);
            $lines[] = '- Posted cash out: ₹' . number_format($out, 2);
            $lines[] = '- Net cash movement: ₹' . number_format($in - $out, 2);
        }
        if ($payable) {
            $lines[] = '- Outstanding vendor payables: ₹' . number_format((float)$payable['v'], 2);
        }
        return implode("\n", $lines);
    }

    private function ctxPayrollRuns(): string
    {
        $tid = $this->tid();
        $rows = $this->safeFetchAll(
            "SELECT month, run_status, working_days, employee_count, total_gross,
                    total_deductions, total_net_pay, reviewed_at, approved_at, paid_at, locked_at
             FROM payroll_runs WHERE tenant_id = ?
             ORDER BY month DESC, run_id DESC LIMIT 8", [$tid]
        );
        if (!$rows) return '';
        $lines = ['## Payroll Runs'];
        foreach ($rows as $r) {
            $lines[] = "- {$r['month']}: {$r['run_status']} | {$r['employee_count']} employees"
                . ' | gross ₹' . number_format((float)$r['total_gross'], 2)
                . ' | deductions ₹' . number_format((float)$r['total_deductions'], 2)
                . ' | net ₹' . number_format((float)$r['total_net_pay'], 2);
        }
        return implode("\n", $lines);
    }

    private function ctxEmployees(): string
    {
        $tid = $this->tid();
        $departments = $this->safeFetchAll(
            "SELECT COALESCE(NULLIF(department,''),'Unassigned') AS department,
                    COUNT(*) AS cnt, SUM(is_active = 1) AS active
             FROM employees WHERE tenant_id = ? GROUP BY department ORDER BY active DESC", [$tid]
        );
        $employees = $this->safeFetchAll(
            "SELECT employee_key, name, department, designation, joined_at
             FROM employees WHERE tenant_id = ? AND is_active = 1
             ORDER BY department, name LIMIT 25", [$tid]
        );
        if (!$departments && !$employees) return '';
        $lines = ['## Employees'];
        foreach ($departments as $d) {
            $lines[] = "- {$d['department']}: {$d['active']} active / {$d['cnt']} total";
        }
        if ($employees) {
            $lines[] = 'Active employee directory:';
            foreach ($employees as $e) {
                $lines[] = "- {$e['employee_key']} | {$e['name']} | "
                    . ($e['department'] ?: 'Unassigned') . ' | ' . ($e['designation'] ?: 'N/A');
            }
        }
        return implode("\n", $lines);
    }

    private function ctxLeave(): string
    {
        $tid = $this->tid();
        $requests = $this->safeFetchAll(
            "SELECT stage, COUNT(*) AS cnt
             FROM workflows WHERE tenant_id = ? AND type = 'Leave Request'
             GROUP BY stage ORDER BY cnt DESC", [$tid]
        );
        $leaveDays = $this->safeFetchAll(
            "SELECT e.employee_key, e.name, COUNT(*) AS leave_days
             FROM attendance a
             JOIN employees e ON e.employee_key = a.employee_key AND e.tenant_id = a.tenant_id
             WHERE a.tenant_id = ? AND a.status = 'Leave'
               AND MONTH(a.date) = MONTH(CURDATE()) AND YEAR(a.date) = YEAR(CURDATE())
             GROUP BY e.employee_key, e.name ORDER BY leave_days DESC LIMIT 15", [$tid]
        );
        if (!$requests && !$leaveDays) return '';
        $lines = ['## Leave'];
        if ($requests) {
            $lines[] = 'Leave requests: ' . implode(', ', array_map(
                fn($r) => "{$r['stage']} {$r['cnt']}", $requests
            ));
        }
        foreach ($leaveDays as $r) {
            $lines[] = "- {$r['name']} ({$r['employee_key']}): {$r['leave_days']} leave day(s) this month";
        }
        return implode("\n", $lines);
    }

    private function ctxCustomerHealth(): string
    {
        $tid = $this->tid();
        $segments = $this->safeFetchAll(
            "SELECT segment, payment_behavior, COUNT(*) AS cnt,
                    COALESCE(SUM(total_spend),0) AS spend, COALESCE(SUM(outstanding),0) AS outstanding
             FROM customer_metrics WHERE tenant_id = ?
             GROUP BY segment, payment_behavior ORDER BY spend DESC", [$tid]
        );
        $risk = $this->safeFetchAll(
            "SELECT u.name, u.company_name, cm.segment, cm.total_spend, cm.outstanding,
                    cm.avg_payment_days, cm.last_order_date, cm.payment_behavior
             FROM customer_metrics cm
             JOIN users u ON u.user_id = cm.customer_id AND u.tenant_id = cm.tenant_id
             WHERE cm.tenant_id = ? AND (
                 cm.churn_risk = 1 OR cm.outstanding > 0
                 OR (cm.last_order_date IS NOT NULL AND cm.last_order_date < DATE_SUB(CURDATE(), INTERVAL 90 DAY))
             )
             ORDER BY cm.churn_risk DESC, cm.outstanding DESC, cm.total_spend DESC LIMIT 10", [$tid]
        );
        if (!$segments && !$risk) return '';
        $lines = ['## Customer Health'];
        foreach ($segments as $s) {
            $lines[] = "- {$s['segment']} / {$s['payment_behavior']}: {$s['cnt']} customers"
                . ' | spend ₹' . number_format((float)$s['spend'], 2)
                . ' | outstanding ₹' . number_format((float)$s['outstanding'], 2);
        }
        foreach ($risk as $r) {
            $lines[] = '- Attention: ' . ($r['company_name'] ?: $r['name'])
                . " | {$r['segment']} / {$r['payment_behavior']}"
                . ' | last order ' . ($r['last_order_date'] ?: 'N/A');
        }
        return implode("\n", $lines);
    }

    private function ctxCrmLeads(): string
    {
        $tid = $this->tid();
        $stats = $this->safeFetchAll(
            "SELECT status, source, COUNT(*) AS cnt FROM crm_leads
             WHERE tenant_id = ? GROUP BY status, source ORDER BY cnt DESC", [$tid]
        );
        $recent = $this->safeFetchAll(
            "SELECT name, company_name, source, status, created_at
             FROM crm_leads WHERE tenant_id = ?
             ORDER BY created_at DESC, lead_id DESC LIMIT 10", [$tid]
        );
        if (!$stats && !$recent) return '';
        $lines = ['## CRM Leads'];
        foreach ($stats as $s) {
            $lines[] = '- ' . ($s['source'] ?: 'unknown source') . " / {$s['status']}: {$s['cnt']}";
        }
        foreach ($recent as $r) {
            $lines[] = "- {$r['name']} | " . ($r['company_name'] ?: 'N/A')
                . " | {$r['status']} | " . ($r['source'] ?: 'unknown') . " | {$r['created_at']}";
        }
        return implode("\n", $lines);
    }

    private function ctxCrmDeals(): string
    {
        $tid = $this->tid();
        $rows = $this->safeFetchAll(
            "SELECT d.title, d.stage, d.value, d.probability, d.expected_close_date,
                    u.name AS customer_name
             FROM crm_deals d
             LEFT JOIN users u ON u.user_id = d.customer_id AND u.tenant_id = d.tenant_id
             WHERE d.tenant_id = ?
             ORDER BY FIELD(d.stage,'negotiation','proposal','qualification','won','lost'),
                      d.value DESC LIMIT 15", [$tid]
        );
        if (!$rows) return '';
        $lines = ['## CRM Deals'];
        foreach ($rows as $r) {
            $lines[] = "- {$r['title']} | {$r['stage']} | ₹" . number_format((float)$r['value'], 2)
                . " | {$r['probability']}% | " . ($r['customer_name'] ?: 'No customer')
                . ' | expected ' . ($r['expected_close_date'] ?: 'N/A');
        }
        return implode("\n", $lines);
    }

    private function ctxCrmPipeline(): string
    {
        $tid = $this->tid();
        $rows = $this->safeFetchAll(
            "SELECT stage, COUNT(*) AS cnt, COALESCE(SUM(value),0) AS value,
                    COALESCE(SUM(value * probability / 100),0) AS weighted_value
             FROM crm_deals WHERE tenant_id = ?
             GROUP BY stage ORDER BY FIELD(stage,'qualification','proposal','negotiation','won','lost')", [$tid]
        );
        if (!$rows) return '';
        $lines = ['## CRM Pipeline'];
        foreach ($rows as $r) {
            $lines[] = "- {$r['stage']}: {$r['cnt']} deals | ₹"
                . number_format((float)$r['value'], 2) . ' gross | ₹'
                . number_format((float)$r['weighted_value'], 2) . ' weighted';
        }
        return implode("\n", $lines);
    }

    private function ctxQuoteRequests(): string
    {
        $tid = $this->tid();
        $stats = $this->safeFetchAll(
            "SELECT status, COUNT(*) AS cnt FROM quotes
             WHERE tenant_id = ? GROUP BY status ORDER BY cnt DESC", [$tid]
        );
        $recent = $this->safeFetchAll(
            "SELECT quote_number, name, product, quantity_per_month, quoted_price, status, created_at
             FROM quotes WHERE tenant_id = ?
             ORDER BY created_at DESC, quote_id DESC LIMIT 10", [$tid]
        );
        if (!$stats && !$recent) return '';
        $lines = ['## Quote Requests / Enquiries'];
        foreach ($stats as $s) {
            $lines[] = "- {$s['status']}: {$s['cnt']}";
        }
        foreach ($recent as $r) {
            $lines[] = "- #{$r['quote_number']} | {$r['name']} | "
                . ($r['product'] ?: 'Product not specified') . ' | qty '
                . ($r['quantity_per_month'] ?? 'N/A') . ' | quoted '
                . ($r['quoted_price'] ?: 'N/A') . " | {$r['status']}";
        }
        return implode("\n", $lines);
    }

    private function ctxSalesDocuments(): string
    {
        $tid = $this->tid();
        $stats = $this->safeFetchAll(
            "SELECT document_type, status, COUNT(*) AS cnt, COALESCE(SUM(total),0) AS total
             FROM sales_documents WHERE tenant_id = ?
             GROUP BY document_type, status ORDER BY document_type, cnt DESC", [$tid]
        );
        $recent = $this->safeFetchAll(
            "SELECT document_type, document_number, customer_name, total, status,
                    document_date, valid_until
             FROM sales_documents WHERE tenant_id = ?
             ORDER BY document_date DESC, document_id DESC LIMIT 10", [$tid]
        );
        if (!$stats && !$recent) return '';
        $lines = ['## Sales Quotations / Proformas'];
        foreach ($stats as $s) {
            $lines[] = "- {$s['document_type']} / {$s['status']}: {$s['cnt']} (₹"
                . number_format((float)$s['total'], 2) . ')';
        }
        foreach ($recent as $r) {
            $lines[] = "- #{$r['document_number']} | {$r['document_type']} | {$r['customer_name']}"
                . ' | ₹' . number_format((float)$r['total'], 2) . " | {$r['status']}"
                . ' | valid until ' . ($r['valid_until'] ?: 'N/A');
        }
        return implode("\n", $lines);
    }

    private function ctxMeetings(): string
    {
        $tid = $this->tid();
        $upcoming = $this->safeFetchAll(
            "SELECT title, date, time, location, agenda, attendees, action_items
             FROM meetings WHERE tenant_id = ? AND date >= CURDATE()
             ORDER BY date ASC, time ASC LIMIT 12", [$tid]
        );
        $overdueActions = $this->safeFetchAll(
            "SELECT title, date, action_items FROM meetings
             WHERE tenant_id = ? AND action_items IS NOT NULL AND action_items <> '[]'
             ORDER BY date DESC LIMIT 10", [$tid]
        );
        if (!$upcoming && !$overdueActions) return '';
        $lines = ['## Meetings'];
        foreach ($upcoming as $r) {
            $attendees = json_decode((string)($r['attendees'] ?? '[]'), true);
            $lines[] = "- {$r['date']} " . substr((string)$r['time'], 0, 5)
                . " | {$r['title']} | " . ($r['location'] ?: 'No location')
                . ' | attendees ' . (is_array($attendees) ? count($attendees) : 0)
                . ' | agenda: ' . ($r['agenda'] ?: 'N/A');
        }
        $openActions = [];
        foreach ($overdueActions as $meeting) {
            $actions = json_decode((string)$meeting['action_items'], true);
            if (!is_array($actions)) continue;
            foreach ($actions as $action) {
                $status = strtolower((string)($action['status'] ?? ''));
                if (in_array($status, ['done', 'completed'], true)) continue;
                $openActions[] = ($action['description'] ?? 'Untitled action')
                    . ' | owner ' . ($action['ownerId'] ?? 'N/A')
                    . ' | due ' . ($action['dueDate'] ?? 'N/A')
                    . " | meeting {$meeting['title']}";
                if (count($openActions) >= 8) break 2;
            }
        }
        foreach ($openActions as $action) {
            $lines[] = "- Open action: $action";
        }
        return implode("\n", $lines);
    }

    private function ctxDealers(): string
    {
        $tid = $this->tid();
        $summary = $this->safeFetch(
            "SELECT COUNT(*) AS total, SUM(is_active = 1) AS active,
                    SUM(approval_status = 'pending') AS pending
             FROM users WHERE tenant_id = ? AND user_type = 'dealer'", [$tid]
        );
        $rows = $this->safeFetchAll(
            "SELECT u.name, u.company_name, u.is_active, u.approval_status,
                    COUNT(DISTINCT dc.dealer_customer_id) AS customers,
                    COUNT(DISTINCT dpl.price_list_id) AS price_lists
             FROM users u
             LEFT JOIN dealer_customers dc
               ON dc.dealer_id = u.user_id AND dc.tenant_id = u.tenant_id
             LEFT JOIN dealer_price_lists dpl
               ON dpl.dealer_id = u.user_id AND dpl.tenant_id = u.tenant_id AND dpl.is_active = 1
             WHERE u.tenant_id = ? AND u.user_type = 'dealer'
             GROUP BY u.user_id
             ORDER BY u.name ASC LIMIT 12", [$tid]
        );
        if (!$summary && !$rows) return '';
        $lines = ['## Dealers'];
        $lines[] = '- Total: ' . (int)($summary['total'] ?? 0)
            . ', active: ' . (int)($summary['active'] ?? 0)
            . ', pending approval: ' . (int)($summary['pending'] ?? 0);
        foreach ($rows as $r) {
            $lines[] = '- ' . ($r['company_name'] ?: $r['name'])
                . " | {$r['customers']} customers | {$r['price_lists']} price lists"
                . " | {$r['approval_status']}";
        }
        return implode("\n", $lines);
    }

    private function ctxGstCompliance(): string
    {
        $tid = $this->tid();
        $periods = $this->safeFetchAll(
            "SELECT period_key, sales_taxable, sales_cgst, sales_sgst, sales_igst,
                    input_tax, net_payable, status, filed_on, reference_no
             FROM gst_compliance_periods WHERE tenant_id = ?
             ORDER BY period_key DESC LIMIT 8", [$tid]
        );
        if (!$periods) return '';
        $lines = ['## GST Compliance'];
        foreach ($periods as $r) {
            $lines[] = "- {$r['period_key']}: {$r['status']} | taxable ₹"
                . number_format((float)$r['sales_taxable'], 2)
                . ' | output ₹' . number_format(
                    (float)$r['sales_cgst'] + (float)$r['sales_sgst'] + (float)$r['sales_igst'], 2
                )
                . ' | input ₹' . number_format((float)$r['input_tax'], 2)
                . ' | net payable ₹' . number_format((float)$r['net_payable'], 2);
        }
        return implode("\n", $lines);
    }

    private function ctxProducts(): string
    {
        $tid = $this->tid();
        $summary = $this->safeFetch(
            "SELECT COUNT(*) AS total, SUM(is_available = 1) AS available
             FROM products WHERE tenant_id = ? AND is_deleted = 0", [$tid]
        );
        $rows = $this->safeFetchAll(
            "SELECT product_name, product_type, category, base_price, unit, is_available
             FROM products WHERE tenant_id = ? AND is_deleted = 0
             ORDER BY is_available DESC, product_name ASC LIMIT 20", [$tid]
        );
        if (!$summary && !$rows) return '';
        $lines = ['## Products'];
        $lines[] = '- Total: ' . (int)($summary['total'] ?? 0)
            . ', available: ' . (int)($summary['available'] ?? 0);
        foreach ($rows as $r) {
            $lines[] = "- {$r['product_name']} | {$r['product_type']} | "
                . ($r['category'] ?: 'Uncategorised') . ' | ₹'
                . number_format((float)$r['base_price'], 2) . '/'
                . ($r['unit'] ?: 'unit') . ' | ' . ((int)$r['is_available'] === 1 ? 'available' : 'inactive');
        }
        return implode("\n", $lines);
    }

    private function ctxPricing(): string
    {
        $tid = $this->tid();
        $configs = $this->safeFetchAll(
            "SELECT p.product_name, pc.size, pc.purpose, pc.sub_purpose, pc.price
             FROM product_configurations pc
             JOIN products p ON p.product_id = pc.product_id AND p.tenant_id = pc.tenant_id
             WHERE pc.tenant_id = ? AND pc.is_available = 1 AND p.is_deleted = 0
             ORDER BY p.product_name, pc.size, pc.purpose LIMIT 30", [$tid]
        );
        $dealerPrices = $this->safeFetchAll(
            "SELECT u.name AS dealer_name, dpl.name AS price_list_name,
                    p.product_name, dpi.unit_price, dpl.is_default
             FROM dealer_price_items dpi
             JOIN dealer_price_lists dpl
               ON dpl.price_list_id = dpi.price_list_id AND dpl.tenant_id = dpi.tenant_id
             JOIN users u ON u.user_id = dpl.dealer_id AND u.tenant_id = dpl.tenant_id
             JOIN products p ON p.product_id = dpi.product_id AND p.tenant_id = dpi.tenant_id
             WHERE dpi.tenant_id = ? AND dpl.is_active = 1
             ORDER BY u.name, dpl.is_default DESC, p.product_name LIMIT 25", [$tid]
        );
        if (!$configs && !$dealerPrices) {
            return $this->ctxProducts();
        }
        $lines = ['## Product Pricing'];
        foreach ($configs as $r) {
            $variant = trim(implode(' / ', array_filter([$r['size'], $r['purpose'], $r['sub_purpose']])));
            $lines[] = "- {$r['product_name']}" . ($variant !== '' ? " | $variant" : '')
                . ' | ₹' . number_format((float)$r['price'], 2);
        }
        foreach ($dealerPrices as $r) {
            $lines[] = "- Dealer {$r['dealer_name']} | {$r['price_list_name']} | {$r['product_name']}"
                . ' | ₹' . number_format((float)$r['unit_price'], 2)
                . ((int)$r['is_default'] === 1 ? ' | default list' : '');
        }
        return implode("\n", $lines);
    }

    // ── Groq wrappers ───────────────────────────────────────────────────────────

    private function callGroq(array $messages, int $maxTokens): string
    {
        try {
            return GroqClient::chat($messages, $maxTokens);
        } catch (\Throwable $e) {
            error_log('[Chat] Groq error: ' . $e->getMessage());
            Response::error('AI service unavailable. Please try again.', 503);
        }
    }

    // ── Misc helpers ────────────────────────────────────────────────────────────

    private function deriveTitle(string $message): string
    {
        $t = trim(preg_replace('/\s+/', ' ', $message) ?? $message);
        return mb_substr($t, 0, 60);
    }

    /** Fetch that never throws (missing table on a tenant ⇒ empty result). */
    private function safeFetch(string $sql, array $params): ?array
    {
        try {
            return Database::fetch($sql, $params);
        } catch (\Throwable $e) {
            error_log('[Chat] query skipped: ' . $e->getMessage());
            return null;
        }
    }

    private function safeFetchAll(string $sql, array $params): array
    {
        try {
            return Database::fetchAll($sql, $params);
        } catch (\Throwable $e) {
            error_log('[Chat] query skipped: ' . $e->getMessage());
            return [];
        }
    }
}
