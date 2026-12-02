<?php
/**
 * AR TV Player v8.0.0 — Website Paymentwall Checkout & Activation Code Delivery
 * site/checkout.php
 *
 * Connects to the same SQLite database as admin-panel/api.php.
 * After Paymentwall pingback confirms payment (signature v3), the user's activation code
 * is issued in the `codes` table and retrievable here by email/reference.
 */

declare(strict_types=1);

require_once dirname(__DIR__) . '/admin-panel/db.php';

enforce_https();
$pdo = get_db();
$pubCfg = get_public_config($pdo);

function h(string $s): string {
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

$selectedSku = trim((string)($_GET['sku'] ?? $_POST['sku'] ?? 'artv_yearly_usd'));
$buyerEmail = trim((string)($_POST['email'] ?? $_GET['email'] ?? ''));
$plans = $pubCfg['plans'];
$activePlan = $plans[0] ?? null;
foreach ($plans as $pl) {
    if ($pl['sku'] === $selectedSku) {
        $activePlan = $pl;
        break;
    }
}

$checkoutUrl = '';
if ($buyerEmail !== '' && filter_var($buyerEmail, FILTER_VALIDATE_EMAIL) && $activePlan && $pubCfg['paymentwallProjectKey'] !== '') {
    $params = http_build_query([
        'key' => $pubCfg['paymentwallProjectKey'],
        'uid' => $buyerEmail,
        'widget' => $pubCfg['paymentwallWidgetCode'] ?: 'p1_1',
        'amount' => $activePlan['price'],
        'currencyCode' => $activePlan['currency'] ?: 'USD',
        'ag_name' => $activePlan['name'],
        'ag_external_id' => $activePlan['sku'],
        'ag_type' => 'fixed',
        'email' => $buyerEmail,
    ]);
    $checkoutUrl = 'https://api.paymentwall.com/api/subscription/?' . $params;
}

$issuedCodes = [];
if (isset($_GET['lookup_email']) && filter_var((string)$_GET['lookup_email'], FILTER_VALIDATE_EMAIL)) {
    $stmt = $pdo->prepare('SELECT code, plan_sku, status, created_at FROM codes WHERE buyer_email = :e ORDER BY id DESC LIMIT 10');
    $stmt->execute([':e' => trim((string)$_GET['lookup_email'])]);
    $issuedCodes = $stmt->fetchAll();
}
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Purchase AR TV Player — Checkout</title>
  <style>
    body { margin:0; font-family:system-ui,sans-serif; background:#070914; color:#f8fafc; padding:24px; line-height:1.6; }
    .wrap { max-width:900px; margin:0 auto; }
    .card { background:#101528; border:1px solid #26314f; border-radius:16px; padding:22px; margin-bottom:20px; }
    h1, h2 { color:#fbbf24; margin-top:0; }
    input, select, button { padding:12px; border-radius:10px; border:1px solid #334155; background:#070914; color:#fff; width:100%; margin-bottom:12px; font-size:1rem; }
    button { background:#f59e0b; color:#070914; font-weight:800; border:none; cursor:pointer; }
    iframe { width:100%; min-height:620px; border:2px solid #26314f; border-radius:14px; background:#fff; }
    footer { margin-top:32px; color:#94a3b8; font-size:.9rem; }
    a { color:#fbbf24; }
  </style>
</head>
<body>
<div class="wrap">
  <p><a href="index.html">&larr; Back to Home</a></p>
  <h1>Purchase AR TV Player Subscription (USD)</h1>

  <div class="card">
    <h2>1. Select Plan &amp; Enter Email</h2>
    <form method="post">
      <label>Subscription Plan:</label>
      <select name="sku">
        <?php foreach ($plans as $pl): ?>
          <option value="<?= h($pl['sku']) ?>" <?= ($activePlan && $activePlan['sku'] === $pl['sku']) ? 'selected' : '' ?>>
            <?= h($pl['name']) ?> — $<?= h($pl['price']) ?> <?= h($pl['currency']) ?>
          </option>
        <?php endforeach; ?>
      </select>
      <label>Your Email (used to retrieve your activation code after payment):</label>
      <input type="email" name="email" value="<?= h($buyerEmail) ?>" placeholder="you@example.com" required>
      <button type="submit">Proceed to Paymentwall Checkout</button>
    </form>

    <?php if ($checkoutUrl !== ''): ?>
      <iframe title="Paymentwall Checkout" src="<?= h($checkoutUrl) ?>"></iframe>
    <?php elseif ($buyerEmail !== '' && $pubCfg['paymentwallProjectKey'] === ''): ?>
      <p style="color:#fda4af;">Paymentwall keys are not configured yet on the server. Configure <code>admin-panel/config.local.php</code>.</p>
    <?php endif; ?>
  </div>

  <div class="card">
    <h2>2. Retrieve Your Activation Code After Payment</h2>
    <form method="get">
      <input type="email" name="lookup_email" value="<?= h((string)($_GET['lookup_email'] ?? $buyerEmail)) ?>" placeholder="Enter your purchase email" required>
      <button type="submit">Check Issued Activation Code</button>
    </form>
    <?php if (!empty($issuedCodes)): ?>
      <ul>
        <?php foreach ($issuedCodes as $c): ?>
          <li>Code: <strong style="color:#fbbf24;font-family:monospace;"><?= h($c['code']) ?></strong> (<?= h($c['plan_sku']) ?> — <?= h($c['status']) ?>)</li>
        <?php endforeach; ?>
      </ul>
    <?php elseif (isset($_GET['lookup_email'])): ?>
      <p>No confirmed activation code found for this email yet. Once Paymentwall confirms your payment, your code appears here automatically.</p>
    <?php endif; ?>
  </div>

  <footer>
    &copy; 2026 [[LEGAL_IDENTITY]] &bull; <a href="privacy.html">Privacy</a> &bull; <a href="terms.html">Terms</a> &bull; <a href="refund.html">Refunds</a>
  </footer>
</div>
</body>
</html>
