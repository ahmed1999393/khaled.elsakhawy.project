-- AR TV Player v8.0.0 — Admin Panel SQLite Schema (PHP 8 + SQLite)
-- admin-panel/schema.sql

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS devices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mac TEXT NOT NULL UNIQUE,
    uid_hash TEXT NOT NULL,
    device_token TEXT NOT NULL UNIQUE,
    platform TEXT NOT NULL DEFAULT 'smart_tv',
    app_version TEXT NOT NULL DEFAULT '8.0.0',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_devices_uid_hash ON devices(uid_hash);
CREATE INDEX IF NOT EXISTS idx_devices_token ON devices(device_token);

CREATE TABLE IF NOT EXISTS entitlements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mac TEXT NOT NULL,
    uid_hash TEXT NOT NULL DEFAULT '',
    plan_sku TEXT NOT NULL,
    plan_type TEXT NOT NULL CHECK(plan_type IN ('yearly', 'lifetime', 'reviewer')),
    source TEXT NOT NULL CHECK(source IN ('paymentwall', 'code', 'reviewer', 'admin')),
    reference_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'revoked', 'expired')),
    starts_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_entitlements_mac ON entitlements(mac);
CREATE INDEX IF NOT EXISTS idx_entitlements_uid ON entitlements(uid_hash);
CREATE INDEX IF NOT EXISTS idx_entitlements_ref ON entitlements(reference_id);

CREATE TABLE IF NOT EXISTS codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    plan_sku TEXT NOT NULL,
    plan_type TEXT NOT NULL CHECK(plan_type IN ('yearly', 'lifetime')),
    status TEXT NOT NULL DEFAULT 'unused' CHECK(status IN ('unused', 'used', 'revoked')),
    used_by_mac TEXT NULL,
    used_at TEXT NULL,
    order_ref TEXT NULL,
    buyer_email TEXT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS playlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mac TEXT NOT NULL,
    provider_name TEXT NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('xtream', 'm3u_url')),
    server_url TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_playlists_mac ON playlists(mac);

CREATE TABLE IF NOT EXISTS reviewers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL DEFAULT 'Store QA Reviewer',
    max_uses INTEGER NOT NULL DEFAULT 5,
    used_count INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    revoked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS prices (
    sku TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    name_ar TEXT NOT NULL,
    plan_type TEXT NOT NULL CHECK(plan_type IN ('yearly', 'lifetime')),
    price_usd REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    duration_days INTEGER NULL,
    active INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type TEXT NOT NULL,
    actor TEXT NOT NULL DEFAULT 'system',
    target TEXT NOT NULL DEFAULT '',
    ip_address TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key TEXT PRIMARY KEY,
    window_start INTEGER NOT NULL,
    hit_count INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS android_favorites (
    mac TEXT PRIMARY KEY,
    favorites_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Single source of truth for USD pricing ($4/year and $7 lifetime)
INSERT OR IGNORE INTO prices (sku, name, name_ar, plan_type, price_usd, currency, duration_days, active)
VALUES
    ('artv_yearly_usd', 'Annual Subscription (1 Year)', 'اشتراك سنوي (سنة كاملة)', 'yearly', 4.00, 'USD', 365, 1),
    ('artv_lifetime_usd', 'Lifetime Subscription', 'اشتراك مدى الحياة', 'lifetime', 7.00, 'USD', NULL, 1);

CREATE TABLE IF NOT EXISTS panel_settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS targeted_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_mac TEXT NOT NULL DEFAULT 'ALL',
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO panel_settings (setting_key, setting_value) VALUES
    ('broadcast_enabled', '0'),
    ('broadcast_text', ''),
    ('website_footer', 'www.ar-stream-player.com');
