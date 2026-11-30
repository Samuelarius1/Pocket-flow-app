<?php
declare(strict_types=1);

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
$pdo = new PDO("mysql:host={$host};port={$port};dbname={$name};charset={$charset}", $user, $password, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_EMULATE_PREPARES => false,
]);
$pdo->exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INT NOT NULL PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB");

$version = 1;
$check = $pdo->prepare('SELECT 1 FROM schema_migrations WHERE version = ?');
$check->execute([$version]);
if ($check->fetchColumn()) {
    fwrite(STDOUT, "PocketFlow MySQL migrations are already current.\n");
    exit(0);
}
$sql = file_get_contents($root . '/database/001_mysql.sql');
if ($sql === false) throw new RuntimeException('Unable to read the MySQL schema migration.');
$statements = preg_split('/;\s*(?:\r?\n|$)/', $sql) ?: [];
$pdo->beginTransaction();
try {
    foreach ($statements as $statement) {
        $statement = trim($statement);
        if ($statement !== '') $pdo->exec($statement);
    }
    $pdo->prepare('INSERT INTO schema_migrations (version) VALUES (?)')->execute([$version]);
    $pdo->commit();
    fwrite(STDOUT, "Applied PocketFlow MySQL migration {$version}.\n");
} catch (Throwable $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    throw $error;
}
