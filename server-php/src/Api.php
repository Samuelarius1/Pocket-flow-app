<?php
declare(strict_types=1);

final class PocketFlowApi
{
    private PDO $db;
    private array $config;
    private string $userId = '';

    public function __construct()
    {
        $root = dirname(__DIR__);
        $envFile = $root . '/.env';
        if (is_file($envFile)) {
            foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
                $line = trim($line);
                if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) continue;
                [$name, $value] = explode('=', $line, 2);
                $name = trim($name);
                $value = trim(trim($value), "\"'");
                if ($name !== '' && getenv($name) === false) putenv($name . '=' . $value);
            }
        }

        $host = getenv('POCKETFLOW_DB_HOST') ?: '127.0.0.1';
        $port = getenv('POCKETFLOW_DB_PORT') ?: '3306';
        $name = getenv('POCKETFLOW_DB_NAME') ?: 'pocketflow';
        $user = getenv('POCKETFLOW_DB_USER') ?: 'root';
        $password = getenv('POCKETFLOW_DB_PASSWORD') ?: '';
        $charset = getenv('POCKETFLOW_DB_CHARSET') ?: 'utf8mb4';
        $this->config = [
            'appOrigins' => array_values(array_filter(array_map('trim', explode(',', getenv('POCKETFLOW_APP_ORIGINS') ?: '')))),
            'cookieSameSite' => in_array(getenv('POCKETFLOW_COOKIE_SAMESITE'), ['Lax', 'Strict', 'None'], true) ? getenv('POCKETFLOW_COOKIE_SAMESITE') : 'Lax',
            'googleClientId' => getenv('POCKETFLOW_GOOGLE_CLIENT_ID') ?: '',
            'adminEmails' => array_map('strtolower', array_values(array_filter(array_map('trim', explode(',', getenv('POCKETFLOW_ADMIN_EMAILS') ?: ''))))),
            'aiSecret' => getenv('POCKETFLOW_AI_AUTH_SECRET') ?: '',
            'environment' => getenv('POCKETFLOW_ENV') ?: 'production',
        ];
        $this->db = new PDO("mysql:host={$host};port={$port};dbname={$name};charset={$charset}", $user, $password, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_STRINGIFY_FETCHES => false,
        ]);
        $this->db->exec("SET time_zone = '+00:00'");
    }

    public function run(): void
    {
        $this->securityHeaders();
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        if ($origin !== '') {
            if (!$this->originAllowed($origin)) $this->respond(403, ['error' => 'This application origin is not allowed.']);
            header('Access-Control-Allow-Origin: ' . $origin);
            header('Access-Control-Allow-Credentials: true');
            header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
            header('Access-Control-Allow-Headers: Content-Type, Authorization');
            header('Vary: Origin');
        }
        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
            http_response_code(204);
            exit;
        }

        $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
        if ($path === '/health' || $path === '/api/health') {
            if ($method !== 'GET') $this->methodNotAllowed();
            $this->respond(200, ['status' => 'ok']);
        }
        if ($path === '/api/auth/register' && $method === 'POST') $this->register();
        if ($path === '/api/auth/login' && $method === 'POST') $this->login();
        if ($path === '/api/auth/google' && $method === 'POST') $this->googleLogin();
        if ($path === '/api/auth/logout' && $method === 'POST') $this->logout();
        if ($path === '/api/auth/me' && $method === 'GET') $this->me();
        if ($path === '/api/ai-token' && $method === 'POST') $this->createAiToken();
        if ($path === '/api/preferences') {
            $this->requireMethod(['GET', 'PUT']);
            $userId = $this->requireUser();
            if ($method === 'GET') $this->getPreferences($userId);
            $this->putPreferences($userId);
        }
        if ($path === '/api/categories') {
            $this->requireMethod(['GET', 'POST']);
            $userId = $this->requireUser();
            if ($method === 'GET') $this->listCategories($userId);
            $this->createCategory($userId);
        }
        if (preg_match('~^/api/categories/([^/]+)$~', $path, $match)) {
            $this->requireMethod(['DELETE']);
            $this->deleteCategory($this->requireUser(), rawurldecode($match[1]));
        }
        if ($path === '/api/shopping') {
            $this->requireMethod(['GET', 'POST']);
            $userId = $this->requireUser();
            if ($method === 'GET') $this->listShopping($userId);
            $this->createShopping($userId);
        }
        if (preg_match('~^/api/shopping/([^/]+)$~', $path, $match)) {
            $userId = $this->requireUser();
            $id = rawurldecode($match[1]);
            if ($method === 'PUT') $this->updateShopping($userId, $id);
            if ($method === 'DELETE') $this->deleteShopping($userId, $id);
            $this->methodNotAllowed();
        }
        if (preg_match('~^/api/finance/(accounts|transactions|budgets|goals)(?:/([^/]+))?$~', $path, $match)) {
            $resource = $match[1];
            $id = isset($match[2]) ? rawurldecode($match[2]) : null;
            $userId = $this->requireUser();
            if ($method === 'GET' && $id === null) $this->listFinance($userId, $resource);
            if ($method === 'POST' && $id === null) $this->createFinance($userId, $resource);
            if ($method === 'PUT' && $id !== null) $this->updateFinance($userId, $resource, $id);
            if ($method === 'DELETE' && $id !== null) $this->deleteFinance($userId, $resource, $id);
            $this->methodNotAllowed();
        }
        if ($path === '/api/releases/latest' && $method === 'GET') $this->latestRelease();
        if ($path === '/api/admin/releases' && $method === 'POST') $this->publishRelease($this->requireAdmin());
        $this->respond(404, ['error' => 'Route not found.']);
    }

    private function securityHeaders(): void
    {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        header('Referrer-Policy: strict-origin-when-cross-origin');
        header('X-Frame-Options: SAMEORIGIN');
        header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
        if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
            header('Strict-Transport-Security: max-age=63072000');
        }
    }

    private function originAllowed(string $origin): bool
    {
        if (in_array($origin, $this->config['appOrigins'], true)) return true;
        $serverScheme = (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') ? 'https' : 'http';
        $host = $_SERVER['HTTP_HOST'] ?? '';
        return $host !== '' && hash_equals($serverScheme . '://' . $host, $origin);
    }

    private function assertTrustedMutation(): void
    {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        if ($origin !== '' && !$this->originAllowed($origin)) $this->respond(403, ['error' => 'This application origin is not allowed.']);
        $fetchSite = strtolower($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '');
        if ($fetchSite === 'cross-site' && ($origin === '' || !$this->originAllowed($origin))) {
            $this->respond(403, ['error' => 'The request origin could not be verified.']);
        }
    }

    private function requireMethod(array $allowed): void
    {
        if (!in_array($_SERVER['REQUEST_METHOD'] ?? 'GET', $allowed, true)) $this->methodNotAllowed($allowed);
    }

    private function methodNotAllowed(array $allowed = []): never
    {
        if ($allowed) header('Allow: ' . implode(', ', $allowed));
        $this->respond(405, ['error' => 'Method not allowed.']);
    }

    private function respond(int $status, mixed $payload = null): never
    {
        http_response_code($status);
        if ($payload !== null) {
            echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
        }
        exit;
    }

    private function body(): stdClass
    {
        $length = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
        if ($length > 3_200_000) $this->respond(413, ['error' => 'Request body is too large.']);
        $raw = file_get_contents('php://input');
        if (!is_string($raw) || $raw === '') $this->respond(400, ['error' => 'A JSON request body is required.']);
        try {
            $value = json_decode($raw, false, 64, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            $this->respond(400, ['error' => 'The request body must contain valid JSON.']);
        }
        if (!$value instanceof stdClass) $this->respond(400, ['error' => 'The request body must be a JSON object.']);
        return $value;
    }

    private function newId(): string
    {
        return bin2hex(random_bytes(16));
    }

    private function email(string $value): string
    {
        $email = strtolower(trim($value));
        if (strlen($email) > 254 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            $this->respond(400, ['error' => 'Enter a valid email address.']);
        }
        return $email;
    }

    private function rateLimit(string $scope, int $limit, int $seconds): void
    {
        $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
        $bucket = hash('sha256', $scope . '|' . $ip);
        $this->db->beginTransaction();
        try {
            $query = $this->db->prepare('SELECT attempt_count, window_started_at FROM auth_rate_limits WHERE bucket_hash = ? FOR UPDATE');
            $query->execute([$bucket]);
            $row = $query->fetch();
            $now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
            if (!$row || $now->getTimestamp() - (new DateTimeImmutable($row['window_started_at'], new DateTimeZone('UTC')))->getTimestamp() >= $seconds) {
                $write = $this->db->prepare('INSERT INTO auth_rate_limits (bucket_hash, attempt_count, window_started_at) VALUES (?, 1, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE attempt_count = 1, window_started_at = UTC_TIMESTAMP()');
                $write->execute([$bucket]);
            } else {
                if ((int) $row['attempt_count'] >= $limit) {
                    $this->db->commit();
                    $this->respond(429, ['error' => 'Too many attempts. Wait a few minutes and try again.']);
                }
                $write = $this->db->prepare('UPDATE auth_rate_limits SET attempt_count = attempt_count + 1 WHERE bucket_hash = ?');
                $write->execute([$bucket]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            throw $error;
        }
    }

    private function setSession(string $userId): void
    {
        $token = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $expires = new DateTimeImmutable('+30 days', new DateTimeZone('UTC'));
        $stmt = $this->db->prepare('INSERT INTO user_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)');
        $stmt->execute([hash('sha256', $token), $userId, $expires->format('Y-m-d H:i:s')]);
        $secure = $this->config['environment'] === 'production' || (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') || $this->config['cookieSameSite'] === 'None';
        setcookie('pocketflow_session', $token, [
            'expires' => $expires->getTimestamp(),
            'path' => '/',
            'secure' => $secure,
            'httponly' => true,
            'samesite' => $this->config['cookieSameSite'],
        ]);
    }

    private function currentUser(): ?array
    {
        $token = $_COOKIE['pocketflow_session'] ?? '';
        if (!is_string($token) || !preg_match('/^[A-Za-z0-9_-]{40,60}$/', $token)) return null;
        $stmt = $this->db->prepare('SELECT u.id, u.email, u.display_name FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP() LIMIT 1');
        $stmt->execute([hash('sha256', $token)]);
        $user = $stmt->fetch();
        if (!$user) return null;
        $this->userId = (string) $user['id'];
        return $user;
    }

    private function requireUser(): string
    {
        $user = $this->currentUser();
        if (!$user) $this->respond(401, ['error' => 'Sign in to continue.']);
        return (string) $user['id'];
    }

    private function userResponse(array $user): array
    {
        return ['id' => (string) $user['id'], 'email' => (string) $user['email'], 'displayName' => (string) $user['display_name']];
    }

    private function register(): never
    {
        $this->assertTrustedMutation();
        $this->rateLimit('register', 5, 600);
        $input = $this->body();
        $email = $this->email((string) ($input->email ?? ''));
        $password = (string) ($input->password ?? '');
        $displayName = trim((string) ($input->displayName ?? ''));
        if (strlen($password) < 12 || strlen($password) > 72) $this->respond(400, ['error' => 'Use a password between 12 and 72 characters.']);
        if ($displayName === '' || mb_strlen($displayName, 'UTF-8') > 100) $this->respond(400, ['error' => 'Enter a display name up to 100 characters.']);
        $id = $this->newId();
        try {
            $stmt = $this->db->prepare('INSERT INTO users (id, email, display_name, password_hash) VALUES (?, ?, ?, ?)');
            $stmt->execute([$id, $email, $displayName, password_hash($password, PASSWORD_DEFAULT)]);
        } catch (PDOException $error) {
            if (($error->errorInfo[1] ?? null) === 1062) $this->respond(409, ['error' => 'An account with this email already exists.']);
            throw $error;
        }
        $this->setSession($id);
        $this->respond(201, ['id' => $id, 'email' => $email, 'displayName' => $displayName]);
    }

    private function login(): never
    {
        $this->assertTrustedMutation();
        $this->rateLimit('login', 10, 600);
        $input = $this->body();
        $email = $this->email((string) ($input->email ?? ''));
        $stmt = $this->db->prepare('SELECT id, email, display_name, password_hash FROM users WHERE email = ? LIMIT 1');
        $stmt->execute([$email]);
        $user = $stmt->fetch();
        if (!$user || !password_verify((string) ($input->password ?? ''), (string) $user['password_hash'])) {
            $this->respond(401, ['error' => 'Email or password is incorrect.']);
        }
        if (password_needs_rehash((string) $user['password_hash'], PASSWORD_DEFAULT)) {
            $update = $this->db->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
            $update->execute([password_hash((string) $input->password, PASSWORD_DEFAULT), $user['id']]);
        }
        $this->setSession((string) $user['id']);
        $this->respond(200, $this->userResponse($user));
    }

    private function googleLogin(): never
    {
        $this->assertTrustedMutation();
        $this->rateLimit('google-login', 10, 600);
        $input = $this->body();
        $credential = (string) ($input->credential ?? '');
        if ($credential === '' || strlen($credential) > 12_000 || $this->config['googleClientId'] === '') {
            $this->respond(400, ['error' => 'Google sign-in is not configured for this application.']);
        }
        if (!function_exists('curl_init')) $this->respond(503, ['error' => 'Google sign-in requires the PHP cURL extension.']);
        $curl = curl_init('https://oauth2.googleapis.com/tokeninfo?id_token=' . rawurlencode($credential));
        curl_setopt_array($curl, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 6, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2, CURLOPT_HTTPHEADER => ['Accept: application/json']]);
        $raw = curl_exec($curl);
        $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        curl_close($curl);
        $claims = is_string($raw) ? json_decode($raw, false) : null;
        $expires = is_object($claims) ? filter_var($claims->exp ?? null, FILTER_VALIDATE_INT) : false;
        $verified = is_object($claims) && (($claims->email_verified ?? false) === true || ($claims->email_verified ?? '') === 'true');
        if ($status !== 200 || !is_object($claims) || !hash_equals($this->config['googleClientId'], (string) ($claims->aud ?? '')) || !in_array((string) ($claims->iss ?? ''), ['accounts.google.com', 'https://accounts.google.com'], true) || $expires === false || $expires <= time() || !$verified || empty($claims->sub) || empty($claims->email)) {
            $this->respond(401, ['error' => 'Google sign-in could not be verified. Check the OAuth web client ID and authorized browser origins.']);
        }
        $email = $this->email((string) $claims->email);
        $displayName = trim((string) ($claims->name ?? ''));
        $stmt = $this->db->prepare('SELECT id, email, display_name FROM users WHERE email = ? LIMIT 1');
        $stmt->execute([$email]);
        $user = $stmt->fetch();
        if (!$user) {
            $id = $this->newId();
            $displayName = mb_substr($displayName !== '' ? $displayName : strstr($email, '@', true), 0, 100, 'UTF-8');
            $insert = $this->db->prepare('INSERT INTO users (id, email, display_name, password_hash) VALUES (?, ?, ?, ?)');
            $insert->execute([$id, $email, $displayName, password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT)]);
            $user = ['id' => $id, 'email' => $email, 'display_name' => $displayName];
        }
        $this->setSession((string) $user['id']);
        $this->respond(200, $this->userResponse($user));
    }

    private function logout(): never
    {
        $this->assertTrustedMutation();
        $token = $_COOKIE['pocketflow_session'] ?? '';
        if (is_string($token) && preg_match('/^[A-Za-z0-9_-]{40,60}$/', $token)) {
            $stmt = $this->db->prepare('DELETE FROM user_sessions WHERE token_hash = ?');
            $stmt->execute([hash('sha256', $token)]);
        }
        setcookie('pocketflow_session', '', ['expires' => time() - 3600, 'path' => '/', 'secure' => $this->config['environment'] === 'production' || (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') || $this->config['cookieSameSite'] === 'None', 'httponly' => true, 'samesite' => $this->config['cookieSameSite']]);
        $this->respond(200, ['status' => 'ok']);
    }

    private function me(): never
    {
        $user = $this->currentUser();
        if (!$user) $this->respond(401, ['error' => 'Sign in to continue.']);
        $this->respond(200, $this->userResponse($user));
    }

    private function getPreferences(string $userId): never
    {
        $stmt = $this->db->prepare('SELECT payload FROM user_preferences WHERE user_id = ? LIMIT 1');
        $stmt->execute([$userId]);
        $payload = $stmt->fetchColumn();
        if (!is_string($payload)) $this->respond(200, new stdClass());
        $decoded = json_decode($payload);
        if (!$decoded instanceof stdClass) $this->respond(500, ['error' => 'Saved preferences are invalid.']);
        $this->respond(200, $decoded);
    }

    private function putPreferences(string $userId): never
    {
        $this->assertTrustedMutation();
        $input = $this->body();
        $payload = json_encode($input, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        if (strlen($payload) > 2_800_000) $this->respond(413, ['error' => 'Preferences are too large to save.']);
        $stmt = $this->db->prepare('INSERT INTO user_preferences (user_id, payload) VALUES (?, ?) ON DUPLICATE KEY UPDATE payload = VALUES(payload), updated_at = UTC_TIMESTAMP()');
        $stmt->execute([$userId, $payload]);
        $this->respond(200, ['status' => 'saved']);
    }

    private function listCategories(string $userId): never
    {
        $stmt = $this->db->prepare('SELECT id, name, kind, color FROM financial_categories WHERE user_id IS NULL OR user_id = ? ORDER BY kind, name');
        $stmt->execute([$userId]);
        $this->respond(200, ['items' => $stmt->fetchAll()]);
    }

    private function createCategory(string $userId): never
    {
        $this->assertTrustedMutation();
        $input = $this->body();
        $name = trim((string) ($input->name ?? ''));
        $kind = (string) ($input->kind ?? '');
        $color = (string) ($input->color ?? '#0C8B5B');
        if ($name === '' || mb_strlen($name, 'UTF-8') > 60 || !in_array($kind, ['income', 'expense', 'transfer'], true)) $this->respond(400, ['error' => 'Enter a category name and a valid transaction type.']);
        if (!preg_match('/^#[0-9A-Fa-f]{6}$/', $color)) $this->respond(400, ['error' => 'Choose a valid six-digit color.']);
        $duplicate = $this->db->prepare('SELECT 1 FROM financial_categories WHERE kind = ? AND LOWER(name) = LOWER(?) AND (user_id IS NULL OR user_id = ?) LIMIT 1');
        $duplicate->execute([$kind, $name, $userId]);
        if ($duplicate->fetchColumn()) $this->respond(409, ['error' => 'A category with that name already exists.']);
        $id = $this->newId();
        $stmt = $this->db->prepare('INSERT INTO financial_categories (id, user_id, name, kind, color) VALUES (?, ?, ?, ?, ?)');
        $stmt->execute([$id, $userId, $name, $kind, $color]);
        $this->respond(201, ['id' => $id, 'name' => $name, 'kind' => $kind, 'color' => $color]);
    }

    private function deleteCategory(string $userId, string $id): never
    {
        $this->assertTrustedMutation();
        if ($id === '' || strlen($id) > 100) $this->respond(400, ['error' => 'A valid category identifier is required.']);
        $stmt = $this->db->prepare("SELECT payload FROM financial_records WHERE user_id = ? AND resource = 'transactions'");
        $stmt->execute([$userId]);
        foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $payload) {
            $record = json_decode((string) $payload);
            if (($record->categoryId ?? null) === $id) $this->respond(409, ['error' => 'This category is used by a transaction and cannot be removed.']);
        }
        $delete = $this->db->prepare('DELETE FROM financial_categories WHERE user_id = ? AND id = ?');
        $delete->execute([$userId, $id]);
        if ($delete->rowCount() === 0) $this->respond(404, ['error' => 'Custom category not found.']);
        $this->respond(204);
    }

    private function resolveCategory(string $userId, string $categoryId, string $kind): ?string
    {
        if ($categoryId === '' || strlen($categoryId) > 100) return null;
        $stmt = $this->db->prepare('SELECT name FROM financial_categories WHERE id = ? AND kind = ? AND (user_id IS NULL OR user_id = ?) LIMIT 1');
        $stmt->execute([$categoryId, $kind, $userId]);
        $name = $stmt->fetchColumn();
        return is_string($name) ? $name : null;
    }

    private function listShopping(string $userId): never
    {
        $stmt = $this->db->prepare('SELECT id, version, name, quantity, purchased, DATE_FORMAT(updated_at, "%Y-%m-%dT%H:%i:%sZ") AS updatedAt FROM shopping_items WHERE user_id = ? ORDER BY purchased ASC, updated_at DESC, LOWER(name)');
        $stmt->execute([$userId]);
        $items = array_map(static function (array $item): array {
            $item['version'] = (int) $item['version'];
            $item['quantity'] = (int) $item['quantity'];
            $item['purchased'] = (bool) $item['purchased'];
            return $item;
        }, $stmt->fetchAll());
        $this->respond(200, ['items' => $items]);
    }

    private function shoppingInput(stdClass $input, bool $update = false): array
    {
        $name = trim((string) ($input->name ?? ''));
        $quantity = filter_var($input->quantity ?? null, FILTER_VALIDATE_INT);
        $purchased = $input->purchased ?? false;
        $version = filter_var($input->version ?? null, FILTER_VALIDATE_INT);
        if ($name === '' || mb_strlen($name, 'UTF-8') > 120 || $quantity === false || $quantity < 1 || $quantity > 999 || !is_bool($purchased) || ($update && ($version === false || $version < 1))) {
            $this->respond(400, ['error' => 'Enter an item name and a quantity from 1 to 999.']);
        }
        return [$name, $quantity, $purchased, $version === false ? 0 : $version];
    }

    private function createShopping(string $userId): never
    {
        $this->assertTrustedMutation();
        $input = $this->body();
        [$name, $quantity, $purchased] = $this->shoppingInput($input);
        $id = trim((string) ($input->id ?? '')) ?: $this->newId();
        if (strlen($id) > 100) $this->respond(400, ['error' => 'Invalid item identifier.']);
        $stmt = $this->db->prepare('INSERT IGNORE INTO shopping_items (id, user_id, name, quantity, purchased) VALUES (?, ?, ?, ?, ?)');
        $stmt->execute([$id, $userId, $name, $quantity, $purchased ? 1 : 0]);
        if ($stmt->rowCount() === 0) {
            $existing = $this->shoppingRecord($userId, $id);
            if ($existing && $existing['name'] === $name && (int) $existing['quantity'] === $quantity && (bool) $existing['purchased'] === $purchased) $this->respond(200, $existing);
            $this->respond(409, ['error' => 'This item identifier is already in use.']);
        }
        $this->respond(201, $this->shoppingRecord($userId, $id));
    }

    private function shoppingRecord(string $userId, string $id): ?array
    {
        $stmt = $this->db->prepare('SELECT id, version, name, quantity, purchased, DATE_FORMAT(updated_at, "%Y-%m-%dT%H:%i:%sZ") AS updatedAt FROM shopping_items WHERE user_id = ? AND id = ? LIMIT 1');
        $stmt->execute([$userId, $id]);
        $item = $stmt->fetch();
        if (!$item) return null;
        $item['version'] = (int) $item['version'];
        $item['quantity'] = (int) $item['quantity'];
        $item['purchased'] = (bool) $item['purchased'];
        return $item;
    }

    private function updateShopping(string $userId, string $id): never
    {
        $this->assertTrustedMutation();
        $input = $this->body();
        [$name, $quantity, $purchased, $version] = $this->shoppingInput($input, true);
        $stmt = $this->db->prepare('UPDATE shopping_items SET name = ?, quantity = ?, purchased = ?, version = version + 1, updated_at = UTC_TIMESTAMP() WHERE user_id = ? AND id = ? AND version = ?');
        $stmt->execute([$name, $quantity, $purchased ? 1 : 0, $userId, $id, $version]);
        if ($stmt->rowCount() === 0) {
            $exists = $this->db->prepare('SELECT 1 FROM shopping_items WHERE user_id = ? AND id = ?');
            $exists->execute([$userId, $id]);
            if (!$exists->fetchColumn()) $this->respond(404, ['error' => 'Shopping item not found.']);
            $this->respond(409, ['error' => 'This item changed on another device. Refresh the list before updating it.']);
        }
        $this->respond(200, $this->shoppingRecord($userId, $id));
    }

    private function deleteShopping(string $userId, string $id): never
    {
        $this->assertTrustedMutation();
        $stmt = $this->db->prepare('DELETE FROM shopping_items WHERE user_id = ? AND id = ?');
        $stmt->execute([$userId, $id]);
        if ($stmt->rowCount() === 0) $this->respond(404, ['error' => 'Shopping item not found.']);
        $this->respond(204);
    }

    private function financePayload(stdClass $data, string $resource, string $userId): ?stdClass
    {
        $currency = (string) ($data->currency ?? '');
        if (!preg_match('/^[A-Z]{3}$/', $currency)) return null;
        $amount = $data->amountMinor ?? null;
        $maxMinor = 9_000_000_000_000_000;
        if ($resource === 'accounts') {
            $balance = $data->balanceMinor ?? null;
            if (!is_int($balance) || $balance < -$maxMinor || $balance > $maxMinor || trim((string) ($data->name ?? '')) === '' || mb_strlen((string) $data->name, 'UTF-8') > 120 || mb_strlen((string) ($data->institution ?? ''), 'UTF-8') > 120 || mb_strlen((string) ($data->accountType ?? ''), 'UTF-8') > 40) return null;
        } elseif ($resource === 'transactions') {
            if (!is_int($amount) || $amount <= 0 || $amount > $maxMinor || trim((string) ($data->description ?? '')) === '' || mb_strlen((string) $data->description, 'UTF-8') > 200 || !in_array((string) ($data->kind ?? ''), ['income', 'expense', 'transfer'], true) || mb_strlen((string) ($data->category ?? ''), 'UTF-8') > 80 || !isset($data->occurredAt) || !$this->validDateTime((string) $data->occurredAt)) return null;
            if (!$this->ownsAccount($userId, (string) ($data->accountId ?? ''), $currency)) return null;
            $category = $this->resolveCategory($userId, (string) ($data->categoryId ?? ''), (string) $data->kind);
            if ($category === null) return null;
            $data->category = $category;
        } elseif ($resource === 'budgets') {
            $amount = $data->amountMinor ?? null;
            $start = (string) ($data->periodStart ?? '');
            $end = (string) ($data->periodEnd ?? '');
            $category = $this->resolveCategory($userId, (string) ($data->categoryId ?? ''), 'expense');
            if (!is_int($amount) || $amount <= 0 || $amount > $maxMinor || !$this->validDate($start) || !$this->validDate($end) || $end < $start || $category === null) return null;
            $data->category = $category;
        } elseif ($resource === 'goals') {
            $target = $data->targetMinor ?? null;
            $saved = $data->savedMinor ?? null;
            if (trim((string) ($data->name ?? '')) === '' || mb_strlen((string) $data->name, 'UTF-8') > 120 || !is_int($target) || $target <= 0 || $target > $maxMinor || !is_int($saved) || $saved < 0 || $saved > $maxMinor || (($data->targetDate ?? '') !== '' && !$this->validDate((string) $data->targetDate))) return null;
        }
        return $data;
    }

    private function validDate(string $value): bool
    {
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('UTC'));
        return $date !== false && $date->format('Y-m-d') === $value;
    }

    private function validDateTime(string $value): bool
    {
        try {
            new DateTimeImmutable($value);
            return (bool) preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/', $value);
        } catch (Throwable) {
            return false;
        }
    }

    private function ownsAccount(string $userId, string $accountId, string $currency): bool
    {
        $stmt = $this->db->prepare("SELECT payload FROM financial_records WHERE user_id = ? AND resource = 'accounts' AND id = ? LIMIT 1");
        $stmt->execute([$userId, $accountId]);
        $payload = $stmt->fetchColumn();
        $account = is_string($payload) ? json_decode($payload) : null;
        return $account instanceof stdClass && ($account->currency ?? null) === $currency;
    }

    private function accountHasTransactions(string $userId, string $accountId): bool
    {
        $stmt = $this->db->prepare("SELECT payload FROM financial_records WHERE user_id = ? AND resource = 'transactions'");
        $stmt->execute([$userId]);
        foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $payload) {
            $transaction = json_decode((string) $payload);
            if (($transaction->accountId ?? null) === $accountId) return true;
        }
        return false;
    }

    private function listFinance(string $userId, string $resource): never
    {
        $limit = filter_var($_GET['limit'] ?? 50, FILTER_VALIDATE_INT);
        if ($limit === false || $limit < 1 || $limit > 100) $this->respond(400, ['error' => 'Page size must be between 1 and 100.']);
        $cursor = null;
        $cursorValue = (string) ($_GET['cursor'] ?? '');
        if ($cursorValue !== '') {
            $decoded = base64_decode(strtr($cursorValue, '-_', '+/'), true);
            $cursor = is_string($decoded) ? json_decode($decoded) : null;
            if (!$cursor instanceof stdClass || empty($cursor->id) || empty($cursor->updatedAt) || strlen((string) $cursor->id) > 100 || !$this->validDateTime((string) $cursor->updatedAt)) $this->respond(400, ['error' => 'Invalid page cursor.']);
        }
        $sql = 'SELECT id, version, payload, updated_at FROM financial_records WHERE user_id = ? AND resource = ?';
        $params = [$userId, $resource];
        if ($cursor) {
            $updatedAt = (new DateTimeImmutable((string) $cursor->updatedAt))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
            $sql .= ' AND (updated_at < ? OR (updated_at = ? AND id > ?))';
            array_push($params, $updatedAt, $updatedAt, (string) $cursor->id);
        }
        $sql .= ' ORDER BY updated_at DESC, id ASC LIMIT ' . ((int) $limit + 1);
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
        $nextCursor = '';
        if (count($rows) > $limit) {
            array_pop($rows);
            $last = $rows[count($rows) - 1];
            $nextCursor = rtrim(strtr(base64_encode(json_encode(['updatedAt' => $this->isoDate((string) $last['updated_at']), 'id' => $last['id']], JSON_UNESCAPED_SLASHES)), '+/', '-_'), '=');
        }
        $items = [];
        foreach ($rows as $row) {
            $data = json_decode((string) $row['payload']);
            if (!$data instanceof stdClass) $this->respond(500, ['error' => 'A saved financial record is invalid.']);
            $items[] = ['id' => (string) $row['id'], 'version' => (int) $row['version'], 'data' => $data, 'updatedAt' => $this->isoDate((string) $row['updated_at'])];
        }
        $this->respond(200, ['items' => $items, 'nextCursor' => $nextCursor]);
    }

    private function isoDate(string $value): string
    {
        return (new DateTimeImmutable($value, new DateTimeZone('UTC')))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z');
    }

    private function createFinance(string $userId, string $resource): never
    {
        $this->assertTrustedMutation();
        $input = $this->body();
        $id = trim((string) ($input->id ?? '')) ?: $this->newId();
        $data = $input->data ?? null;
        if (strlen($id) > 100 || !$data instanceof stdClass) $this->respond(400, ['error' => 'One or more financial record fields are invalid.']);
        $data = $this->financePayload($data, $resource, $userId);
        if (!$data) $this->respond(400, ['error' => 'One or more financial record fields are invalid or reference an unavailable account or category.']);
        $payload = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        $this->db->beginTransaction();
        try {
            $stmt = $this->db->prepare('INSERT IGNORE INTO financial_records (id, user_id, resource, payload) VALUES (?, ?, ?, ?)');
            $stmt->execute([$id, $userId, $resource, $payload]);
            if ($stmt->rowCount() === 0) {
                $existing = $this->financeRow($userId, $resource, $id, true);
                if (!$existing || $existing['payload'] !== $payload) {
                    $this->db->rollBack();
                    $this->respond(409, ['error' => 'A different record already uses this identifier.']);
                }
                $this->db->commit();
                $this->writeFinance($userId, $resource, $id, 200);
            }
            if ($resource === 'transactions') $this->changeAccountBalance($userId, (string) $data->accountId, (string) $data->currency, $this->transactionDelta($data));
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            if ($error instanceof DomainException) $this->respond(400, ['error' => $error->getMessage()]);
            throw $error;
        }
        $this->writeFinance($userId, $resource, $id, 201);
    }

    private function financeRow(string $userId, string $resource, string $id, bool $lock = false): ?array
    {
        $sql = 'SELECT id, version, payload, updated_at FROM financial_records WHERE user_id = ? AND resource = ? AND id = ?' . ($lock ? ' FOR UPDATE' : '');
        $stmt = $this->db->prepare($sql);
        $stmt->execute([$userId, $resource, $id]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    private function writeFinance(string $userId, string $resource, string $id, int $status): never
    {
        $row = $this->financeRow($userId, $resource, $id);
        if (!$row) $this->respond(404, ['error' => 'Financial record not found.']);
        $data = json_decode((string) $row['payload']);
        if (!$data instanceof stdClass) $this->respond(500, ['error' => 'A saved financial record is invalid.']);
        $this->respond($status, ['id' => (string) $row['id'], 'version' => (int) $row['version'], 'data' => $data, 'updatedAt' => $this->isoDate((string) $row['updated_at'])]);
    }

    private function updateFinance(string $userId, string $resource, string $id): never
    {
        $this->assertTrustedMutation();
        if ($id === '' || strlen($id) > 100) $this->respond(400, ['error' => 'A valid record identifier is required.']);
        $input = $this->body();
        $version = filter_var($input->version ?? null, FILTER_VALIDATE_INT);
        $data = $input->data ?? null;
        if ($version === false || $version < 1 || !$data instanceof stdClass) $this->respond(400, ['error' => 'A valid current version and financial record are required.']);
        $data = $this->financePayload($data, $resource, $userId);
        if (!$data) $this->respond(400, ['error' => 'One or more financial record fields are invalid or reference an unavailable account or category.']);
        $payload = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        $this->db->beginTransaction();
        try {
            $previousRow = $this->financeRow($userId, $resource, $id, true);
            if (!$previousRow) {
                $this->db->rollBack();
                $this->respond(404, ['error' => 'Financial record not found.']);
            }
            if ((int) $previousRow['version'] !== $version) {
                $this->db->rollBack();
                $this->respond(409, ['error' => 'This record changed on another device. Refresh it before saving your changes.']);
            }
            $previous = json_decode((string) $previousRow['payload']);
            if (!$previous instanceof stdClass) throw new RuntimeException('Saved financial record is invalid.');
            if ($resource === 'accounts' && ($previous->currency ?? '') !== ($data->currency ?? '') && $this->accountHasTransactions($userId, $id)) {
                $this->db->rollBack();
                $this->respond(409, ['error' => 'Account currency cannot change after transactions have been recorded against it.']);
            }
            if ($resource === 'transactions') {
                $changes = [];
                $this->appendBalanceChange($changes, (string) ($previous->accountId ?? ''), (string) ($previous->currency ?? ''), -$this->transactionDelta($previous));
                $this->appendBalanceChange($changes, (string) $data->accountId, (string) $data->currency, $this->transactionDelta($data));
                ksort($changes, SORT_STRING);
                foreach ($changes as $accountId => $change) $this->changeAccountBalance($userId, $accountId, $change['currency'], $change['delta']);
            }
            $stmt = $this->db->prepare('UPDATE financial_records SET payload = ?, version = version + 1, updated_at = UTC_TIMESTAMP() WHERE user_id = ? AND resource = ? AND id = ? AND version = ?');
            $stmt->execute([$payload, $userId, $resource, $id, $version]);
            if ($stmt->rowCount() === 0) {
                $this->db->rollBack();
                $this->respond(409, ['error' => 'This record changed on another device. Refresh it before saving your changes.']);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            if ($error instanceof DomainException) $this->respond(400, ['error' => $error->getMessage()]);
            throw $error;
        }
        $this->writeFinance($userId, $resource, $id, 200);
    }

    private function appendBalanceChange(array &$changes, string $accountId, string $currency, int $delta): void
    {
        if (!isset($changes[$accountId])) $changes[$accountId] = ['currency' => $currency, 'delta' => 0];
        if ($changes[$accountId]['currency'] !== $currency) throw new DomainException('The account currency must match the transaction currency.');
        $changes[$accountId]['delta'] += $delta;
    }

    private function transactionDelta(stdClass $data): int
    {
        $amount = (int) ($data->amountMinor ?? 0);
        return ($data->kind ?? '') === 'income' ? $amount : -$amount;
    }

    private function changeAccountBalance(string $userId, string $accountId, string $currency, int $delta): void
    {
        if ($delta === 0) return;
        $row = $this->financeRow($userId, 'accounts', $accountId, true);
        if (!$row) throw new DomainException('The account for this transaction is unavailable.');
        $account = json_decode((string) $row['payload']);
        if (!$account instanceof stdClass) throw new DomainException('The saved account balance is invalid.');
        if (($account->currency ?? '') !== $currency) throw new DomainException('The transaction currency must match the selected account.');
        $balance = (int) ($account->balanceMinor ?? 0) + $delta;
        if ($balance < -9_000_000_000_000_000 || $balance > 9_000_000_000_000_000) throw new DomainException('This transaction would put the account balance outside the supported range.');
        $account->balanceMinor = $balance;
        $payload = json_encode($account, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        $stmt = $this->db->prepare("UPDATE financial_records SET payload = ?, version = version + 1, updated_at = UTC_TIMESTAMP() WHERE user_id = ? AND resource = 'accounts' AND id = ?");
        $stmt->execute([$payload, $userId, $accountId]);
    }

    private function deleteFinance(string $userId, string $resource, string $id): never
    {
        $this->assertTrustedMutation();
        if ($id === '' || strlen($id) > 100) $this->respond(400, ['error' => 'A valid record identifier is required.']);
        $this->db->beginTransaction();
        try {
            $row = $this->financeRow($userId, $resource, $id, true);
            if (!$row) {
                $this->db->rollBack();
                $this->respond(404, ['error' => 'Financial record not found.']);
            }
            if ($resource === 'accounts' && $this->accountHasTransactions($userId, $id)) {
                $this->db->rollBack();
                $this->respond(409, ['error' => 'This account still has transactions. Delete or move those transactions before removing the account.']);
            }
            $record = json_decode((string) $row['payload']);
            if ($resource === 'transactions' && $record instanceof stdClass) $this->changeAccountBalance($userId, (string) $record->accountId, (string) $record->currency, -$this->transactionDelta($record));
            $stmt = $this->db->prepare('DELETE FROM financial_records WHERE user_id = ? AND resource = ? AND id = ?');
            $stmt->execute([$userId, $resource, $id]);
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            if ($error instanceof DomainException) $this->respond(400, ['error' => $error->getMessage()]);
            throw $error;
        }
        $this->respond(204);
    }

    private function latestRelease(): never
    {
        $stmt = $this->db->query('SELECT version, notes, minimum_version AS minimumVersion, mandatory, DATE_FORMAT(published_at, "%Y-%m-%dT%H:%i:%sZ") AS publishedAt FROM releases ORDER BY published_at DESC, version DESC LIMIT 1');
        $release = $stmt->fetch();
        if (!$release) $this->respond(200, new stdClass());
        $release['mandatory'] = (bool) $release['mandatory'];
        $this->respond(200, $release);
    }

    private function requireAdmin(): string
    {
        $userId = $this->requireUser();
        $stmt = $this->db->prepare('SELECT email FROM users WHERE id = ?');
        $stmt->execute([$userId]);
        $email = strtolower((string) $stmt->fetchColumn());
        if ($email === '' || !in_array($email, $this->config['adminEmails'], true)) $this->respond(403, ['error' => 'Administrator access is required.']);
        return $userId;
    }

    private function publishRelease(string $actorId): never
    {
        $this->assertTrustedMutation();
        $input = $this->body();
        $version = trim((string) ($input->version ?? ''));
        $notes = trim((string) ($input->notes ?? ''));
        $minimum = trim((string) ($input->minimumVersion ?? ''));
        $semver = '/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/';
        if (!preg_match($semver, $version) || ($minimum !== '' && !preg_match($semver, $minimum)) || $notes === '' || mb_strlen($notes, 'UTF-8') > 10000) $this->respond(400, ['error' => 'Provide a semantic version, release notes under 10,000 characters, and a valid optional minimum version.']);
        $latest = $this->db->query('SELECT version FROM releases ORDER BY published_at DESC, version DESC LIMIT 1')->fetchColumn();
        if (is_string($latest) && version_compare($version, $latest, '<=')) $this->respond(409, ['error' => 'A release must have a version newer than the latest published version.']);
        $this->db->beginTransaction();
        try {
            $stmt = $this->db->prepare('INSERT INTO releases (version, notes, minimum_version, mandatory, published_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())');
            $stmt->execute([$version, $notes, $minimum, !empty($input->mandatory) ? 1 : 0]);
            $audit = $this->db->prepare("INSERT INTO release_audit (actor_user_id, version, action) VALUES (?, ?, 'published')");
            $audit->execute([$actorId, $version]);
            $this->db->commit();
        } catch (PDOException $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            if (($error->errorInfo[1] ?? null) === 1062) $this->respond(409, ['error' => 'This release version already exists.']);
            throw $error;
        }
        $this->respond(201, ['version' => $version, 'notes' => $notes, 'minimumVersion' => $minimum, 'mandatory' => !empty($input->mandatory)]);
    }

    private function createAiToken(): never
    {
        $this->assertTrustedMutation();
        $userId = $this->requireUser();
        $secret = $this->config['aiSecret'];
        if (strlen($secret) < 32) $this->respond(503, ['error' => 'The AI assistant is not configured yet.']);
        $this->db->beginTransaction();
        try {
            $stmt = $this->db->prepare('SELECT request_count, window_started_at FROM ai_rate_limits WHERE user_id = ? FOR UPDATE');
            $stmt->execute([$userId]);
            $row = $stmt->fetch();
            $now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
            if (!$row || $now->getTimestamp() - (new DateTimeImmutable($row['window_started_at'], new DateTimeZone('UTC')))->getTimestamp() >= 60) {
                $write = $this->db->prepare('INSERT INTO ai_rate_limits (user_id, request_count, window_started_at) VALUES (?, 1, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE request_count = 1, window_started_at = UTC_TIMESTAMP()');
                $write->execute([$userId]);
            } else {
                if ((int) $row['request_count'] >= 12) {
                    $this->db->commit();
                    $this->respond(429, ['error' => 'Please wait a minute before asking another question.']);
                }
                $write = $this->db->prepare('UPDATE ai_rate_limits SET request_count = request_count + 1 WHERE user_id = ?');
                $write->execute([$userId]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            throw $error;
        }
        $encode = static fn (array $value): string => rtrim(strtr(base64_encode(json_encode($value, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)), '+/', '-_'), '=');
        $now = time();
        $header = $encode(['alg' => 'HS256', 'typ' => 'JWT']);
        $payload = $encode(['iss' => 'pocketflow-php', 'aud' => 'pocketflow-ai', 'sub' => $userId, 'iat' => $now, 'exp' => $now + 120, 'jti' => bin2hex(random_bytes(12))]);
        $unsigned = $header . '.' . $payload;
        $signature = rtrim(strtr(base64_encode(hash_hmac('sha256', $unsigned, $secret, true)), '+/', '-_'), '=');
        $this->respond(200, ['token' => $unsigned . '.' . $signature, 'expiresIn' => 120]);
    }
}
