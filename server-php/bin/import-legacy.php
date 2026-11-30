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

$sourceDsn = getenv('POCKETFLOW_SOURCE_DSN') ?: '';
if (!str_starts_with($sourceDsn, 'sqlite:') && !str_starts_with($sourceDsn, 'pgsql:')) {
    fwrite(STDERR, "POCKETFLOW_SOURCE_DSN must use a PDO sqlite: or pgsql: DSN. No data was changed.\n");
    exit(2);
}
$dryRun = in_array('--dry-run', $argv, true);
$source = new PDO($sourceDsn, getenv('POCKETFLOW_SOURCE_USER') ?: null, getenv('POCKETFLOW_SOURCE_PASSWORD') ?: null, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_CASE => PDO::CASE_LOWER,
    PDO::ATTR_STRINGIFY_FETCHES => true,
]);

$host = getenv('POCKETFLOW_DB_HOST') ?: '127.0.0.1';
$port = getenv('POCKETFLOW_DB_PORT') ?: '3306';
$name = getenv('POCKETFLOW_DB_NAME') ?: 'pocketflow';
$user = getenv('POCKETFLOW_DB_USER') ?: 'root';
$password = getenv('POCKETFLOW_DB_PASSWORD') ?: '';
$charset = getenv('POCKETFLOW_DB_CHARSET') ?: 'utf8mb4';
$target = new PDO("mysql:host={$host};port={$port};dbname={$name};charset={$charset}", $user, $password, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES => false,
]);
$target->exec("SET time_zone = '+00:00'");

$tables = [
    'users' => ['id'],
    'user_preferences' => ['user_id'],
    'releases' => ['version'],
    'financial_categories' => ['id'],
    'financial_records' => ['user_id', 'resource', 'id'],
    'shopping_items' => ['user_id', 'id'],
    'release_audit' => ['id'],
];
$summary = [];
$target->beginTransaction();
try {
    foreach ($tables as $table => $primaryKey) {
        $rows = $source->query("SELECT * FROM `{$table}`");
        $inserted = 0;
        $duplicates = 0;
        while ($row = $rows->fetch()) {
            if ($table === 'users' && (!isset($row['password_hash']) || !is_string($row['password_hash']) || $row['password_hash'] === '')) {
                throw new RuntimeException('A legacy account has no portable password hash; no rows were committed.');
            }
            if (in_array($table, ['releases'], true)) $row['mandatory'] = filter_var($row['mandatory'] ?? false, FILTER_VALIDATE_BOOLEAN) ? 1 : 0;
            if ($table === 'shopping_items') $row['purchased'] = filter_var($row['purchased'] ?? false, FILTER_VALIDATE_BOOLEAN) ? 1 : 0;
            $columns = array_keys($row);
            if (!$columns) continue;
            $quotedColumns = implode(', ', array_map(static fn (string $column): string => '`' . str_replace('`', '``', $column) . '`', $columns));
            $placeholders = implode(', ', array_fill(0, count($columns), '?'));
            $insert = $target->prepare("INSERT INTO `{$table}` ({$quotedColumns}) VALUES ({$placeholders})");
            try {
                $insert->execute(array_values($row));
                $inserted++;
                continue;
            } catch (PDOException $error) {
                if (($error->errorInfo[1] ?? null) !== 1062) throw $error;
            }
            $where = implode(' AND ', array_map(static fn (string $column): string => '`' . $column . '` = ?', $primaryKey));
            $existingQuery = $target->prepare("SELECT * FROM `{$table}` WHERE {$where} LIMIT 1");
            $existingQuery->execute(array_map(static fn (string $column): mixed => $row[$column], $primaryKey));
            $existing = $existingQuery->fetch();
            if (!$existing) throw new RuntimeException("An existing unique value conflicts in {$table}; no rows were committed.");
            foreach ($columns as $column) {
                $left = $existing[$column] ?? null;
                $right = $row[$column] ?? null;
                if ($left !== null && $right !== null) {
                    $left = (string) $left;
                    $right = (string) $right;
                }
                if ($left !== $right) throw new RuntimeException("A conflicting duplicate was found in {$table}; no rows were committed.");
            }
            $duplicates++;
        }
        $summary[$table] = ['inserted' => $inserted, 'identicalDuplicates' => $duplicates];
    }
    if ($dryRun) $target->rollBack();
    else $target->commit();
} catch (Throwable $error) {
    if ($target->inTransaction()) $target->rollBack();
    fwrite(STDERR, "Import stopped safely: {$error->getMessage()}\nNo rows from this run were committed.\n");
    exit(1);
}

echo json_encode(['mode' => $dryRun ? 'dry-run (rolled back)' : 'imported', 'tables' => $summary], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . PHP_EOL;
