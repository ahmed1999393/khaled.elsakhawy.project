<?php
/**
 * AR TV Player v8.0.0 — Admin Panel Database, Config, HTTPS & Rate-Limit Helper
 * admin-panel/db.php
 *
 * All secrets stay strictly server-side via environment variables or an untracked
 * admin-panel/config.local.php file. Never ship secrets in any client bundle.
 */

declare(strict_types=1);

function panel_config(): array {
    static $cfg = null;
    if ($cfg !== null) {
        return $cfg;
    }

    $local = [];
    $localFile = __DIR__ . '/config.local.php';
    if (is_file($localFile)) {
        $loaded = require $localFile;
        if (is_array($loaded)) {
            $local = $loaded;
        }
    }

    $cfg = [
        'db_path' => $local['db_path'] ?? (getenv('ARTV_DB_PATH') ?: (__DIR__ . '/data/artv_paid.sqlite')),
        'admin_api_secret' => $local['admin_api_secret'] ?? (getenv('ARTV_ADMIN_API_SECRET') ?: ''),
        'admin_panel_user' => $local['admin_panel_user'] ?? (getenv('ARTV_ADMIN_USER') ?: 'admin'),
        'admin_panel_pass_hash' => $local['admin_panel_pass_hash'] ?? (getenv('ARTV_ADMIN_PASS_HASH') ?: ''),
        'paymentwall_project_key' => $local['paymentwall_project_key'] ?? (getenv('PAYMENTWALL_PROJECT_KEY') ?: ''),
        'paymentwall_secret_key' => $local['paymentwall_secret_key'] ?? (getenv('PAYMENTWALL_SECRET_KEY') ?: ''),
        'paymentwall_widget_code' => $local['paymentwall_widget_code'] ?? (getenv('PAYMENTWALL_WIDGET_CODE') ?: 'p1_1'),
        'allow_insecure_local' => (bool)($local['allow_insecure_local'] ?? (getenv('ARTV_ALLOW_LOCAL_HTTP') === '1')),
        'website_footer' => $local['website_footer'] ?? 'www.ar-stream-player.com',
    ];
    return $cfg;
}

function enforce_https(): void {
    $cfg = panel_config();
    $host = $_SERVER['HTTP_HOST'] ?? '';
    $isLocal = str_starts_with($host, '127.0.0.1') || str_starts_with($host, 'localhost');
    if ($isLocal && $cfg['allow_insecure_local']) {
        return;
    }
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
        || ((int)($_SERVER['SERVER_PORT'] ?? 0) === 443);

    if (!$https) {
        http_response_code(426);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['ok' => false, 'error' => 'HTTPS_REQUIRED', 'message' => 'HTTPS is required.']);
        exit;
    }
}

function get_db(): PDO {
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }
    $cfg = panel_config();
    $dbPath = $cfg['db_path'];
    $dir = dirname($dbPath);
    if (!is_dir($dir)) {
        mkdir($dir, 0750, true);
    }

    $pdo = new PDO('sqlite:' . $dbPath, null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA foreign_keys = ON;');
    $schema = file_get_contents(__DIR__ . '/schema.sql');
    if ($schema !== false) {
        $pdo->exec($schema);
    }
    return $pdo;
}

function client_ip(): string {
    return substr((string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'), 0, 64);
}

function check_rate_limit(PDO $pdo, string $action, int $maxHits = 60, int $windowSec = 60): void {
    $ip = client_ip();
    $bucket = hash('sha256', $ip . '|' . $action);
    $now = time();

    $stmt = $pdo->prepare('SELECT window_start, hit_count FROM rate_limits WHERE bucket_key = :k');
    $stmt->execute([':k' => $bucket]);
    $row = $stmt->fetch();

    if (!$row || ($now - (int)$row['window_start']) >= $windowSec) {
        $up = $pdo->prepare(
            'INSERT INTO rate_limits (bucket_key, window_start, hit_count) VALUES (:k, :ws, 1)
             ON CONFLICT(bucket_key) DO UPDATE SET window_start = :ws2, hit_count = 1'
        );
        $up->execute([':k' => $bucket, ':ws' => $now, ':ws2' => $now]);
        return;
    }

    if ((int)$row['hit_count'] >= $maxHits) {
        http_response_code(429);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['ok' => false, 'error' => 'RATE_LIMITED', 'message' => 'Too many requests.']);
        exit;
    }

    $inc = $pdo->prepare('UPDATE rate_limits SET hit_count = hit_count + 1 WHERE bucket_key = :k');
    $inc->execute([':k' => $bucket]);
}

function log_audit(PDO $pdo, string $eventType, string $actor, string $target, array $details = []): void {
    $stmt = $pdo->prepare(
        'INSERT INTO audit_log (event_type, actor, target, ip_address, details) VALUES (:e, :a, :t, :ip, :d)'
    );
    $stmt->execute([
        ':e' => $eventType,
        ':a' => $actor,
        ':t' => $target,
        ':ip' => client_ip(),
        ':d' => json_encode($details, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
    ]);
}

function normalize_mac(string $mac): string {
    $clean = strtoupper(trim($mac));
    if (!preg_match('/^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/', $clean)) {
        return '';
    }
    return $clean;
}

function compute_uid_hash(string $mac): string {
    return hash('sha256', 'artv:' . strtoupper(trim($mac)));
}

function get_public_config(PDO $pdo): array {
    $cfg = panel_config();
    $rows = $pdo->query(
        'SELECT sku, name, name_ar, plan_type, price_usd, currency, duration_days FROM prices WHERE active = 1 ORDER BY price_usd ASC'
    )->fetchAll();

    $plans = array_map(static function (array $r): array {
        return [
            'sku' => $r['sku'],
            'name' => $r['name'],
            'nameAr' => $r['name_ar'],
            'planType' => $r['plan_type'],
            'price' => number_format((float)$r['price_usd'], 2, '.', ''),
            'currency' => $r['currency'] ?: 'USD',
            'durationDays' => $r['duration_days'] !== null ? (int)$r['duration_days'] : null,
        ];
    }, $rows);

    $settings = [];
    try {
        foreach ($pdo->query('SELECT setting_key, setting_value FROM panel_settings')->fetchAll() as $sr) {
            $settings[$sr['setting_key']] = (string)$sr['setting_value'];
        }
    } catch (Throwable $e) {}

    return [
        'plans' => $plans,
        'paymentwallProjectKey' => $cfg['paymentwall_project_key'],
        'paymentwallWidgetCode' => $cfg['paymentwall_widget_code'],
        'websiteFooter' => ($settings['website_footer'] ?? '') !== '' ? $settings['website_footer'] : $cfg['website_footer'],
        'broadcastEnabled' => ($settings['broadcast_enabled'] ?? '0') === '1',
        'broadcastText' => (string)($settings['broadcast_text'] ?? ''),
    ];
}

function get_active_entitlement(PDO $pdo, string $mac, string $uidHash = ''): ?array {
    $stmt = $pdo->prepare(
        "SELECT * FROM entitlements
         WHERE status = 'active'
           AND (mac = :mac OR (uid_hash <> '' AND uid_hash = :uid))
           AND (expires_at IS NULL OR expires_at = '' OR date(expires_at) >= date('now'))
         ORDER BY CASE WHEN plan_type = 'lifetime' THEN 0 ELSE 1 END, id DESC
         LIMIT 1"
    );
    $stmt->execute([':mac' => $mac, ':uid' => $uidHash]);
    $row = $stmt->fetch();
    if (!$row) {
        return null;
    }
    $isLifetime = $row['plan_type'] === 'lifetime';
    return [
        'entitlementId' => (int)$row['id'],
        'code' => $row['reference_id'] ?: ('ENT-' . $row['id']),
        'macAddress' => $row['mac'],
        'planSku' => $row['plan_sku'],
        'planType' => $row['plan_type'],
        'isLifetime' => $isLifetime,
        'expiresAt' => $isLifetime ? 'lifetime' : (string)$row['expires_at'],
        'source' => $row['source'],
    ];
}

function get_targeted_message_for_mac(PDO $pdo, string $mac): ?array {
    try {
        $stmt = $pdo->prepare(
            "SELECT id, title, body FROM targeted_messages
             WHERE active = 1 AND (target_mac = :m OR target_mac = 'ALL')
             ORDER BY CASE WHEN target_mac = :m2 THEN 0 ELSE 1 END, id DESC
             LIMIT 1"
        );
        $stmt->execute([':m' => $mac, ':m2' => $mac]);
        $row = $stmt->fetch();
        return $row ? ['id' => (int)$row['id'], 'title' => $row['title'], 'body' => $row['body']] : null;
    } catch (Throwable $e) {
        return null;
    }
}
