<?php
/** @var Router $router */

// Notifications
$router->get('/admin/notifications',           [AdminNotificationController::class, 'index'],   'admin');
