<?php
/** @var Router $router */

// Dashboard assistant for authenticated ERP users.
$router->post('/chat',              [ChatController::class, 'send'], 'admin');
$router->get('/chat/history',       [ChatController::class, 'history'], 'admin');
