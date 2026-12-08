<?php
declare(strict_types=1);

/**
 * Website enquiries, inside the sales module.
 *
 *   GET  /admin/sales/enquiries              — list (status tab, kind, search)
 *   GET  /admin/sales/enquiries/counts       — per-status counts; `new` is the badge
 *   GET  /admin/sales/enquiries/{id}         — one enquiry
 *   POST /admin/sales/enquiries/{id}/convert — make it a sales lead (idempotent)
 *   PUT  /admin/sales/enquiries/{id}/status  — new / dismissed / spam
 *
 * Reading needs sales.leads.view and acting needs sales.leads.create: an
 * enquiry is a lead that has not been entered yet, so whoever can see and add
 * leads works this list too.
 */
class AdminSalesEnquiryController
{
    private const SETTABLE = ['new', 'dismissed', 'spam'];

    public function index(Request $request): void
    {
        SalesPermissions::enforce($request->user, 'sales.leads.view');

        $result = WebsiteEnquiry::all(Database::tenantId(), [
            'status' => (string)$request->query('status', 'new'),
            'kind'   => (string)$request->query('kind', ''),
            'search' => (string)$request->query('search', ''),
        ], (int)$request->query('page', 1), (int)$request->query('limit', 50));

        Response::paginated($result['rows'], $result['pagination']);
    }

    public function counts(Request $request): void
    {
        SalesPermissions::enforce($request->user, 'sales.leads.view');
        Response::success(WebsiteEnquiry::counts(Database::tenantId()));
    }

    public function show(Request $request): void
    {
        SalesPermissions::enforce($request->user, 'sales.leads.view');

        $enquiry = WebsiteEnquiry::find(Database::tenantId(), (int)$request->param('id'));
        if (!$enquiry) {
            Response::error('Enquiry not found', 404);
        }
        Response::success($enquiry);
    }

    /**
     * Creates the sales lead the way AdminSalesLeadController::store does
     * (owned by whoever converts it, source Website, the enquiry in the notes),
     * then links it back. Converting twice answers with the lead already made.
     */
    public function convert(Request $request): void
    {
        SalesPermissions::enforce($request->user, 'sales.leads.create');

        $tenantId = Database::tenantId();
        $id       = (int)$request->param('id');
        $userId   = isset($request->user['user_id']) ? (int)$request->user['user_id'] : null;

        Database::beginTransaction();
        try {
            // Locked so two people pressing Convert at once make one lead.
            $row = Database::fetch(
                'SELECT * FROM website_enquiries WHERE id = ? AND tenant_id = ? LIMIT 1 FOR UPDATE',
                [$id, $tenantId]
            );
            if (!$row) {
                Database::rollBack();
                Response::error('Enquiry not found', 404);
            }

            if (!empty($row['lead_id']) && SalesLead::findRaw((int)$row['lead_id'])) {
                Database::rollBack();
                Response::success([
                    'enquiry' => WebsiteEnquiry::find($tenantId, $id),
                    'lead'    => SalesLead::find((int)$row['lead_id']),
                    'created' => false,
                ], 'Already converted');
            }

            $kindLabel = WebsiteEnquiry::kindLabel((string)$row['kind']);
            $name      = (string)$row['name'];

            $notes = 'Website enquiry: ' . $kindLabel;
            if (!empty($row['page'])) {
                $notes .= "\nPage: " . $row['page'];
            }
            $notes .= "\nReceived: " . date('j M Y, g:i A', strtotime((string)$row['created_at']));
            if (trim((string)($row['message'] ?? '')) !== '') {
                $notes .= "\n\n" . trim((string)$row['message']);
            }

            $leadId = SalesLead::create([
                'name'           => $name,
                'company'        => (string)$row['company'],
                'contact_person' => $name,
                'phone'          => (string)$row['phone'],
                'email'          => (string)$row['email'],
                'source'         => 'website',
                'assigned_to'    => $userId,
                'status'         => 'new',
                'temperature'    => 'warm',
                'notes'          => $notes,
                // The day they reached out, not the day someone got to the list.
                'acquired_on'    => date('Y-m-d', strtotime((string)$row['created_at'])),
            ], $userId);

            SalesActivity::log($leadId, 'lead_created', 'Lead created from website enquiry', $request->user,
                $name . ' — ' . $kindLabel);

            WebsiteEnquiry::markConverted($tenantId, $id, $leadId, $userId);

            Database::commit();
        } catch (Throwable $e) {
            if (Database::getInstance()->inTransaction()) {
                Database::rollBack();
            }
            throw $e;
        }

        Response::success([
            'enquiry' => WebsiteEnquiry::find($tenantId, $id),
            'lead'    => SalesLead::find($leadId),
            'created' => true,
        ], 'Lead created', 201);
    }

    public function setStatus(Request $request): void
    {
        SalesPermissions::enforce($request->user, 'sales.leads.create');

        $tenantId = Database::tenantId();
        $id       = (int)$request->param('id');

        $status = strtolower(trim((string)$request->input('status', '')));
        if (!in_array($status, self::SETTABLE, true)) {
            Response::error('Invalid status. Allowed: ' . implode(', ', self::SETTABLE), 422);
        }

        $enquiry = WebsiteEnquiry::find($tenantId, $id);
        if (!$enquiry) {
            Response::error('Enquiry not found', 404);
        }
        if ($enquiry['status'] === 'converted') {
            Response::error('This enquiry is already a lead. Open the lead to change it.', 409);
        }

        WebsiteEnquiry::setStatus($tenantId, $id, $status,
            isset($request->user['user_id']) ? (int)$request->user['user_id'] : null);

        Response::success(WebsiteEnquiry::find($tenantId, $id), 'Enquiry updated');
    }
}
