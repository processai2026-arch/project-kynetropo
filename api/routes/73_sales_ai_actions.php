<?php
// Confirmed CRM actions from the Sales Assistant use these routes.

/** @var Router $router */

$router->post('/admin/crm/leads',                        [AdminCrmController::class, 'leadsStore'],              'admin');
$router->put('/admin/crm/leads/{id}',                    [AdminCrmController::class, 'leadsUpdate'],             'admin');
$router->post('/admin/crm/deals',                        [AdminCrmController::class, 'dealsStore'],              'admin');
$router->put('/admin/crm/deals/{id}',                    [AdminCrmController::class, 'dealsUpdate'],             'admin');
$router->put('/admin/crm/deals/{id}/stage',              [AdminCrmController::class, 'dealsChangeStage'],        'admin');
$router->post('/admin/crm/activities',                   [AdminCrmController::class, 'activitiesStore'],         'admin');
