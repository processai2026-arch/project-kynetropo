<?php
/** @var Router $router */

// --- Admin Routes (auth = 'admin' -> AuthMiddleware + AdminMiddleware) ---------

// Admin Users
$router->get('/admin/users',                   [AdminUserController::class, 'index'],      'admin');
$router->post('/admin/users',               [AdminUserController::class,    'store'],        'admin');
