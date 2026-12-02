# AR TV Player v8.0.0 — Admin Panel Deployment Guide (`admin-panel/`)

## Requirements
- PHP 8.0+ with `pdo_sqlite` and `openssl` extensions enabled.
- HTTPS (TLS certificate) enabled on your hosting domain (cPanel AutoSSL or Cloudflare Full Strict).
- Protect `admin-panel/data/` from public HTTP access (see `.htaccess` below).

## Security Notice — Legacy Secret Rotation
A hardcoded `PANEL_API_SECRET` was exposed in previous client builds. **Before deploying to production**, you must:
1. Rotate and invalidate the old secret in your server/panel configuration.
2. Generate a brand-new server-side `admin_api_secret` (never placed in any frontend or TV app file).

## Step 1: Upload & Configure `config.local.php`
Upload `admin-panel/` to your PHP hosting, then create `admin-panel/config.local.php` (never commit this file to Git):

```php
<?php
return [
    'db_path' => __DIR__ . '/data/artv_paid.sqlite',
    'admin_api_secret' => 'REPLACE_WITH_NEW_64_CHAR_RANDOM_SECRET',
    'admin_panel_user' => 'admin',
    // Generate with: php -r "echo password_hash('YOUR_STRONG_PASSWORD', PASSWORD_DEFAULT);"
    'admin_panel_pass_hash' => 'REPLACE_WITH_PASSWORD_HASH',
    'paymentwall_project_key' => '[[TODO: PAYMENTWALL_PROJECT_KEY]]',
    'paymentwall_secret_key' => '[[TODO: PAYMENTWALL_SECRET_KEY]]',
    'paymentwall_widget_code' => 'p1_1',
    'allow_insecure_local' => false,
];
```

Create `admin-panel/data/.htaccess` containing:
```apache
Require all denied
```

## Step 2: Configure Paymentwall Pingback
In your Paymentwall Merchant Area:
- Set Pingback Type: **URL**
- Set Pingback URL: `https://YOUR_DOMAIN/admin-panel/api.php?action=paymentwall_pingback`
- Set Signature Version: **3 (SHA-256)**
- Verify products match the SKUs seeded in `schema.sql`:
  - `artv_yearly_usd` — **$4.00 USD / Year**
  - `artv_lifetime_usd` — **$7.00 USD Lifetime**

## Step 3: Local Testing (Development Only)
```bash
ARTV_ALLOW_LOCAL_HTTP=1 php -S 127.0.0.1:8088 -t admin-panel
curl "http://127.0.0.1:8088/api.php?action=config"
curl "http://127.0.0.1:8088/api.php?action=sync_device&mac=02:11:22:33:44:55"
```
