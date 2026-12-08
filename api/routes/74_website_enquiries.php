<?php
/** @var Router $router */

// ─── Website enquiries ────────────────────────────────────────────────────────
// Public: the websites post their forms here, and Cal.com posts booked
// meetings. No auth; PublicEnquiryController rate limits the form, checks the
// Cal.com signature, and writes to the tenant in WEBSITE_ENQUIRY_TENANT_ID.
// api/index.php lets the kynetropo.com origins call /public/enquiries (CORS).
$router->post('/public/enquiries/calcom',                [PublicEnquiryController::class, 'calcom']);
$router->post('/public/enquiries',                       [PublicEnquiryController::class, 'store']);

// Admin: the sales team reviews them and converts them into leads
// (static segments registered before {id}).
$router->get('/admin/sales/enquiries',                   [AdminSalesEnquiryController::class, 'index'],     'admin');
$router->get('/admin/sales/enquiries/counts',            [AdminSalesEnquiryController::class, 'counts'],    'admin');
$router->get('/admin/sales/enquiries/{id}',              [AdminSalesEnquiryController::class, 'show'],      'admin');
$router->post('/admin/sales/enquiries/{id}/convert',     [AdminSalesEnquiryController::class, 'convert'],   'admin');
$router->put('/admin/sales/enquiries/{id}/status',       [AdminSalesEnquiryController::class, 'setStatus'], 'admin');
