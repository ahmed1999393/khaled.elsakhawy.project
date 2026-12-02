<?php
/**
 * AR TV Player v8.0.0 — Paid Licensing & Paymentwall API
 * admin-panel/api.php
 *
 * Endpoints:
 * - sync_device: issues/validates per-device X-Device-Token, returns entitlement + USD config + metadata-only playlists
 * - activate: activates a paid activation code or reviewer code
 * - verify: verifies an existing device entitlement using X-Device-Token
 * - config: returns USD pricing plans & Paymentwall public widget settings
 * - paymentwall_pingback: verifies Paymentwall signature v3 (SHA-256) and writes/revokes entitlement
 * - revoke: server-side admin-secret endpoint to revoke a device entitlement or reviewer code
 */

declare(strict_types=1);

require_once __DIR__ . '/db.php';

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, X-Device-Token, X-Admin-Secret');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

enforce_https();

$pdo = get_db();
$action = trim((string)($_GET['action'] ?? $_POST['action'] ?? ''));

function json_out(array $payload, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function get_header_value(string $name): string {
    $key = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
    return trim((string)($_SERVER[$key] ?? ''));
}

function get_device_playlists(PDO $pdo, string $mac): array {
    $stmt = $pdo->prepare(
        'SELECT id, provider_name, name, type, server_url FROM playlists WHERE mac = :mac ORDER BY id DESC'
    );
    $stmt->execute([':mac' => $mac]);
    return array_map(static function (array $r): array {
        return [
            'id' => (int)$r['id'],
            'providerName' => $r['provider_name'],
            'name' => $r['name'],
            'type' => $r['type'],
            'serverUrl' => $r['server_url'],
        ];
    }, $stmt->fetchAll());
}

/**
 * Verifies Paymentwall Pingback Signature Version 3 (SHA-256).
 * Reference: https://docs.paymentwall.com/reference/pingback-processing
 */
function verify_paymentwall_sig_v3(array $params, string $secretKey): bool {
    if ($secretKey === '' || empty($params['sig'])) {
        return false;
    }
    $receivedSig = strtolower((string)$params['sig']);
    $signVersion = (string)($params['sign_version'] ?? '');
    if ($signVersion !== '3') {
        return false;
    }

    $filtered = $params;
    unset($filtered['sig'], $filtered['action']);
    ksort($filtered, SORT_STRING);

    $base = '';
    foreach ($filtered as $k => $v) {
        if (is_array($v)) {
            foreach ($v as $subK => $subV) {
                $base .= $k . '[' . $subK . ']=' . $subV;
            }
        } else {
            $base .= $k . '=' . $v;
        }
    }
    $base .= $secretKey;
    $expected = hash('sha256', $base);
    return hash_equals($expected, $receivedSig);
}

check_rate_limit($pdo, $action ?: 'default', 90, 60);

switch ($action) {
    case 'config': {
        json_out([
            'ok' => true,
            'config' => get_public_config($pdo),
        ]);
    }

    case 'sync_device': {
        $mac = normalize_mac((string)($_GET['mac'] ?? ''));
        if ($mac === '') {
            json_out(['ok' => false, 'error' => 'INVALID_MAC', 'message' => 'Valid device MAC is required.'], 400);
        }
        $uidHash = trim((string)($_GET['uid'] ?? '')) ?: compute_uid_hash($mac);
        $platform = substr(trim((string)($_GET['platform'] ?? 'smart_tv')), 0, 32);
        $appVer = substr(trim((string)($_GET['v'] ?? '8.0.0')), 0, 20);
        $incomingToken = get_header_value('X-Device-Token');

        $stmt = $pdo->prepare('SELECT * FROM devices WHERE mac = :mac LIMIT 1');
        $stmt->execute([':mac' => $mac]);
        $dev = $stmt->fetch();

        if (!$dev) {
            $deviceToken = bin2hex(random_bytes(32));
            $ins = $pdo->prepare(
                'INSERT INTO devices (mac, uid_hash, device_token, platform, app_version) VALUES (:m, :u, :t, :p, :v)'
            );
            $ins->execute([
                ':m' => $mac,
                ':u' => $uidHash,
                ':t' => $deviceToken,
                ':p' => $platform,
                ':v' => $appVer,
            ]);
            log_audit($pdo, 'device_registered', 'device', $mac, ['platform' => $platform]);
        } else {
            $deviceToken = (string)$dev['device_token'];
            if ($incomingToken !== '' && !hash_equals($deviceToken, $incomingToken)) {
                json_out(['ok' => false, 'error' => 'INVALID_DEVICE_TOKEN', 'message' => 'Device token mismatch.'], 401);
            }
            $upd = $pdo->prepare(
                "UPDATE devices SET uid_hash = :u, platform = :p, app_version = :v, last_seen_at = datetime('now') WHERE mac = :m"
            );
            $upd->execute([':u' => $uidHash, ':p' => $platform, ':v' => $appVer, ':m' => $mac]);
        }

        $license = get_active_entitlement($pdo, $mac, $uidHash);
        json_out([
            'ok' => true,
            'deviceToken' => $deviceToken,
            'activated' => $license !== null,
            'license' => $license,
            'config' => get_public_config($pdo),
            'remotePlaylists' => get_device_playlists($pdo, $mac),
            'targetedMessage' => get_targeted_message_for_mac($pdo, $mac),
        ]);
    }

    case 'activate': {
        $mac = normalize_mac((string)($_GET['mac'] ?? $_POST['mac'] ?? ''));
        $code = strtoupper(trim((string)($_GET['code'] ?? $_POST['code'] ?? '')));
        if ($mac === '' || $code === '') {
            json_out(['ok' => false, 'error' => 'MISSING_PARAMS', 'message' => 'MAC and activation code are required.'], 400);
        }
        $uidHash = trim((string)($_GET['uid'] ?? '')) ?: compute_uid_hash($mac);

        // Ensure device exists and has a device token
        $devStmt = $pdo->prepare('SELECT * FROM devices WHERE mac = :mac LIMIT 1');
        $devStmt->execute([':mac' => $mac]);
        $dev = $devStmt->fetch();
        if (!$dev) {
            $deviceToken = bin2hex(random_bytes(32));
            $pdo->prepare('INSERT INTO devices (mac, uid_hash, device_token) VALUES (:m, :u, :t)')
                ->execute([':m' => $mac, ':u' => $uidHash, ':t' => $deviceToken]);
        } else {
            $deviceToken = (string)$dev['device_token'];
        }

        // 1. Check reviewer codes first
        $revStmt = $pdo->prepare('SELECT * FROM reviewers WHERE code = :c LIMIT 1');
        $revStmt->execute([':c' => $code]);
        $rev = $revStmt->fetch();
        if ($rev) {
            if ((int)$rev['revoked'] === 1) {
                json_out(['ok' => false, 'error' => 'REVIEWER_REVOKED', 'message' => 'This reviewer code has been revoked.'], 403);
            }
            if ((int)$rev['used_count'] >= (int)$rev['max_uses']) {
                json_out(['ok' => false, 'error' => 'REVIEWER_LIMIT', 'message' => 'Reviewer code usage limit reached.'], 403);
            }
            if (strtotime((string)$rev['expires_at']) < time()) {
                json_out(['ok' => false, 'error' => 'REVIEWER_EXPIRED', 'message' => 'Reviewer code has expired.'], 403);
            }

            $pdo->beginTransaction();
            $pdo->prepare('UPDATE reviewers SET used_count = used_count + 1 WHERE id = :id')
                ->execute([':id' => $rev['id']]);
            $pdo->prepare(
                "INSERT INTO entitlements (mac, uid_hash, plan_sku, plan_type, source, reference_id, status, expires_at)
                 VALUES (:m, :u, 'reviewer_qa', 'reviewer', 'reviewer', :ref, 'active', :exp)"
            )->execute([
                ':m' => $mac,
                ':u' => $uidHash,
                ':ref' => $code,
                ':exp' => $rev['expires_at'],
            ]);
            log_audit($pdo, 'reviewer_activated', 'reviewer', $mac, ['code_id' => $rev['id']]);
            $pdo->commit();

            $license = get_active_entitlement($pdo, $mac, $uidHash);
            json_out([
                'ok' => true,
                'deviceToken' => $deviceToken,
                'license' => $license,
                'config' => get_public_config($pdo),
                'remotePlaylists' => get_device_playlists($pdo, $mac),
            ]);
        }

        // 2. Check paid activation codes
        $codeStmt = $pdo->prepare('SELECT * FROM codes WHERE code = :c LIMIT 1');
        $codeStmt->execute([':c' => $code]);
        $row = $codeStmt->fetch();
        if (!$row) {
            json_out(['ok' => false, 'error' => 'INVALID_CODE', 'message' => 'Activation code is invalid.'], 404);
        }
        if ($row['status'] === 'revoked') {
            json_out(['ok' => false, 'error' => 'CODE_REVOKED', 'message' => 'Activation code has been revoked.'], 403);
        }
        if ($row['status'] === 'used' && strtoupper((string)$row['used_by_mac']) !== $mac) {
            json_out(['ok' => false, 'error' => 'CODE_USED', 'message' => 'Activation code is already bound to another device.'], 409);
        }

        $isLifetime = $row['plan_type'] === 'lifetime';
        $expiresAt = $isLifetime ? null : date('Y-m-d', strtotime('+365 days'));

        $pdo->beginTransaction();
        if ($row['status'] === 'unused') {
            $pdo->prepare("UPDATE codes SET status = 'used', used_by_mac = :m, used_at = datetime('now') WHERE id = :id")
                ->execute([':m' => $mac, ':id' => $row['id']]);
            $pdo->prepare(
                "INSERT INTO entitlements (mac, uid_hash, plan_sku, plan_type, source, reference_id, status, expires_at)
                 VALUES (:m, :u, :sku, :pt, 'code', :ref, 'active', :exp)"
            )->execute([
                ':m' => $mac,
                ':u' => $uidHash,
                ':sku' => $row['plan_sku'],
                ':pt' => $row['plan_type'],
                ':ref' => $code,
                ':exp' => $expiresAt,
            ]);
            log_audit($pdo, 'code_activated', 'device', $mac, ['sku' => $row['plan_sku']]);
        }
        $pdo->commit();

        $license = get_active_entitlement($pdo, $mac, $uidHash);
        json_out([
            'ok' => true,
            'deviceToken' => $deviceToken,
            'license' => $license,
            'config' => get_public_config($pdo),
            'remotePlaylists' => get_device_playlists($pdo, $mac),
        ]);
    }

    case 'verify': {
        $mac = normalize_mac((string)($_GET['mac'] ?? ''));
        if ($mac === '') {
            json_out(['ok' => false, 'error' => 'INVALID_MAC'], 400);
        }
        $token = get_header_value('X-Device-Token');
        $devStmt = $pdo->prepare('SELECT * FROM devices WHERE mac = :mac LIMIT 1');
        $devStmt->execute([':mac' => $mac]);
        $dev = $devStmt->fetch();
        if (!$dev || ($token !== '' && !hash_equals((string)$dev['device_token'], $token))) {
            json_out(['ok' => false, 'error' => 'UNAUTHORIZED'], 401);
        }

        $license = get_active_entitlement($pdo, $mac, (string)$dev['uid_hash']);
        if (!$license) {
            json_out(['ok' => false, 'error' => 'NO_ACTIVE_ENTITLEMENT', 'message' => 'No active subscription found.']);
        }
        json_out([
            'ok' => true,
            'license' => $license,
            'config' => get_public_config($pdo),
            'remotePlaylists' => get_device_playlists($pdo, $mac),
        ]);
    }

    case 'paymentwall_pingback': {
        $cfg = panel_config();
        $params = $_GET;
        if (!verify_paymentwall_sig_v3($params, $cfg['paymentwall_secret_key'])) {
            log_audit($pdo, 'paymentwall_sig_failed', 'paymentwall', (string)($params['uid'] ?? ''), ['ref' => $params['ref'] ?? '']);
            http_response_code(403);
            header('Content-Type: text/plain; charset=utf-8');
            echo 'INVALID SIGNATURE';
            exit;
        }

        $uid = trim((string)($params['uid'] ?? ''));
        $sku = trim((string)($params['goodsid'] ?? 'artv_yearly_usd'));
        $ref = trim((string)($params['ref'] ?? ''));
        $type = (int)($params['type'] ?? 0);

        // Type 2 = Chargeback / Refund -> Revoke entitlement
        if ($type === 2) {
            $pdo->prepare("UPDATE entitlements SET status = 'revoked', updated_at = datetime('now') WHERE reference_id = :ref")
                ->execute([':ref' => $ref]);
            $pdo->prepare("UPDATE codes SET status = 'revoked' WHERE order_ref = :ref")
                ->execute([':ref' => $ref]);
            log_audit($pdo, 'paymentwall_revoked', 'paymentwall', $uid, ['ref' => $ref]);
            header('Content-Type: text/plain; charset=utf-8');
            echo 'OK';
            exit;
        }

        // Look up plan from prices table
        $pStmt = $pdo->prepare('SELECT * FROM prices WHERE sku = :sku LIMIT 1');
        $pStmt->execute([':sku' => $sku]);
        $priceRow = $pStmt->fetch();
        $planType = $priceRow ? (string)$priceRow['plan_type'] : 'yearly';
        $isLifetime = $planType === 'lifetime';
        $expiresAt = $isLifetime ? null : date('Y-m-d', strtotime('+' . ((int)($priceRow['duration_days'] ?? 365)) . ' days'));

        // Resolve device MAC if uid corresponds to a registered TV device
        $dStmt = $pdo->prepare('SELECT mac FROM devices WHERE uid_hash = :u LIMIT 1');
        $dStmt->execute([':u' => $uid]);
        $devRow = $dStmt->fetch();
        $mac = $devRow ? (string)$devRow['mac'] : '';

        // Idempotency check on ref
        $dupStmt = $pdo->prepare('SELECT id FROM entitlements WHERE reference_id = :ref LIMIT 1');
        $dupStmt->execute([':ref' => $ref]);
        if (!$dupStmt->fetch()) {
            $pdo->beginTransaction();
            if ($mac !== '') {
                $pdo->prepare(
                    "INSERT INTO entitlements (mac, uid_hash, plan_sku, plan_type, source, reference_id, status, expires_at)
                     VALUES (:m, :u, :sku, :pt, 'paymentwall', :ref, 'active', :exp)"
                )->execute([
                    ':m' => $mac,
                    ':u' => $uid,
                    ':sku' => $sku,
                    ':pt' => $planType,
                    ':ref' => $ref,
                    ':exp' => $expiresAt,
                ]);
            } else {
                // Website purchase: issue an activation code tied to this order_ref
                $newCode = 'AR-' . strtoupper(bin2hex(random_bytes(2))) . '-' . strtoupper(bin2hex(random_bytes(2)));
                $pdo->prepare(
                    "INSERT INTO codes (code, plan_sku, plan_type, status, order_ref, buyer_email)
                     VALUES (:c, :sku, :pt, 'unused', :ref, :email)"
                )->execute([
                    ':c' => $newCode,
                    ':sku' => $sku,
                    ':pt' => $planType,
                    ':ref' => $ref,
                    ':email' => $uid,
                ]);
            }
            log_audit($pdo, 'paymentwall_granted', 'paymentwall', $mac ?: $uid, ['sku' => $sku, 'ref' => $ref]);
            $pdo->commit();
        }

        header('Content-Type: text/plain; charset=utf-8');
        echo 'OK';
        exit;
    }

    case 'revoke': {
        $cfg = panel_config();
        $providedSecret = get_header_value('X-Admin-Secret');
        if ($cfg['admin_api_secret'] === '' || !hash_equals($cfg['admin_api_secret'], $providedSecret)) {
            json_out(['ok' => false, 'error' => 'FORBIDDEN'], 403);
        }
        $body = json_decode((string)file_get_contents('php://input'), true) ?: $_POST;
        $mac = normalize_mac((string)($body['mac'] ?? ''));
        $reviewerCode = strtoupper(trim((string)($body['reviewer_code'] ?? '')));

        if ($mac !== '') {
            $pdo->prepare("UPDATE entitlements SET status = 'revoked', updated_at = datetime('now') WHERE mac = :m AND status = 'active'")
                ->execute([':m' => $mac]);
            log_audit($pdo, 'entitlement_revoked', 'admin_api', $mac);
            json_out(['ok' => true, 'revoked' => $mac]);
        }
        if ($reviewerCode !== '') {
            $pdo->prepare('UPDATE reviewers SET revoked = 1 WHERE code = :c')
                ->execute([':c' => $reviewerCode]);
            log_audit($pdo, 'reviewer_revoked', 'admin_api', $reviewerCode);
            json_out(['ok' => true, 'revoked' => $reviewerCode]);
        }
        json_out(['ok' => false, 'error' => 'MISSING_TARGET'], 400);
    }

    // Android-only cloud favorites compatibility (never called by TV build)
    case 'save_favorites': {
        $body = json_decode((string)file_get_contents('php://input'), true) ?: [];
        $mac = normalize_mac((string)($body['mac'] ?? ''));
        if ($mac === '') {
            json_out(['ok' => false, 'error' => 'INVALID_MAC'], 400);
        }
        $jsonFav = json_encode($body['favorites'] ?? [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $pdo->prepare(
            "INSERT INTO android_favorites (mac, favorites_json, updated_at) VALUES (:m, :f, datetime('now'))
             ON CONFLICT(mac) DO UPDATE SET favorites_json = :f2, updated_at = datetime('now')"
        )->execute([':m' => $mac, ':f' => $jsonFav, ':f2' => $jsonFav]);
        json_out(['ok' => true]);
    }

    case 'get_favorites': {
        $mac = normalize_mac((string)($_GET['mac'] ?? ''));
        if ($mac === '') {
            json_out(['ok' => false, 'error' => 'INVALID_MAC'], 400);
        }
        $stmt = $pdo->prepare('SELECT favorites_json FROM android_favorites WHERE mac = :m');
        $stmt->execute([':m' => $mac]);
        $row = $stmt->fetch();
        $fav = $row ? (json_decode((string)$row['favorites_json'], true) ?: []) : [];
        json_out(['ok' => true, 'favorites' => $fav]);
    }

    default:
        json_out(['ok' => false, 'error' => 'UNKNOWN_ACTION'], 400);
}
