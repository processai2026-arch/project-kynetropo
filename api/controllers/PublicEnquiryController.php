<?php
declare(strict_types=1);

/**
 * PublicEnquiryController — PUBLIC endpoints the websites call. No auth.
 *
 *   POST /public/enquiries         — a form on kynetropo.com (pricing unlock,
 *                                    demo request, contact form)
 *   POST /public/enquiries/calcom  — Cal.com "booking created" webhook
 *
 * Both write to the one tenant named by WEBSITE_ENQUIRY_TENANT_ID in .env and
 * answer 503 when it is not set. The form endpoint is rate limited per IP and
 * per email and has a honeypot field (`website`); the webhook is authenticated
 * by Cal.com's HMAC signature instead.
 */
class PublicEnquiryController
{
    private const IP_MAX         = 5;
    private const IP_WINDOW      = 600;      // 5 per IP per 10 minutes
    private const EMAIL_MAX      = 20;
    private const EMAIL_WINDOW   = 86400;    // 20 per email per day

    /** POST /public/enquiries */
    public function store(Request $request): void
    {
        $tenantId = $this->bootTenant();

        RateLimitMiddleware::limit($request->ip(), 'enquiry_ip', self::IP_MAX, self::IP_WINDOW);

        $body = $request->body();

        // Honeypot: a field people never see. A bot that fills it gets the same
        // answer a person would, so it has nothing to learn from, and nothing
        // is stored.
        $honeypot = $body['website'] ?? '';
        if (!is_string($honeypot) || trim($honeypot) !== '') {
            Response::success(['id' => random_int(1000, 99999)], 'Enquiry received', 201);
        }

        $kind = $this->text($body, 'kind');
        if (!in_array($kind, WebsiteEnquiry::FORM_KINDS, true)) {
            Response::error('Unknown enquiry type. Allowed: ' . implode(', ', WebsiteEnquiry::FORM_KINDS), 422);
        }

        $name = $this->oneLine($this->text($body, 'name'));
        if (mb_strlen($name) < 2 || mb_strlen($name) > 100) {
            Response::error('Please enter your name (2 to 100 characters).', 422);
        }

        $email = strtolower($this->text($body, 'email'));
        if ($email === '' || strlen($email) > 190 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Response::error('Please enter a valid email address.', 422);
        }

        $phone = $this->oneLine($this->text($body, 'phone'));
        if (mb_strlen($phone) > 30 || !preg_match('/^[0-9 +\-()]*$/', $phone)) {
            Response::error('Please enter a valid phone number (digits, spaces, + - and brackets only).', 422);
        }

        $company = $this->oneLine($this->text($body, 'company'));
        if (mb_strlen($company) > 150) {
            Response::error('Company name can be at most 150 characters.', 422);
        }

        $message = $this->text($body, 'message');
        $message = trim((string)preg_replace('/[^\P{C}\n\t]/u', '', str_replace("\r\n", "\n", $message)));
        if (mb_strlen($message) > 2000) {
            Response::error('Message can be at most 2000 characters.', 422);
        }

        $page = $this->oneLine($this->text($body, 'page'));
        if ($page !== '' && (mb_strlen($page) > 300 || !$this->validPage($page))) {
            Response::error('Invalid page address.', 422);
        }

        RateLimitMiddleware::limit('e:' . substr(hash('sha256', $email), 0, 40), 'enquiry_email', self::EMAIL_MAX, self::EMAIL_WINDOW);

        $id = WebsiteEnquiry::create($tenantId, [
            'kind'       => $kind,
            'name'       => $name,
            'email'      => $email,
            'phone'      => $phone,
            'company'    => $company,
            'message'    => $message,
            'page'       => $page,
            'ip_hash'    => $this->ipHash($request->ip()),
            'user_agent' => $this->oneLine((string)($request->header('User-Agent') ?? '')),
        ]);

        WebsiteEnquiry::notifyNew($tenantId, $id, $name, $kind);

        Response::success(['id' => $id], 'Enquiry received', 201);
    }

    /**
     * POST /public/enquiries/calcom
     *
     * Cal.com signs the raw body with the webhook's secret and sends the hex
     * HMAC-SHA256 in X-Cal-Signature-256. Only BOOKING_CREATED makes an
     * enquiry; every other trigger (including Cal.com's ping test) gets a 200
     * so Cal.com does not retry it. The booking uid is stored, so a delivery
     * that arrives twice makes one enquiry.
     */
    public function calcom(Request $request): void
    {
        $secret = WebsiteEnquiry::env('CALCOM_WEBHOOK_SECRET');
        if ($secret === '') {
            error_log('[PublicEnquiry] CALCOM_WEBHOOK_SECRET is not set; Cal.com webhook refused');
            Response::error('Webhook is not configured', 401);
        }

        $raw       = (string)file_get_contents('php://input');
        $signature = strtolower(trim((string)($request->header('X-Cal-Signature-256') ?? '')));
        $expected  = hash_hmac('sha256', $raw, $secret);
        if ($signature === '' || !hash_equals($expected, $signature)) {
            Response::error('Invalid signature', 401);
        }

        $tenantId = $this->bootTenant();

        $event   = json_decode($raw, true);
        $trigger = is_array($event) ? (string)($event['triggerEvent'] ?? '') : '';
        if ($trigger !== 'BOOKING_CREATED') {
            Response::success(['ignored' => true], 'Event ignored');
        }

        $booking = is_array($event['payload'] ?? null) ? $event['payload'] : [];
        $uid     = trim((string)($booking['uid'] ?? ''));
        if ($uid === '') {
            Response::error('Booking uid missing', 422);
        }

        $existing = WebsiteEnquiry::findByExternalRef($tenantId, $uid);
        if ($existing) {
            Response::success(['id' => (int)$existing['id'], 'duplicate' => true], 'Already received');
        }

        $attendee  = is_array($booking['attendees'][0] ?? null) ? $booking['attendees'][0] : [];
        $responses = is_array($booking['responses'] ?? null) ? $booking['responses'] : [];

        $name  = $this->oneLine((string)($attendee['name'] ?? $this->response($responses, 'name')));
        $email = strtolower($this->oneLine((string)($attendee['email'] ?? $this->response($responses, 'email'))));
        $phone = $this->oneLine((string)(
            $attendee['phoneNumber']
            ?? $this->response($responses, 'attendeePhoneNumber')
            ?? $this->response($responses, 'phone')
            ?? ''
        ));
        // Keep only what the phone column accepts; a malformed number is dropped, not refused.
        if (mb_strlen($phone) > 30 || !preg_match('/^[0-9 +\-()]*$/', $phone)) {
            $phone = '';
        }

        $title = $this->oneLine((string)($booking['title'] ?? ''));
        $start = (string)($booking['startTime'] ?? '');
        $when  = $start !== '' && strtotime($start) !== false ? date('D j M Y, g:i A T', strtotime($start)) : '';
        $notes = trim((string)($booking['additionalNotes'] ?? $this->response($responses, 'notes') ?? ''));

        $message = implode("\n", array_filter([
            $title !== '' ? 'Meeting: ' . $title : 'Meeting booked',
            $when !== '' ? 'Starts: ' . $when : '',
            $notes !== '' ? "\n" . $notes : '',
        ]));

        try {
            $id = WebsiteEnquiry::create($tenantId, [
                'kind'         => 'meeting_booking',
                'name'         => $name !== '' ? $name : 'Cal.com booking',
                'email'        => $email,
                'phone'        => $phone,
                'message'      => $message,
                'external_ref' => $uid,
            ]);
        } catch (PDOException $e) {
            // Two deliveries of the same booking racing each other: the unique
            // key lets one in, and the other answers with its id.
            $existing = WebsiteEnquiry::findByExternalRef($tenantId, $uid);
            if ($existing) {
                Response::success(['id' => (int)$existing['id'], 'duplicate' => true], 'Already received');
            }
            throw $e;
        }

        WebsiteEnquiry::notifyNew($tenantId, $id, $name !== '' ? $name : 'Cal.com booking', 'meeting_booking');

        Response::success(['id' => $id], 'Enquiry received', 201);
    }

    // ── Helpers ─────────────────────────────────────────────────────────────

    /**
     * The tenant website enquiries belong to, made the current tenant so the
     * database connection and notifications follow it. 503 when unset.
     */
    private function bootTenant(): int
    {
        $tenantId = (int)WebsiteEnquiry::env('WEBSITE_ENQUIRY_TENANT_ID');
        if ($tenantId < 1) {
            error_log('[PublicEnquiry] WEBSITE_ENQUIRY_TENANT_ID is not set; website enquiry refused');
            Response::error('Enquiries are not available right now. Please try again later.', 503);
        }

        if (defined('TENANCY_ENABLED') && TENANCY_ENABLED) {
            TenantContext::boot($tenantId);
            if (!TenantContext::has()) {
                error_log("[PublicEnquiry] WEBSITE_ENQUIRY_TENANT_ID=$tenantId matches no tenant; website enquiry refused");
                Response::error('Enquiries are not available right now. Please try again later.', 503);
            }
        } elseif ($tenantId !== Database::tenantId()) {
            // Single-tenant mode scopes every screen to FOUNDING_TENANT_ID, so
            // enquiries saved under any other id would never be seen.
            error_log("[PublicEnquiry] WEBSITE_ENQUIRY_TENANT_ID=$tenantId differs from FOUNDING_TENANT_ID while TENANCY_ENABLED=false; website enquiry refused");
            Response::error('Enquiries are not available right now. Please try again later.', 503);
        }

        return $tenantId;
    }

    /** A body field as a trimmed string; anything that is not a string or number is refused. */
    private function text(array $body, string $key): string
    {
        $value = $body[$key] ?? '';
        if ($value === null) {
            return '';
        }
        if (!is_string($value) && !is_int($value) && !is_float($value)) {
            Response::error("Invalid value for $key.", 422);
        }
        return trim((string)$value);
    }

    /** Control characters (newlines included) out, runs of spaces folded. */
    private function oneLine(string $value): string
    {
        $value = (string)preg_replace('/\p{C}+/u', ' ', $value);
        return trim((string)preg_replace('/\s{2,}/u', ' ', $value));
    }

    /** A path on the site ("/pricing") or a full http(s) URL. */
    private function validPage(string $page): bool
    {
        if (str_starts_with($page, '/') && !str_starts_with($page, '//')) {
            return (bool)preg_match('#^/[^\s<>"]*$#', $page);
        }
        if (!filter_var($page, FILTER_VALIDATE_URL)) {
            return false;
        }
        $scheme = strtolower((string)parse_url($page, PHP_URL_SCHEME));
        return $scheme === 'http' || $scheme === 'https';
    }

    /** Keyed SHA-256 of the IP with the app secret: lets repeats be spotted, never reveals the IP. */
    private function ipHash(string $ip): string
    {
        return hash_hmac('sha256', $ip, JWT_SECRET);
    }

    /** A Cal.com booking-form answer: responses.{key} is either a value or { value: ... }. */
    private function response(array $responses, string $key): ?string
    {
        $v = $responses[$key] ?? null;
        if (is_array($v)) {
            $v = $v['value'] ?? null;
        }
        return is_string($v) && trim($v) !== '' ? trim($v) : null;
    }
}
