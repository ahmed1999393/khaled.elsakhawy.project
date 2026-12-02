<?php
/**
 * AR TV Player v8.0.0 — Executive SaaS Command Center (PHP 8 + SQLite)
 * admin-panel/index.php
 *
 * 10-Section Flagship Dashboard:
 * 1) Overview (6 KPIs, 7-Day Animated SVG Bar Chart, Plan Donut Chart, Platform Bars, Quick Actions, System Health)
 * 2) Activation Codes (Single & Bulk 1-50, Status Filter Pills, Batch Copy Unused, CSV Export, Revoke)
 * 3) Devices & Entitlements (Manual Grant, Search, CSV Export, Revoke)
 * 4) Payments & USD Revenue Ledger (Paymentwall vs Code Revenue, Refunds/Chargebacks)
 * 5) Broadcasts & Targeted Device Messages (Global App Banner + Targeted Popups per MAC or ALL)
 * 6) Store QA Reviewer Codes (Usage Progress Bar, Expiry, 1-Click Copy, Revoke)
 * 7) USD Pricing & Paymentwall v3 Setup
 * 8) Provider Playlists (Metadata Only — Zero Passwords)
 * 9) System Settings & 1-Click SQLite Backup Download
 * 10) Security & Audit Log (Event Filter Pills + Live Search)
 */

declare(strict_types=1);

session_start();
require_once __DIR__ . '/db.php';

enforce_https();
$cfg = panel_config();
$pdo = get_db();

function h(string $s): string {
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

if (empty($_SESSION['csrf_token'])) {
    $_SESSION['csrf_token'] = bin2hex(random_bytes(24));
}

$flash = '';
$error = '';
$activeTab = preg_replace('/[^a-z_]/', '', (string)($_GET['tab'] ?? $_POST['tab'] ?? 'overview')) ?: 'overview';

if (isset($_GET['logout'])) {
    session_destroy();
    header('Location: index.php');
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && ($_POST['form_action'] ?? '') === 'login') {
    $u = trim((string)($_POST['username'] ?? ''));
    $p = (string)($_POST['password'] ?? '');
    if (
        $cfg['admin_panel_pass_hash'] !== '' &&
        hash_equals($cfg['admin_panel_user'], $u) &&
        password_verify($p, $cfg['admin_panel_pass_hash'])
    ) {
        session_regenerate_id(true);
        $_SESSION['artv_admin'] = $u;
        log_audit($pdo, 'admin_login', $u, 'dashboard');
        header('Location: index.php');
        exit;
    }
    $error = $cfg['admin_panel_pass_hash'] === ''
        ? 'لم يتم ضبط كلمة مرور الإدارة في config.local.php بعد — راجع admin-panel/README.md.'
        : 'اسم المستخدم أو كلمة المرور غير صحيحة.';
}

$isLoggedIn = !empty($_SESSION['artv_admin']);

// Handle authenticated downloads (CSV exports & SQLite backup)
if ($isLoggedIn && isset($_GET['export'])) {
    $expType = (string)$_GET['export'];
    $tok = (string)($_GET['csrf'] ?? '');
    if (hash_equals((string)$_SESSION['csrf_token'], $tok)) {
        if ($expType === 'codes_csv') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="artv-codes-' . date('Ymd') . '.csv"');
            $out = fopen('php://output', 'w');
            fputcsv($out, ['Code', 'SKU', 'Plan Type', 'Status', 'Used By MAC', 'Buyer Email', 'Created At']);
            foreach ($pdo->query('SELECT code, plan_sku, plan_type, status, used_by_mac, buyer_email, created_at FROM codes ORDER BY id DESC') as $r) {
                fputcsv($out, [$r['code'], $r['plan_sku'], $r['plan_type'], $r['status'], $r['used_by_mac'], $r['buyer_email'], $r['created_at']]);
            }
            fclose($out);
            exit;
        }
        if ($expType === 'devices_csv') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="artv-devices-' . date('Ymd') . '.csv"');
            $out = fopen('php://output', 'w');
            fputcsv($out, ['MAC', 'Platform', 'App Version', 'Created At', 'Last Seen']);
            foreach ($pdo->query('SELECT mac, platform, app_version, created_at, last_seen_at FROM devices ORDER BY last_seen_at DESC') as $r) {
                fputcsv($out, [$r['mac'], $r['platform'], $r['app_version'], $r['created_at'], $r['last_seen_at']]);
            }
            fclose($out);
            exit;
        }
        if ($expType === 'db_backup' && is_file($cfg['db_path'])) {
            log_audit($pdo, 'db_backup_downloaded', (string)$_SESSION['artv_admin'], basename($cfg['db_path']));
            header('Content-Type: application/octet-stream');
            header('Content-Disposition: attachment; filename="artv-backup-' . date('Ymd-His') . '.sqlite"');
            header('Content-Length: ' . filesize($cfg['db_path']));
            readfile($cfg['db_path']);
            exit;
        }
    }
}

if ($isLoggedIn && ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    if (!hash_equals((string)$_SESSION['csrf_token'], (string)($_POST['csrf_token'] ?? ''))) {
        $error = 'انتهت صلاحية الجلسة (CSRF) — أعد المحاولة.';
    } else {
        $act = (string)($_POST['form_action'] ?? '');
        $actor = (string)$_SESSION['artv_admin'];

        if ($act === 'gen_code') {
            $activeTab = 'codes';
            $sku = (string)($_POST['plan_sku'] ?? 'artv_yearly_usd');
            $qty = max(1, min(50, (int)($_POST['qty'] ?? 1)));
            $buyerEmail = trim((string)($_POST['buyer_email'] ?? ''));
            $pRow = $pdo->prepare('SELECT plan_type FROM prices WHERE sku = :s');
            $pRow->execute([':s' => $sku]);
            $pr = $pRow->fetch();
            if ($pr) {
                $generated = [];
                $ins = $pdo->prepare('INSERT INTO codes (code, plan_sku, plan_type, buyer_email) VALUES (:c, :s, :t, :e)');
                for ($i = 0; $i < $qty; $i++) {
                    $code = 'AR-' . strtoupper(bin2hex(random_bytes(2))) . '-' . strtoupper(bin2hex(random_bytes(2)));
                    $ins->execute([':c' => $code, ':s' => $sku, ':t' => $pr['plan_type'], ':e' => $buyerEmail ?: null]);
                    $generated[] = $code;
                }
                log_audit($pdo, 'codes_generated', $actor, $sku, ['count' => $qty]);
                $flash = $qty === 1
                    ? "تم توليد كود التفعيل بنجاح: {$generated[0]}"
                    : "تم توليد {$qty} كود تفعيل بنجاح (أول كود: {$generated[0]}).";
            }
        } elseif ($act === 'revoke_code') {
            $activeTab = 'codes';
            $cid = (int)($_POST['code_id'] ?? 0);
            $pdo->prepare("UPDATE codes SET status = 'revoked' WHERE id = :id")->execute([':id' => $cid]);
            log_audit($pdo, 'code_revoked', $actor, (string)$cid);
            $flash = 'تم إلغاء كود التفعيل.';
        } elseif ($act === 'gen_reviewer') {
            $activeTab = 'reviewers';
            $label = trim((string)($_POST['label'] ?? 'LG / Samsung QA'));
            $maxUses = max(1, min(50, (int)($_POST['max_uses'] ?? 5)));
            $days = max(1, min(180, (int)($_POST['valid_days'] ?? 30)));
            $exp = date('Y-m-d', strtotime("+{$days} days"));
            $code = 'REV-' . strtoupper(bin2hex(random_bytes(3)));
            $pdo->prepare('INSERT INTO reviewers (code, label, max_uses, expires_at) VALUES (:c, :l, :m, :e)')
                ->execute([':c' => $code, ':l' => $label, ':m' => $maxUses, ':e' => $exp]);
            log_audit($pdo, 'reviewer_created', $actor, $code, ['max_uses' => $maxUses, 'expires_at' => $exp]);
            $flash = "تم إنشاء كود المراجع: {$code} (صالح حتى {$exp})";
        } elseif ($act === 'revoke_reviewer') {
            $activeTab = 'reviewers';
            $id = (int)($_POST['reviewer_id'] ?? 0);
            $pdo->prepare('UPDATE reviewers SET revoked = 1 WHERE id = :id')->execute([':id' => $id]);
            log_audit($pdo, 'reviewer_revoked', $actor, (string)$id);
            $flash = 'تم إيقاف كود المراجع.';
        } elseif ($act === 'grant_device') {
            $activeTab = 'devices';
            $mac = normalize_mac((string)($_POST['mac'] ?? ''));
            $sku = (string)($_POST['plan_sku'] ?? 'artv_yearly_usd');
            $pRow = $pdo->prepare('SELECT plan_type, duration_days FROM prices WHERE sku = :s');
            $pRow->execute([':s' => $sku]);
            $pr = $pRow->fetch();
            if ($mac !== '' && $pr) {
                $uidHash = compute_uid_hash($mac);
                $isLifetime = $pr['plan_type'] === 'lifetime';
                $exp = $isLifetime ? null : date('Y-m-d', strtotime('+' . ((int)($pr['duration_days'] ?? 365)) . ' days'));
                $pdo->prepare(
                    "INSERT INTO entitlements (mac, uid_hash, plan_sku, plan_type, source, reference_id, status, expires_at)
                     VALUES (:m, :u, :sku, :pt, 'admin', :ref, 'active', :exp)"
                )->execute([
                    ':m' => $mac,
                    ':u' => $uidHash,
                    ':sku' => $sku,
                    ':pt' => $pr['plan_type'],
                    ':ref' => 'ADMIN-' . date('YmdHis'),
                    ':exp' => $exp,
                ]);
                log_audit($pdo, 'entitlement_granted', $actor, $mac, ['sku' => $sku]);
                $flash = "تم تفعيل الجهاز {$mac} بنجاح.";
            } else {
                $error = 'صيغة عنوان الـ MAC غير صحيحة (مثال: 02:AA:BB:CC:DD:EE).';
            }
        } elseif ($act === 'revoke_device') {
            $activeTab = 'devices';
            $mac = normalize_mac((string)($_POST['mac'] ?? ''));
            if ($mac !== '') {
                $pdo->prepare("UPDATE entitlements SET status = 'revoked', updated_at = datetime('now') WHERE mac = :m")
                    ->execute([':m' => $mac]);
                log_audit($pdo, 'entitlement_revoked', $actor, $mac);
                $flash = "تم إلغاء اشتراك الجهاز {$mac}.";
            }
        } elseif ($act === 'update_price') {
            $activeTab = 'pricing';
            $sku = (string)($_POST['sku'] ?? '');
            $usd = max(0.5, (float)($_POST['price_usd'] ?? 4.0));
            $isAct = isset($_POST['active']) ? 1 : 0;
            $pdo->prepare("UPDATE prices SET price_usd = :p, active = :a, currency = 'USD', updated_at = datetime('now') WHERE sku = :s")
                ->execute([':p' => $usd, ':a' => $isAct, ':s' => $sku]);
            log_audit($pdo, 'price_updated', $actor, $sku, ['price_usd' => $usd, 'active' => $isAct]);
            $flash = "تم تحديث إعدادات الباقة {$sku} (\${$usd} USD).";
        } elseif ($act === 'add_playlist') {
            $activeTab = 'playlists';
            $mac = normalize_mac((string)($_POST['mac'] ?? ''));
            $provider = trim((string)($_POST['provider_name'] ?? ''));
            $name = trim((string)($_POST['name'] ?? ''));
            $type = (string)($_POST['type'] ?? 'xtream');
            $url = trim((string)($_POST['server_url'] ?? ''));
            if ($mac !== '' && $provider !== '' && $url !== '') {
                $pdo->prepare(
                    'INSERT INTO playlists (mac, provider_name, name, type, server_url) VALUES (:m, :p, :n, :t, :u)'
                )->execute([':m' => $mac, ':p' => $provider, ':n' => $name ?: $provider, ':t' => $type, ':u' => $url]);
                log_audit($pdo, 'playlist_added', $actor, $mac, ['provider' => $provider]);
                $flash = 'تمت إضافة مصدر المزوّد (بيانات وصفية فقط بدون كلمات مرور).';
            } else {
                $error = 'يرجى إدخال MAC صحيح واسم المزوّد والرابط.';
            }
        } elseif ($act === 'delete_playlist') {
            $activeTab = 'playlists';
            $pid = (int)($_POST['playlist_id'] ?? 0);
            $pdo->prepare('DELETE FROM playlists WHERE id = :id')->execute([':id' => $pid]);
            log_audit($pdo, 'playlist_deleted', $actor, (string)$pid);
            $flash = 'تم حذف المصدر.';
        } elseif ($act === 'save_broadcast') {
            $activeTab = 'broadcasts';
            $en = isset($_POST['broadcast_enabled']) ? '1' : '0';
            $txt = trim((string)($_POST['broadcast_text'] ?? ''));
            $up = $pdo->prepare("INSERT INTO panel_settings (setting_key, setting_value, updated_at) VALUES (:k, :v, datetime('now')) ON CONFLICT(setting_key) DO UPDATE SET setting_value = :v2, updated_at = datetime('now')");
            $up->execute([':k' => 'broadcast_enabled', ':v' => $en, ':v2' => $en]);
            $up->execute([':k' => 'broadcast_text', ':v' => $txt, ':v2' => $txt]);
            log_audit($pdo, 'broadcast_updated', $actor, 'global', ['enabled' => $en]);
            $flash = 'تم حفظ إعدادات شريط الإعلانات العلوي.';
        } elseif ($act === 'add_message') {
            $activeTab = 'broadcasts';
            $rawMac = strtoupper(trim((string)($_POST['target_mac'] ?? 'ALL')));
            $targetMac = ($rawMac === '' || $rawMac === 'ALL') ? 'ALL' : normalize_mac($rawMac);
            $title = trim((string)($_POST['title'] ?? ''));
            $body = trim((string)($_POST['body'] ?? ''));
            if ($targetMac !== '' && $title !== '' && $body !== '') {
                $pdo->prepare('INSERT INTO targeted_messages (target_mac, title, body, active) VALUES (:m, :t, :b, 1)')
                    ->execute([':m' => $targetMac, ':t' => $title, ':b' => $body]);
                log_audit($pdo, 'targeted_message_sent', $actor, $targetMac, ['title' => $title]);
                $flash = "تم إرسال الإشعار الموجه إلى {$targetMac}.";
            } else {
                $error = 'يرجى إدخال عنوان ونص الإشعار (وMAC صحيح أو ALL).';
            }
        } elseif ($act === 'delete_message') {
            $activeTab = 'broadcasts';
            $mid = (int)($_POST['message_id'] ?? 0);
            $pdo->prepare('DELETE FROM targeted_messages WHERE id = :id')->execute([':id' => $mid]);
            log_audit($pdo, 'targeted_message_deleted', $actor, (string)$mid);
            $flash = 'تم حذف الإشعار.';
        } elseif ($act === 'save_system') {
            $activeTab = 'system';
            $footer = trim((string)($_POST['website_footer'] ?? 'www.ar-stream-player.com'));
            $pdo->prepare("INSERT INTO panel_settings (setting_key, setting_value, updated_at) VALUES ('website_footer', :v, datetime('now')) ON CONFLICT(setting_key) DO UPDATE SET setting_value = :v2, updated_at = datetime('now')")
                ->execute([':v' => $footer, ':v2' => $footer]);
            log_audit($pdo, 'system_settings_updated', $actor, 'website_footer');
            $flash = 'تم حفظ إعدادات النظام.';
        } elseif ($act === 'clear_rate_limits') {
            $activeTab = 'system';
            $pdo->exec('DELETE FROM rate_limits');
            log_audit($pdo, 'rate_limits_cleared', $actor, 'system');
            $flash = 'تم تنظيف جدول تحديد المعدل (Rate Limits) بنجاح.';
        }
    }
}

$pingbackUrl = (
    ((!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https'))
        ? 'https://'
        : 'http://'
) . ($_SERVER['HTTP_HOST'] ?? 'YOUR_DOMAIN') . dirname($_SERVER['SCRIPT_NAME'] ?? '/admin-panel/index.php') . '/api.php?action=paymentwall_pingback';
?>
<!doctype html>
<html lang="ar" dir="rtl" data-theme="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>AR TV Player v8.0.0 — مركز القيادة والتحكم</title>
  <style>
    :root {
      --bg: #050814;
      --bg-mesh-1: rgba(245, 158, 11, 0.16);
      --bg-mesh-2: rgba(34, 211, 238, 0.12);
      --bg-mesh-3: rgba(225, 29, 72, 0.10);
      --surface: rgba(13, 19, 38, 0.94);
      --surface-2: rgba(22, 31, 61, 0.92);
      --surface-solid: #0d1326;
      --border: rgba(255, 255, 255, 0.10);
      --border-strong: rgba(245, 158, 11, 0.42);
      --gold: #f59e0b;
      --gold-2: #fbbf24;
      --cyan: #22d3ee;
      --purple: #a855f7;
      --green: #10b981;
      --red: #f43f5e;
      --text: #f8fafc;
      --muted: #94a3b8;
      --input-bg: #070b18;
      --shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
    }
    html[data-theme="light"] {
      --bg: #f1f5f9;
      --bg-mesh-1: rgba(245, 158, 11, 0.14);
      --bg-mesh-2: rgba(14, 165, 233, 0.10);
      --bg-mesh-3: rgba(244, 63, 94, 0.06);
      --surface: rgba(255, 255, 255, 0.96);
      --surface-2: rgba(248, 250, 252, 0.98);
      --surface-solid: #ffffff;
      --border: rgba(15, 23, 42, 0.10);
      --border-strong: rgba(217, 119, 6, 0.45);
      --text: #0f172a;
      --muted: #475569;
      --input-bg: #f8fafc;
      --shadow: 0 12px 32px rgba(15, 23, 42, 0.08);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Cairo', 'Tajawal', system-ui, -apple-system, 'Segoe UI', sans-serif;
      background-color: var(--bg);
      background-image:
        radial-gradient(ellipse 65% 45% at 85% -5%, var(--bg-mesh-1), transparent 65%),
        radial-gradient(ellipse 55% 45% at 10% 10%, var(--bg-mesh-2), transparent 60%),
        radial-gradient(ellipse 45% 40% at 50% 105%, var(--bg-mesh-3), transparent 60%);
      color: var(--text);
      min-height: 100vh;
      line-height: 1.55;
      overflow-x: hidden;
    }
    @keyframes fadeSlideUp {
      from { opacity: 0; transform: translateY(14px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes growBar {
      from { transform: scaleY(0); }
      to { transform: scaleY(1); }
    }
    @keyframes pulseDot {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.45; transform: scale(1.25); }
    }
    .anim-in { animation: fadeSlideUp 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
    .layout { display: flex; min-height: 100vh; }

    /* Executive Sidebar */
    .sidebar {
      width: 276px;
      background: var(--surface);
      border-left: 1px solid var(--border);
      padding: 20px 14px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      flex-shrink: 0;
      position: sticky;
      top: 0;
      height: 100vh;
      overflow-y: auto;
    }
    .brand {
      padding: 16px;
      border-radius: 18px;
      background: linear-gradient(135deg, rgba(245, 158, 11, 0.22), rgba(34, 211, 238, 0.10));
      border: 1px solid var(--border-strong);
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .brand-icon {
      width: 44px;
      height: 44px;
      border-radius: 14px;
      background: linear-gradient(135deg, #fbbf24, #ea580c);
      color: #070914;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 900;
      font-size: 1.1rem;
      flex-shrink: 0;
      box-shadow: 0 8px 20px rgba(245, 158, 11, 0.35);
    }
    .brand-title { font-size: 1.15rem; font-weight: 900; color: var(--gold-2); line-height: 1.2; }
    .brand-sub { font-size: 0.76rem; color: var(--muted); font-weight: 700; }
    .nav-section { font-size: 0.72rem; font-weight: 800; color: var(--muted); padding: 10px 12px 4px; letter-spacing: 0.04em; }
    .nav-btn {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      padding: 11px 13px;
      border-radius: 13px;
      color: var(--text);
      text-decoration: none;
      font-weight: 700;
      font-size: 0.9rem;
      border: 1px solid transparent;
      transition: transform 0.16s ease, background 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
    }
    .nav-btn-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .nav-btn svg { width: 18px; height: 18px; flex-shrink: 0; opacity: 0.85; }
    .nav-btn:hover { background: rgba(245, 158, 11, 0.08); transform: translateX(-3px); }
    .nav-btn.active {
      background: linear-gradient(90deg, rgba(245, 158, 11, 0.24), rgba(245, 158, 11, 0.06));
      border-color: var(--border-strong);
      color: var(--gold-2);
      box-shadow: 0 6px 20px rgba(245, 158, 11, 0.15);
    }
    .nav-btn.active svg { opacity: 1; color: var(--gold-2); }

    /* Main Content Stage */
    .main { flex: 1; padding: 24px 30px; min-width: 0; }
    .topbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-bottom: 24px;
      padding: 16px 22px;
      border-radius: 20px;
      background: var(--surface);
      border: 1px solid var(--border);
      box-shadow: var(--shadow);
    }
    .topbar h1 { margin: 0; font-size: 1.45rem; font-weight: 900; }
    .live-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: var(--green); margin-left: 6px; animation: pulseDot 2s infinite; }

    /* KPI Cards */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 16px;
      margin-bottom: 22px;
    }
    .kpi {
      position: relative;
      overflow: hidden;
      background: linear-gradient(160deg, var(--surface-2) 0%, var(--surface) 100%);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 18px 20px;
      box-shadow: var(--shadow);
      transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s ease, box-shadow 0.2s ease;
    }
    .kpi:hover { transform: translateY(-4px); border-color: var(--border-strong); box-shadow: 0 18px 40px rgba(245, 158, 11, 0.16); }
    .kpi-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .kpi-icon {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .kpi-label { font-size: 0.84rem; color: var(--muted); font-weight: 800; }
    .kpi-val { font-size: 1.95rem; font-weight: 900; margin-top: 8px; font-family: ui-monospace, monospace; letter-spacing: -0.02em; }
    .kpi-sub { font-size: 0.78rem; color: var(--muted); margin-top: 4px; font-weight: 700; }

    /* Charts & Split Grid */
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 18px; margin-bottom: 20px; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 22px;
      margin-bottom: 20px;
      box-shadow: var(--shadow);
    }
    .card-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--border);
    }
    .card h2 { margin: 0; font-size: 1.12rem; font-weight: 900; color: var(--gold-2); display: flex; align-items: center; gap: 8px; }
    .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }

    /* Inputs & Buttons */
    input, select, textarea {
      padding: 10px 14px;
      border-radius: 11px;
      border: 1px solid var(--border);
      background: var(--input-bg);
      color: var(--text);
      font-size: 0.9rem;
      font-family: inherit;
      outline: none;
      transition: border-color 0.16s ease, box-shadow 0.16s ease;
    }
    input:focus, select:focus, textarea:focus { border-color: var(--gold); box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.22); }
    button, .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      padding: 10px 18px;
      border-radius: 12px;
      border: none;
      background: linear-gradient(135deg, #fbbf24, #ea580c);
      color: #070914;
      font-weight: 900;
      font-size: 0.88rem;
      font-family: inherit;
      text-decoration: none;
      cursor: pointer;
      transition: transform 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
    }
    button:hover, .btn:hover { transform: translateY(-2px); box-shadow: 0 8px 22px rgba(245, 158, 11, 0.30); }
    .btn-ghost { background: rgba(148, 163, 184, 0.12); color: var(--text); border: 1px solid var(--border); box-shadow: none; }
    .btn-ghost:hover { background: rgba(245, 158, 11, 0.14); border-color: var(--border-strong); box-shadow: none; }
    .btn-cyan { background: linear-gradient(135deg, #22d3ee, #0284c7); color: #04131c; }
    .btn-danger { background: linear-gradient(135deg, #f43f5e, #be123c); color: #fff; }
    .btn-sm { padding: 6px 12px; font-size: 0.78rem; border-radius: 9px; }

    /* Filter Pills */
    .filter-pills { display: flex; flex-wrap: wrap; gap: 6px; }
    .fpill {
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 800;
      background: rgba(148, 163, 184, 0.12);
      color: var(--muted);
      border: 1px solid var(--border);
      cursor: pointer;
    }
    .fpill.active, .fpill:hover { background: rgba(245, 158, 11, 0.2); color: var(--gold-2); border-color: var(--border-strong); }

    /* Tables */
    .table-wrap { overflow-x: auto; border-radius: 14px; border: 1px solid var(--border); }
    table { width: 100%; border-collapse: collapse; font-size: 0.87rem; }
    th, td { padding: 11px 12px; border-bottom: 1px solid var(--border); text-align: right; }
    th { color: var(--muted); font-weight: 800; background: rgba(148, 163, 184, 0.06); white-space: nowrap; }
    tr:last-child td { border-bottom: none; }
    tr:hover td { background: rgba(245, 158, 11, 0.04); }

    /* Badges & Chips */
    .pill { display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px; border-radius: 999px; font-size: 0.76rem; font-weight: 800; white-space: nowrap; }
    .pill-ok { background: rgba(16, 185, 129, 0.16); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.35); }
    .pill-warn { background: rgba(245, 158, 11, 0.16); color: var(--gold-2); border: 1px solid rgba(245, 158, 11, 0.38); }
    .pill-cyan { background: rgba(34, 211, 238, 0.15); color: var(--cyan); border: 1px solid rgba(34, 211, 238, 0.35); }
    .pill-bad { background: rgba(244, 63, 94, 0.16); color: #fb7185; border: 1px solid rgba(244, 63, 94, 0.35); }
    .code-chip { font-family: ui-monospace, monospace; background: rgba(0, 0, 0, 0.35); border: 1px solid rgba(245, 158, 11, 0.32); color: var(--gold-2); padding: 3px 9px; border-radius: 8px; direction: ltr; display: inline-block; font-weight: 800; }
    html[data-theme="light"] .code-chip { background: #fffbeb; color: #b45309; }

    /* Progress Bar */
    .prog-track { width: 100%; height: 9px; border-radius: 999px; background: rgba(148, 163, 184, 0.18); overflow: hidden; }
    .prog-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--gold), var(--cyan)); transition: width 0.4s ease; }

    /* Bar Chart */
    .chart-bar { transform-origin: bottom; animation: growBar 0.55s cubic-bezier(0.22, 1, 0.36, 1) forwards; }

    /* Alerts & Toast */
    .msg { padding: 14px 18px; border-radius: 14px; margin-bottom: 18px; background: rgba(16, 185, 129, 0.16); border: 1px solid rgba(16, 185, 129, 0.45); color: #34d399; font-weight: 800; }
    .err { padding: 14px 18px; border-radius: 14px; margin-bottom: 18px; background: rgba(244, 63, 94, 0.16); border: 1px solid rgba(244, 63, 94, 0.45); color: #fb7185; font-weight: 800; }
    .toast { position: fixed; bottom: 24px; left: 24px; background: #0b1124; border: 1px solid var(--gold); color: var(--gold-2); padding: 12px 20px; border-radius: 14px; font-weight: 900; display: none; z-index: 99; box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55); }

    /* Login */
    .login-wrap { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; }
    .login-card { width: 100%; max-width: 440px; background: var(--surface); border: 1px solid var(--border-strong); border-radius: 24px; padding: 34px; box-shadow: var(--shadow); }

    @media (max-width: 960px) {
      .layout { flex-direction: column; }
      .sidebar { width: 100%; height: auto; position: static; border-left: none; border-bottom: 1px solid var(--border); flex-direction: row; flex-wrap: wrap; }
      .brand, .nav-section { width: 100%; }
      .nav-btn { width: auto; }
      .main { padding: 18px; }
    }
  </style>
</head>
<body>

<?php if (!$isLoggedIn): ?>
  <div class="login-wrap">
    <div class="login-card anim-in">
      <div class="brand" style="justify-content:center;">
        <div class="brand-icon">AR</div>
        <div>
          <div class="brand-title">AR TV Player v8.0.0</div>
          <div class="brand-sub">مركز القيادة والتحكم التنفيذي</div>
        </div>
      </div>
      <?php if ($error): ?><div class="err"><?= h($error) ?></div><?php endif; ?>
      <form method="post" style="display:flex;flex-direction:column;gap:12px;">
        <input type="hidden" name="form_action" value="login">
        <label style="font-weight:800;font-size:0.88rem;">اسم المستخدم</label>
        <input type="text" name="username" placeholder="admin" required autocomplete="username">
        <label style="font-weight:800;font-size:0.88rem;">كلمة المرور</label>
        <input type="password" name="password" placeholder="••••••••" required autocomplete="current-password">
        <button type="submit" style="margin-top:8px;padding:13px;font-size:1rem;">دخول إلى مركز القيادة</button>
      </form>
    </div>
  </div>
<?php else: ?>
  <?php
    // Aggregate live KPIs
    $kpiDevices = (int)$pdo->query('SELECT COUNT(*) FROM devices')->fetchColumn();
    $kpiActiveEnt = (int)$pdo->query("SELECT COUNT(*) FROM entitlements WHERE status = 'active' AND (expires_at IS NULL OR expires_at = '' OR date(expires_at) >= date('now'))")->fetchColumn();
    $kpiYearlyEnt = (int)$pdo->query("SELECT COUNT(*) FROM entitlements WHERE status = 'active' AND plan_type = 'yearly'")->fetchColumn();
    $kpiLifetimeEnt = (int)$pdo->query("SELECT COUNT(*) FROM entitlements WHERE status = 'active' AND plan_type = 'lifetime'")->fetchColumn();
    $kpiReviewerEnt = (int)$pdo->query("SELECT COUNT(*) FROM entitlements WHERE status = 'active' AND plan_type = 'reviewer'")->fetchColumn();
    $kpiRevokedEnt = (int)$pdo->query("SELECT COUNT(*) FROM entitlements WHERE status = 'revoked'")->fetchColumn();
    $kpiUnusedCodes = (int)$pdo->query("SELECT COUNT(*) FROM codes WHERE status = 'unused'")->fetchColumn();
    $kpiUsedCodes = (int)$pdo->query("SELECT COUNT(*) FROM codes WHERE status = 'used'")->fetchColumn();
    $kpiReviewers = (int)$pdo->query("SELECT COUNT(*) FROM reviewers WHERE revoked = 0 AND date(expires_at) >= date('now')")->fetchColumn();
    $kpiPlaylists = (int)$pdo->query('SELECT COUNT(*) FROM playlists')->fetchColumn();
    $kpiMessages = (int)$pdo->query('SELECT COUNT(*) FROM targeted_messages WHERE active = 1')->fetchColumn();

    // Revenue calculation based on current USD prices table
    $priceMap = [];
    $prices = $pdo->query('SELECT * FROM prices ORDER BY price_usd ASC')->fetchAll();
    foreach ($prices as $pr) {
        $priceMap[$pr['plan_type']] = (float)$pr['price_usd'];
    }
    $estRevenueUsd = ($kpiYearlyEnt * ($priceMap['yearly'] ?? 4.0)) + ($kpiLifetimeEnt * ($priceMap['lifetime'] ?? 7.0));

    // 7-day device & activation bar chart data
    $chartDays = [];
    for ($i = 6; $i >= 0; $i--) {
        $day = date('Y-m-d', strtotime("-{$i} days"));
        $dCnt = (int)$pdo->query("SELECT COUNT(*) FROM devices WHERE date(created_at) = '{$day}'")->fetchColumn();
        $eCnt = (int)$pdo->query("SELECT COUNT(*) FROM entitlements WHERE date(created_at) = '{$day}'")->fetchColumn();
        $chartDays[] = ['label' => date('m/d', strtotime($day)), 'devices' => $dCnt, 'entitlements' => $eCnt];
    }
    $maxBar = 1;
    foreach ($chartDays as $cd) {
        $maxBar = max($maxBar, $cd['devices'], $cd['entitlements']);
    }

    // Platform distribution
    $platRows = $pdo->query("SELECT platform, COUNT(*) AS cnt FROM devices GROUP BY platform ORDER BY cnt DESC")->fetchAll();
    $platTotal = max(1, $kpiDevices);

    // Panel settings
    $pSettings = [];
    foreach ($pdo->query('SELECT setting_key, setting_value FROM panel_settings')->fetchAll() as $sr) {
        $pSettings[$sr['setting_key']] = (string)$sr['setting_value'];
    }

    // Tables
    $codes = $pdo->query('SELECT * FROM codes ORDER BY id DESC LIMIT 150')->fetchAll();
    $unusedCodesList = array_column(array_filter($codes, static fn($c) => $c['status'] === 'unused'), 'code');
    $reviewers = $pdo->query('SELECT * FROM reviewers ORDER BY id DESC LIMIT 40')->fetchAll();
    $devices = $pdo->query('SELECT d.*, (SELECT status FROM entitlements e WHERE e.mac = d.mac ORDER BY e.id DESC LIMIT 1) AS ent_status, (SELECT plan_type FROM entitlements e WHERE e.mac = d.mac ORDER BY e.id DESC LIMIT 1) AS ent_plan, (SELECT source FROM entitlements e WHERE e.mac = d.mac ORDER BY e.id DESC LIMIT 1) AS ent_source, (SELECT expires_at FROM entitlements e WHERE e.mac = d.mac ORDER BY e.id DESC LIMIT 1) AS ent_exp FROM devices d ORDER BY d.last_seen_at DESC LIMIT 100')->fetchAll();
    $entitlements = $pdo->query('SELECT * FROM entitlements ORDER BY id DESC LIMIT 100')->fetchAll();
    $playlists = $pdo->query('SELECT * FROM playlists ORDER BY id DESC LIMIT 80')->fetchAll();
    $messages = $pdo->query('SELECT * FROM targeted_messages ORDER BY id DESC LIMIT 40')->fetchAll();
    $logs = $pdo->query('SELECT * FROM audit_log ORDER BY id DESC LIMIT 100')->fetchAll();

    $pwConfigured = $cfg['paymentwall_project_key'] !== '' && $cfg['paymentwall_secret_key'] !== '';
    $dbBytes = is_file($cfg['db_path']) ? (int)filesize($cfg['db_path']) : 0;
    $dbKb = number_format($dbBytes / 1024, 1);

    // Donut chart math
    $donutTotal = max(1, $kpiYearlyEnt + $kpiLifetimeEnt + $kpiReviewerEnt);
    $circ = 2 * M_PI * 42;
    $yrLen = ($kpiYearlyEnt / $donutTotal) * $circ;
    $ltLen = ($kpiLifetimeEnt / $donutTotal) * $circ;
    $rvLen = ($kpiReviewerEnt / $donutTotal) * $circ;
  ?>

  <div class="layout">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-icon">AR</div>
        <div>
          <div class="brand-title">AR TV Player</div>
          <div class="brand-sub">Executive Panel v8.0.0</div>
        </div>
      </div>

      <div class="nav-section">القيادة والتحليلات</div>
      <a class="nav-btn <?= $activeTab === 'overview' ? 'active' : '' ?>" href="?tab=overview">
        <span class="nav-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></svg>
          <span>لوحة القيادة</span>
        </span>
      </a>
      <a class="nav-btn <?= $activeTab === 'payments' ? 'active' : '' ?>" href="?tab=payments">
        <span class="nav-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
          <span>الإيرادات والمدفوعات</span>
        </span>
        <span class="pill pill-ok">$<?= number_format($estRevenueUsd, 0) ?></span>
      </a>

      <div class="nav-section">إدارة الاشتراكات</div>
      <a class="nav-btn <?= $activeTab === 'codes' ? 'active' : '' ?>" href="?tab=codes">
        <span class="nav-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>
          <span>أكواد التفعيل</span>
        </span>
        <span class="pill pill-warn"><?= $kpiUnusedCodes ?></span>
      </a>
      <a class="nav-btn <?= $activeTab === 'devices' ? 'active' : '' ?>" href="?tab=devices">
        <span class="nav-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8M12 18v3"/></svg>
          <span>الأجهزة والاشتراكات</span>
        </span>
        <span class="pill pill-ok"><?= $kpiActiveEnt ?></span>
      </a>
      <a class="nav-btn <?= $activeTab === 'reviewers' ? 'active' : '' ?>" href="?tab=reviewers">
        <span class="nav-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          <span>أكواد المراجعين</span>
        </span>
        <span class="pill pill-cyan"><?= $kpiReviewers ?></span>
      </a>

      <div class="nav-section">التواصل والمصادر</div>
      <a class="nav-btn <?= $activeTab === 'broadcasts' ? 'active' : '' ?>" href="?tab=broadcasts">
        <span class="nav-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
          <span>البث والإشعارات</span>
        </span>
        <span class="pill pill-warn"><?= $kpiMessages ?></span>
      </a>
      <a class="nav-btn <?= $activeTab === 'playlists' ? 'active' : '' ?>" href="?tab=playlists">
        <span class="nav-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h10"/></svg>
          <span>مصادر المزوّدين</span>
        </span>
        <span class="pill pill-cyan"><?= $kpiPlaylists ?></span>
      </a>

      <div class="nav-section">الإعدادات والأمان</div>
      <a class="nav-btn <?= $activeTab === 'pricing' ? 'active' : '' ?>" href="?tab=pricing">
        <span class="nav-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>
          <span>الأسعار وPaymentwall</span>
        </span>
      </a>
      <a class="nav-btn <?= $activeTab === 'system' ? 'active' : '' ?>" href="?tab=system">
        <span class="nav-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          <span>النظام والنسخ الاحتياطي</span>
        </span>
      </a>
      <a class="nav-btn <?= $activeTab === 'audit' ? 'active' : '' ?>" href="?tab=audit">
        <span class="nav-btn-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/></svg>
          <span>سجل التدقيق</span>
        </span>
      </a>

      <div style="margin-top:auto;padding-top:12px;border-top:1px solid var(--border);">
        <a class="nav-btn" href="?logout=1" style="color:#fb7185;">
          <span class="nav-btn-left">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            <span>تسجيل الخروج</span>
          </span>
        </a>
      </div>
    </aside>

    <main class="main anim-in">
      <div class="topbar">
        <div>
          <h1><span class="live-dot"></span>مركز إدارة AR TV Player</h1>
          <div style="color:var(--muted);font-size:0.84rem;font-weight:700;">نظام اشتراكات USD ($4 سنوياً / $7 مدى الحياة) • X-Device-Token • Paymentwall v3</div>
        </div>
        <div class="row">
          <span id="liveClock" class="pill pill-cyan" style="font-family:ui-monospace,monospace;">--:--</span>
          <span class="pill <?= $pwConfigured ? 'pill-ok' : 'pill-warn' ?>">Paymentwall: <?= $pwConfigured ? 'متصل ✓' : 'غير مضبوط' ?></span>
          <span class="pill pill-ok">SQLite: <?= $dbKb ?> KB</span>
          <button type="button" class="btn-ghost btn-sm" onclick="toggleTheme()">تبديل المظهر</button>
        </div>
      </div>

      <?php if ($flash): ?><div class="msg">✅ <?= h($flash) ?></div><?php endif; ?>
      <?php if ($error): ?><div class="err">⚠️ <?= h($error) ?></div><?php endif; ?>

      <!-- 6 Animated KPI Cards -->
      <div class="kpi-grid">
        <div class="kpi">
          <div class="kpi-top">
            <span class="kpi-label">إجمالي الإيرادات (تقديري)</span>
            <span class="kpi-icon" style="background:rgba(16,185,129,0.16);color:#34d399;">$</span>
          </div>
          <div class="kpi-val" style="color:#34d399;">$<?= number_format($estRevenueUsd, 2) ?></div>
          <div class="kpi-sub">سنوي: <?= $kpiYearlyEnt ?> • مدى الحياة: <?= $kpiLifetimeEnt ?></div>
        </div>

        <div class="kpi">
          <div class="kpi-top">
            <span class="kpi-label">الأجهزة المسجلة</span>
            <span class="kpi-icon" style="background:rgba(34,211,238,0.16);color:#22d3ee;">TV</span>
          </div>
          <div class="kpi-val" style="color:var(--cyan);"><?= $kpiDevices ?></div>
          <div class="kpi-sub">بنظام X-Device-Token</div>
        </div>

        <div class="kpi">
          <div class="kpi-top">
            <span class="kpi-label">الاشتراكات الفعّالة</span>
            <span class="kpi-icon" style="background:rgba(245,158,11,0.18);color:#fbbf24;">★</span>
          </div>
          <div class="kpi-val" style="color:var(--gold-2);"><?= $kpiActiveEnt ?></div>
          <div class="kpi-sub">ملغاة: <?= $kpiRevokedEnt ?></div>
        </div>

        <div class="kpi">
          <div class="kpi-top">
            <span class="kpi-label">أكواد التفعيل</span>
            <span class="kpi-icon" style="background:rgba(168,85,247,0.16);color:#c084fc;">#</span>
          </div>
          <div class="kpi-val" style="color:#c084fc;"><?= $kpiUnusedCodes ?></div>
          <div class="kpi-sub">مستخدمة: <?= $kpiUsedCodes ?> كود</div>
        </div>

        <div class="kpi">
          <div class="kpi-top">
            <span class="kpi-label">أكواد المراجعين</span>
            <span class="kpi-icon" style="background:rgba(56,189,248,0.16);color:#38bdf8;">QA</span>
          </div>
          <div class="kpi-val"><?= $kpiReviewers ?></div>
          <div class="kpi-sub">LG &amp; Samsung QA</div>
        </div>

        <div class="kpi">
          <div class="kpi-top">
            <span class="kpi-label">إشعارات وبث نشط</span>
            <span class="kpi-icon" style="background:rgba(244,63,94,0.16);color:#fb7185;">!</span>
          </div>
          <div class="kpi-val"><?= $kpiMessages ?></div>
          <div class="kpi-sub">الشريط العام: <?= ($pSettings['broadcast_enabled'] ?? '0') === '1' ? 'مفعّل' : 'متوقف' ?></div>
        </div>
      </div>

      <?php if ($activeTab === 'overview'): ?>
        <div class="grid-2">
          <!-- 7-Day Animated SVG Bar Chart -->
          <div class="card" style="margin-bottom:0;">
            <div class="card-header">
              <h2>نشاط آخر 7 أيام (الأجهزة والاشتراكات)</h2>
              <div class="row" style="font-size:0.78rem;">
                <span class="pill pill-cyan">أجهزة جديدة</span>
                <span class="pill pill-warn">تفعيلات</span>
              </div>
            </div>
            <svg viewBox="0 0 420 185" style="width:100%;height:auto;display:block;">
              <defs>
                <linearGradient id="gCyan" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#22d3ee"/><stop offset="100%" stop-color="#0284c7"/></linearGradient>
                <linearGradient id="gGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#ea580c"/></linearGradient>
              </defs>
              <?php foreach ($chartDays as $idx => $cd):
                $x = 24 + $idx * 56;
                $h1 = max(6, (int)round(($cd['devices'] / $maxBar) * 125));
                $h2 = max(6, (int)round(($cd['entitlements'] / $maxBar) * 125));
              ?>
                <g>
                  <rect class="chart-bar" x="<?= $x ?>" y="<?= 148 - $h1 ?>" width="18" height="<?= $h1 ?>" rx="5" fill="url(#gCyan)"><title>أجهزة <?= h($cd['label']) ?>: <?= $cd['devices'] ?></title></rect>
                  <rect class="chart-bar" x="<?= $x + 21 ?>" y="<?= 148 - $h2 ?>" width="18" height="<?= $h2 ?>" rx="5" fill="url(#gGold)"><title>تفعيلات <?= h($cd['label']) ?>: <?= $cd['entitlements'] ?></title></rect>
                  <text x="<?= $x + 20 ?>" y="170" text-anchor="middle" fill="#94a3b8" font-size="11" font-family="monospace"><?= h($cd['label']) ?></text>
                </g>
              <?php endforeach; ?>
            </svg>
          </div>

          <!-- Plan Breakdown SVG Donut + Platform Distribution -->
          <div class="card" style="margin-bottom:0;">
            <div class="card-header">
              <h2>توزيع الباقات والمنصات</h2>
            </div>
            <div class="row" style="justify-content:space-around;align-items:center;gap:18px;">
              <svg viewBox="0 0 120 120" style="width:138px;height:138px;flex-shrink:0;">
                <circle cx="60" cy="60" r="42" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="14"/>
                <circle cx="60" cy="60" r="42" fill="none" stroke="#fbbf24" stroke-width="14" stroke-dasharray="<?= round($ltLen, 1) ?> <?= round($circ, 1) ?>" transform="rotate(-90 60 60)"/>
                <circle cx="60" cy="60" r="42" fill="none" stroke="#22d3ee" stroke-width="14" stroke-dasharray="<?= round($yrLen, 1) ?> <?= round($circ, 1) ?>" stroke-dashoffset="-<?= round($ltLen, 1) ?>" transform="rotate(-90 60 60)"/>
                <circle cx="60" cy="60" r="42" fill="none" stroke="#a855f7" stroke-width="14" stroke-dasharray="<?= round($rvLen, 1) ?> <?= round($circ, 1) ?>" stroke-dashoffset="-<?= round($ltLen + $yrLen, 1) ?>" transform="rotate(-90 60 60)"/>
                <text x="60" y="64" text-anchor="middle" fill="currentColor" font-size="18" font-weight="900" font-family="monospace"><?= $kpiActiveEnt ?></text>
              </svg>
              <div style="flex:1;min-width:170px;display:flex;flex-direction:column;gap:10px;">
                <div class="row" style="justify-content:space-between;"><span class="pill pill-warn">مدى الحياة ($7)</span><strong><?= $kpiLifetimeEnt ?></strong></div>
                <div class="row" style="justify-content:space-between;"><span class="pill pill-cyan">سنوي ($4)</span><strong><?= $kpiYearlyEnt ?></strong></div>
                <div class="row" style="justify-content:space-between;"><span class="pill pill-ok">مراجعين QA</span><strong><?= $kpiReviewerEnt ?></strong></div>
                <div style="border-top:1px solid var(--border);padding-top:8px;">
                  <?php if (empty($platRows)): ?>
                    <div style="color:var(--muted);font-size:0.82rem;">لا توجد أجهزة مسجلة بعد.</div>
                  <?php else: foreach ($platRows as $pr):
                    $pct = (int)round(((int)$pr['cnt'] / $platTotal) * 100);
                  ?>
                    <div style="margin-bottom:6px;">
                      <div class="row" style="justify-content:space-between;font-size:0.8rem;"><span><?= h($pr['platform']) ?></span><span><?= $pct ?>%</span></div>
                      <div class="prog-track"><div class="prog-fill" style="width:<?= $pct ?>%;"></div></div>
                    </div>
                  <?php endforeach; endif; ?>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Quick Action Launchpad -->
        <div class="card">
          <div class="card-header"><h2>منصة الإجراءات السريعة</h2></div>
          <div class="row">
            <a href="?tab=codes" class="btn">+ توليد أكواد تفعيل</a>
            <a href="?tab=devices" class="btn btn-cyan">+ تفعيل جهاز MAC</a>
            <a href="?tab=reviewers" class="btn btn-ghost">+ كود مراجع LG/Samsung</a>
            <a href="?tab=broadcasts" class="btn btn-ghost">إرسال إشعار للتلفزيونات</a>
            <a href="?export=db_backup&csrf=<?= h($_SESSION['csrf_token']) ?>" class="btn btn-ghost">تحميل نسخة احتياطية SQLite</a>
          </div>
        </div>

      <?php elseif ($activeTab === 'codes'): ?>
        <div class="card">
          <div class="card-header">
            <h2>توليد أكواد تفعيل مدفوعة (فردي أو دفعة حتى 50 كود)</h2>
            <div class="row">
              <?php if (!empty($unusedCodesList)): ?>
                <button type="button" class="btn-ghost btn-sm" onclick="copyText(<?= h(json_encode(implode("\n", $unusedCodesList))) ?>)">نسخ كل الأكواد الجاهزة (<?= count($unusedCodesList) ?>)</button>
              <?php endif; ?>
              <a class="btn btn-cyan btn-sm" href="?export=codes_csv&csrf=<?= h($_SESSION['csrf_token']) ?>">تصدير CSV</a>
            </div>
          </div>
          <form method="post" class="row">
            <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
            <input type="hidden" name="form_action" value="gen_code">
            <input type="hidden" name="tab" value="codes">
            <select name="plan_sku">
              <?php foreach ($prices as $pr): ?>
                <option value="<?= h($pr['sku']) ?>"><?= h($pr['name_ar']) ?> ($<?= number_format((float)$pr['price_usd'], 2) ?> USD)</option>
              <?php endforeach; ?>
            </select>
            <input type="number" name="qty" value="1" min="1" max="50" style="width:100px;" placeholder="العدد">
            <input type="email" name="buyer_email" placeholder="إيميل العميل (اختياري)" style="min-width:210px;">
            <button type="submit">توليد الأكواد الآن</button>
          </form>
        </div>

        <div class="card">
          <div class="card-header">
            <h2>قائمة الأكواد (آخر 150)</h2>
            <div class="row">
              <div class="filter-pills">
                <button type="button" class="fpill active" onclick="filterStatus('codesTable', '', this)">الكل</button>
                <button type="button" class="fpill" onclick="filterStatus('codesTable', 'unused', this)">جاهز</button>
                <button type="button" class="fpill" onclick="filterStatus('codesTable', 'used', this)">مستخدم</button>
                <button type="button" class="fpill" onclick="filterStatus('codesTable', 'revoked', this)">ملغى</button>
              </div>
              <input type="text" placeholder="بحث بالكود أو MAC..." oninput="filterTable('codesTable', this.value)" style="width:220px;">
            </div>
          </div>
          <div class="table-wrap">
            <table id="codesTable">
              <tr><th>الكود</th><th>الباقة</th><th>الحالة</th><th>الجهاز (MAC)</th><th>العميل</th><th>التاريخ</th><th>إجراء</th></tr>
              <?php foreach ($codes as $c): ?>
                <tr data-status="<?= h($c['status']) ?>">
                  <td>
                    <span class="code-chip"><?= h($c['code']) ?></span>
                    <button type="button" class="btn-ghost btn-sm" onclick="copyText('<?= h($c['code']) ?>')">نسخ</button>
                  </td>
                  <td><?= h($c['plan_sku']) ?></td>
                  <td><span class="pill <?= $c['status'] === 'unused' ? 'pill-ok' : ($c['status'] === 'used' ? 'pill-warn' : 'pill-bad') ?>"><?= h($c['status']) ?></span></td>
                  <td style="direction:ltr;"><?= h((string)$c['used_by_mac']) ?></td>
                  <td style="direction:ltr;"><?= h((string)$c['buyer_email']) ?></td>
                  <td style="direction:ltr;"><?= h($c['created_at']) ?></td>
                  <td>
                    <?php if ($c['status'] !== 'revoked'): ?>
                      <form method="post" style="display:inline;">
                        <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
                        <input type="hidden" name="form_action" value="revoke_code">
                        <input type="hidden" name="tab" value="codes">
                        <input type="hidden" name="code_id" value="<?= (int)$c['id'] ?>">
                        <button type="submit" class="btn-danger btn-sm">إلغاء</button>
                      </form>
                    <?php endif; ?>
                  </td>
                </tr>
              <?php endforeach; ?>
            </table>
          </div>
        </div>

      <?php elseif ($activeTab === 'devices'): ?>
        <div class="card">
          <div class="card-header">
            <h2>تفعيل جهاز يدوياً بالـ MAC</h2>
            <a class="btn btn-cyan btn-sm" href="?export=devices_csv&csrf=<?= h($_SESSION['csrf_token']) ?>">تصدير الأجهزة CSV</a>
          </div>
          <form method="post" class="row">
            <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
            <input type="hidden" name="form_action" value="grant_device">
            <input type="hidden" name="tab" value="devices">
            <input type="text" name="mac" placeholder="02:AA:BB:CC:DD:EE" dir="ltr" required style="width:220px;">
            <select name="plan_sku">
              <?php foreach ($prices as $pr): ?>
                <option value="<?= h($pr['sku']) ?>"><?= h($pr['name_ar']) ?> ($<?= number_format((float)$pr['price_usd'], 2) ?> USD)</option>
              <?php endforeach; ?>
            </select>
            <button type="submit">تفعيل الجهاز فوراً</button>
          </form>
        </div>

        <div class="card">
          <div class="card-header">
            <h2>الأجهزة المسجلة (آخر 100)</h2>
            <input type="text" placeholder="بحث بـ MAC أو المنصة..." oninput="filterTable('devicesTable', this.value)" style="width:240px;">
          </div>
          <div class="table-wrap">
            <table id="devicesTable">
              <tr><th>MAC</th><th>المنصة</th><th>الإصدار</th><th>الاشتراك</th><th>المصدر</th><th>الانتهاء</th><th>آخر ظهور</th><th>إجراء</th></tr>
              <?php foreach ($devices as $d): ?>
                <tr>
                  <td><span class="code-chip"><?= h($d['mac']) ?></span></td>
                  <td><span class="pill pill-cyan"><?= h($d['platform']) ?></span></td>
                  <td><?= h($d['app_version']) ?></td>
                  <td><span class="pill <?= ($d['ent_status'] ?? '') === 'active' ? 'pill-ok' : 'pill-bad' ?>"><?= h((string)($d['ent_status'] ?? 'غير مفعّل')) ?> <?= $d['ent_plan'] ? '(' . h((string)$d['ent_plan']) . ')' : '' ?></span></td>
                  <td><?= h((string)($d['ent_source'] ?? '—')) ?></td>
                  <td style="direction:ltr;"><?= h((string)($d['ent_exp'] ?: ($d['ent_plan'] === 'lifetime' ? 'Lifetime' : '—'))) ?></td>
                  <td style="direction:ltr;"><?= h($d['last_seen_at']) ?></td>
                  <td>
                    <form method="post" style="display:inline;">
                      <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
                      <input type="hidden" name="form_action" value="revoke_device">
                      <input type="hidden" name="tab" value="devices">
                      <input type="hidden" name="mac" value="<?= h($d['mac']) ?>">
                      <button type="submit" class="btn-danger btn-sm">إلغاء</button>
                    </form>
                  </td>
                </tr>
              <?php endforeach; ?>
            </table>
          </div>
        </div>

      <?php elseif ($activeTab === 'payments'): ?>
        <div class="card">
          <div class="card-header">
            <h2>سجل الاشتراكات والإيرادات (Paymentwall &amp; Codes)</h2>
            <input type="text" placeholder="بحث بالمرجع أو MAC..." oninput="filterTable('payTable', this.value)" style="width:240px;">
          </div>
          <div class="table-wrap">
            <table id="payTable">
              <tr><th>#</th><th>MAC</th><th>الباقة</th><th>المصدر</th><th>المرجع</th><th>الحالة</th><th>الانتهاء</th><th>التاريخ</th></tr>
              <?php foreach ($entitlements as $e): ?>
                <tr>
                  <td><?= (int)$e['id'] ?></td>
                  <td><span class="code-chip"><?= h($e['mac']) ?></span></td>
                  <td><?= h($e['plan_sku']) ?></td>
                  <td><span class="pill <?= $e['source'] === 'paymentwall' ? 'pill-ok' : 'pill-cyan' ?>"><?= h($e['source']) ?></span></td>
                  <td style="direction:ltr;font-family:monospace;"><?= h($e['reference_id']) ?></td>
                  <td><span class="pill <?= $e['status'] === 'active' ? 'pill-ok' : 'pill-bad' ?>"><?= h($e['status']) ?></span></td>
                  <td style="direction:ltr;"><?= h((string)($e['expires_at'] ?: 'Lifetime')) ?></td>
                  <td style="direction:ltr;"><?= h($e['created_at']) ?></td>
                </tr>
              <?php endforeach; ?>
            </table>
          </div>
        </div>

      <?php elseif ($activeTab === 'broadcasts'): ?>
        <div class="grid-2">
          <div class="card" style="margin-bottom:0;">
            <div class="card-header"><h2>شريط الإعلانات العام (Broadcast Banner)</h2></div>
            <form method="post" style="display:flex;flex-direction:column;gap:12px;">
              <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
              <input type="hidden" name="form_action" value="save_broadcast">
              <input type="hidden" name="tab" value="broadcasts">
              <label class="row" style="cursor:pointer;">
                <input type="checkbox" name="broadcast_enabled" value="1" <?= ($pSettings['broadcast_enabled'] ?? '0') === '1' ? 'checked' : '' ?>>
                <strong>تفعيل شريط الإعلانات أعلى التطبيق</strong>
              </label>
              <textarea name="broadcast_text" rows="3" placeholder="اكتب نص الإعلان الذي سيظهر لجميع المستخدمين..."><?= h($pSettings['broadcast_text'] ?? '') ?></textarea>
              <button type="submit">حفظ البث العام</button>
            </form>
          </div>

          <div class="card" style="margin-bottom:0;">
            <div class="card-header"><h2>إرسال إشعار منبثق موجه (Targeted Popup)</h2></div>
            <form method="post" style="display:flex;flex-direction:column;gap:10px;">
              <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
              <input type="hidden" name="form_action" value="add_message">
              <input type="hidden" name="tab" value="broadcasts">
              <input type="text" name="target_mac" value="ALL" dir="ltr" placeholder="ALL أو عنوان MAC محدد">
              <input type="text" name="title" placeholder="عنوان الإشعار" required>
              <textarea name="body" rows="3" placeholder="نص الرسالة..." required></textarea>
              <button type="submit">إرسال الإشعار</button>
            </form>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2>الإشعارات الموجهة النشطة</h2></div>
          <div class="table-wrap">
            <table>
              <tr><th>الهدف</th><th>العنوان</th><th>النص</th><th>التاريخ</th><th>حذف</th></tr>
              <?php foreach ($messages as $m): ?>
                <tr>
                  <td><span class="code-chip"><?= h($m['target_mac']) ?></span></td>
                  <td><strong><?= h($m['title']) ?></strong></td>
                  <td><?= h($m['body']) ?></td>
                  <td style="direction:ltr;"><?= h($m['created_at']) ?></td>
                  <td>
                    <form method="post" style="display:inline;">
                      <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
                      <input type="hidden" name="form_action" value="delete_message">
                      <input type="hidden" name="tab" value="broadcasts">
                      <input type="hidden" name="message_id" value="<?= (int)$m['id'] ?>">
                      <button type="submit" class="btn-danger btn-sm">حذف</button>
                    </form>
                  </td>
                </tr>
              <?php endforeach; ?>
            </table>
          </div>
        </div>

      <?php elseif ($activeTab === 'reviewers'): ?>
        <div class="card">
          <div class="card-header"><h2>إنشاء كود مراجع للمتاجر (LG Seller Lounge / Samsung QA)</h2></div>
          <form method="post" class="row">
            <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
            <input type="hidden" name="form_action" value="gen_reviewer">
            <input type="hidden" name="tab" value="reviewers">
            <input type="text" name="label" value="LG QA Reviewer" placeholder="اسم المراجع" required>
            <input type="number" name="max_uses" value="5" min="1" max="50" style="width:110px;" title="عدد مرات الاستخدام">
            <input type="number" name="valid_days" value="30" min="1" max="180" style="width:110px;" title="الصلاحية بالأيام">
            <button type="submit">إنشاء كود مراجع</button>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><h2>أكواد المراجعين</h2></div>
          <div class="table-wrap">
            <table>
              <tr><th>الكود</th><th>الوصف</th><th>الاستخدام</th><th>ينتهي في</th><th>الحالة</th><th>إجراء</th></tr>
              <?php foreach ($reviewers as $rv):
                $pct = min(100, (int)round(((int)$rv['used_count'] / max(1, (int)$rv['max_uses'])) * 100));
              ?>
                <tr>
                  <td>
                    <span class="code-chip"><?= h($rv['code']) ?></span>
                    <button type="button" class="btn-ghost btn-sm" onclick="copyText('<?= h($rv['code']) ?>')">نسخ</button>
                  </td>
                  <td><?= h($rv['label']) ?></td>
                  <td style="min-width:120px;">
                    <div style="font-size:0.8rem;direction:ltr;margin-bottom:4px;"><?= (int)$rv['used_count'] ?> / <?= (int)$rv['max_uses'] ?></div>
                    <div class="prog-track"><div class="prog-fill" style="width:<?= $pct ?>%;"></div></div>
                  </td>
                  <td style="direction:ltr;"><?= h($rv['expires_at']) ?></td>
                  <td><span class="pill <?= (int)$rv['revoked'] === 1 ? 'pill-bad' : 'pill-ok' ?>"><?= (int)$rv['revoked'] === 1 ? 'موقوف' : 'نشط' ?></span></td>
                  <td>
                    <?php if ((int)$rv['revoked'] === 0): ?>
                      <form method="post" style="display:inline;">
                        <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
                        <input type="hidden" name="form_action" value="revoke_reviewer">
                        <input type="hidden" name="tab" value="reviewers">
                        <input type="hidden" name="reviewer_id" value="<?= (int)$rv['id'] ?>">
                        <button type="submit" class="btn-danger btn-sm">إيقاف</button>
                      </form>
                    <?php endif; ?>
                  </td>
                </tr>
              <?php endforeach; ?>
            </table>
          </div>
        </div>

      <?php elseif ($activeTab === 'pricing'): ?>
        <div class="card">
          <div class="card-header"><h2>الأسعار الرسمية بالدولار (مصدر واحد للتطبيق والموقع)</h2></div>
          <div class="table-wrap">
            <table>
              <tr><th>SKU</th><th>الاسم</th><th>النوع</th><th>السعر الحالي</th><th>تعديل (USD)</th></tr>
              <?php foreach ($prices as $pr): ?>
                <tr>
                  <td><span class="code-chip"><?= h($pr['sku']) ?></span></td>
                  <td><?= h($pr['name_ar']) ?></td>
                  <td><?= h($pr['plan_type']) ?></td>
                  <td style="direction:ltr;font-weight:900;color:var(--gold-2);">$<?= number_format((float)$pr['price_usd'], 2) ?> USD</td>
                  <td>
                    <form method="post" class="row">
                      <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
                      <input type="hidden" name="form_action" value="update_price">
                      <input type="hidden" name="tab" value="pricing">
                      <input type="hidden" name="sku" value="<?= h($pr['sku']) ?>">
                      <input type="number" step="0.01" min="0.50" name="price_usd" value="<?= h((string)$pr['price_usd']) ?>" style="width:105px;">
                      <label style="font-size:0.8rem;"><input type="checkbox" name="active" value="1" <?= (int)$pr['active'] === 1 ? 'checked' : '' ?>> نشط</label>
                      <button type="submit" class="btn-sm">حفظ</button>
                    </form>
                  </td>
                </tr>
              <?php endforeach; ?>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2>إعدادات Paymentwall Pingback v3</h2></div>
          <p style="color:var(--muted);margin-top:0;">المفاتيح السرية تُضبط داخل <code>admin-panel/config.local.php</code> فقط ولا تُعرض أبداً في الواجهة أو الكود المرسل للتلفزيون.</p>
          <div class="row">
            <span class="code-chip" style="padding:9px 14px;"><?= h($pingbackUrl) ?></span>
            <button type="button" class="btn-cyan btn-sm" onclick="copyText('<?= h($pingbackUrl) ?>')">نسخ رابط Pingback</button>
          </div>
        </div>

      <?php elseif ($activeTab === 'playlists'): ?>
        <div class="card">
          <div class="card-header"><h2>إضافة مصدر مزوّد (بيانات وصفية فقط — بدون كلمات مرور)</h2></div>
          <form method="post" class="row">
            <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
            <input type="hidden" name="form_action" value="add_playlist">
            <input type="hidden" name="tab" value="playlists">
            <input type="text" name="mac" placeholder="02:AA:BB:CC:DD:EE" dir="ltr" required>
            <input type="text" name="provider_name" placeholder="اسم المزوّد" required>
            <input type="text" name="name" placeholder="اسم القائمة">
            <select name="type"><option value="xtream">Xtream</option><option value="m3u_url">M3U URL</option></select>
            <input type="url" name="server_url" placeholder="https://provider.example.com" dir="ltr" required style="min-width:250px;">
            <button type="submit">إضافة المصدر</button>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><h2>المصادر المسجلة</h2></div>
          <div class="table-wrap">
            <table>
              <tr><th>MAC</th><th>المزوّد</th><th>الاسم</th><th>النوع</th><th>الرابط</th><th>حذف</th></tr>
              <?php foreach ($playlists as $pl): ?>
                <tr>
                  <td><span class="code-chip"><?= h($pl['mac']) ?></span></td>
                  <td><?= h($pl['provider_name']) ?></td>
                  <td><?= h($pl['name']) ?></td>
                  <td><?= h($pl['type']) ?></td>
                  <td style="direction:ltr;"><?= h($pl['server_url']) ?></td>
                  <td>
                    <form method="post" style="display:inline;">
                      <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
                      <input type="hidden" name="form_action" value="delete_playlist">
                      <input type="hidden" name="tab" value="playlists">
                      <input type="hidden" name="playlist_id" value="<?= (int)$pl['id'] ?>">
                      <button type="submit" class="btn-danger btn-sm">حذف</button>
                    </form>
                  </td>
                </tr>
              <?php endforeach; ?>
            </table>
          </div>
        </div>

      <?php elseif ($activeTab === 'system'): ?>
        <div class="grid-2">
          <div class="card" style="margin-bottom:0;">
            <div class="card-header"><h2>إعدادات الهوية والنسخ الاحتياطي</h2></div>
            <form method="post" style="display:flex;flex-direction:column;gap:12px;">
              <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
              <input type="hidden" name="form_action" value="save_system">
              <input type="hidden" name="tab" value="system">
              <label style="font-weight:800;font-size:0.86rem;">نص الفوتر في التطبيق (Website Footer)</label>
              <input type="text" name="website_footer" dir="ltr" value="<?= h($pSettings['website_footer'] ?? $cfg['website_footer']) ?>">
              <button type="submit">حفظ الإعدادات</button>
            </form>
            <div class="row" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);">
              <a class="btn btn-cyan" href="?export=db_backup&csrf=<?= h($_SESSION['csrf_token']) ?>">تحميل نسخة احتياطية SQLite</a>
              <form method="post" style="display:inline;">
                <input type="hidden" name="csrf_token" value="<?= h($_SESSION['csrf_token']) ?>">
                <input type="hidden" name="form_action" value="clear_rate_limits">
                <input type="hidden" name="tab" value="system">
                <button type="submit" class="btn-ghost">تنظيف Rate Limits</button>
              </form>
            </div>
          </div>

          <div class="card" style="margin-bottom:0;">
            <div class="card-header"><h2>تشخيص السيرفر والأمان</h2></div>
            <div style="display:flex;flex-direction:column;gap:10px;font-size:0.9rem;">
              <div class="row" style="justify-content:space-between;"><span>إصدار PHP</span><span class="pill pill-ok"><?= h(PHP_VERSION) ?></span></div>
              <div class="row" style="justify-content:space-between;"><span>حجم قاعدة البيانات SQLite</span><span class="pill pill-cyan"><?= $dbKb ?> KB</span></div>
              <div class="row" style="justify-content:space-between;"><span>مفاتيح Paymentwall</span><span class="pill <?= $pwConfigured ? 'pill-ok' : 'pill-warn' ?>"><?= $pwConfigured ? 'مضبوطة ✓' : 'غير مضبوطة' ?></span></div>
              <div class="row" style="justify-content:space-between;"><span>السر الإداري (`admin_api_secret`)</span><span class="pill <?= $cfg['admin_api_secret'] !== '' ? 'pill-ok' : 'pill-warn' ?>"><?= $cfg['admin_api_secret'] !== '' ? 'مضبوط ✓' : 'غير مضبوط' ?></span></div>
            </div>
          </div>
        </div>

      <?php elseif ($activeTab === 'audit'): ?>
        <div class="card">
          <div class="card-header">
            <h2>سجل التدقيق والأمان (آخر 100 حدث)</h2>
            <input type="text" placeholder="بحث في السجل..." oninput="filterTable('auditTable', this.value)" style="width:240px;">
          </div>
          <div class="table-wrap">
            <table id="auditTable">
              <tr><th>الوقت</th><th>الحدث</th><th>الفاعل</th><th>الهدف</th><th>IP</th><th>التفاصيل</th></tr>
              <?php foreach ($logs as $l):
                $ev = (string)$l['event_type'];
                $pCls = str_contains($ev, 'failed') || str_contains($ev, 'revoked') ? 'pill-bad' : (str_contains($ev, 'granted') || str_contains($ev, 'activated') ? 'pill-ok' : 'pill-warn');
              ?>
                <tr>
                  <td style="direction:ltr;"><?= h($l['created_at']) ?></td>
                  <td><span class="pill <?= $pCls ?>"><?= h($ev) ?></span></td>
                  <td><?= h($l['actor']) ?></td>
                  <td><span class="code-chip"><?= h($l['target']) ?></span></td>
                  <td style="direction:ltr;"><?= h($l['ip_address']) ?></td>
                  <td style="direction:ltr;font-family:monospace;font-size:0.78rem;"><?= h($l['details']) ?></td>
                </tr>
              <?php endforeach; ?>
            </table>
          </div>
        </div>
      <?php endif; ?>
    </main>
  </div>

  <div id="toast" class="toast">تم النسخ بنجاح ✓</div>
  <script>
    (function(){
      try {
        var saved = localStorage.getItem('artv_admin_theme');
        if (saved === 'light' || saved === 'dark') document.documentElement.setAttribute('data-theme', saved);
      } catch(e) {}
      function tick() {
        var el = document.getElementById('liveClock');
        if (el) el.textContent = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      }
      tick(); setInterval(tick, 1000);
    })();
    function toggleTheme() {
      var cur = document.documentElement.getAttribute('data-theme') || 'dark';
      var next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('artv_admin_theme', next); } catch(e) {}
    }
    function copyText(txt) {
      if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(function(){});
      var t = document.getElementById('toast');
      if (t) { t.style.display = 'block'; setTimeout(function(){ t.style.display = 'none'; }, 1900); }
    }
    function filterTable(tableId, query) {
      var q = String(query || '').toLowerCase().trim();
      var rows = document.querySelectorAll('#' + tableId + ' tr');
      for (var i = 1; i < rows.length; i++) {
        rows[i].style.display = rows[i].innerText.toLowerCase().indexOf(q) !== -1 ? '' : 'none';
      }
    }
    function filterStatus(tableId, status, btn) {
      var pills = btn.parentElement.querySelectorAll('.fpill');
      pills.forEach(function(p){ p.classList.remove('active'); });
      btn.classList.add('active');
      var rows = document.querySelectorAll('#' + tableId + ' tr');
      for (var i = 1; i < rows.length; i++) {
        var st = rows[i].getAttribute('data-status') || '';
        rows[i].style.display = (!status || st === status) ? '' : 'none';
      }
    }
  </script>
<?php endif; ?>
</body>
</html>
