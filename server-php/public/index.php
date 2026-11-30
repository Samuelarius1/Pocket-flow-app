<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/Api.php';

try {
    (new PocketFlowApi())->run();
} catch (Throwable $error) {
    error_log('[PocketFlow API] ' . $error->getMessage());
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode(['error' => 'The PocketFlow service could not complete this request.']);
}
