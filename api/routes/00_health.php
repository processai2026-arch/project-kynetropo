<?php
/** @var Router $router */

$router->get('/health', [HealthController::class, 'show'], 'unscoped');
