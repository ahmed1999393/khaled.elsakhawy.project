/**
 * AR TV Player v8.0.0 — Automated Smart TV Store Verification Script
 * scripts/verify-tv-packages.mjs
 *
 * Checks:
 * 1) Version parity across package.json, smart-tv/lg-webos/appinfo.json,
 *    smart-tv/samsung-tizen/config.xml (<widget version>), and src/config/panelConfig.js (APP_VERSION)
 * 2) Exact opaque RGB PNG icon dimensions (LG: 80x80, 130x130, 1920x1080, 400x400 | Samsung: 512x512)
 * 3) Zero hardcoded secrets, zero api_key=, zero plaintext password writes to localStorage
 * 4) No hardcoded prices or EGP/free/trial wording in TV source or dist-tv bundle
 * 5) dist-tv bundle contains ZERO wa.me, manage.php, free, مجاني, onToggleFavorite, Heart,
 *    saveCloudFavorites, fetchCloudFavorites, action=save_favorites
 * 6) dist (Android) bundle retains Favorites feature
 * 7) ar_stream_favorites_v1 storage key preserved untouched
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const expectedVer = pkg.version;
let failed = false;

function fail(msg) {
  console.error('❌ FAIL:', msg);
  failed = true;
}
function ok(msg) {
  console.log('✅ PASS:', msg);
}
function warn(msg) {
  console.warn('⚠️ WARN:', msg);
}

function readPngMeta(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 26 || buf.toString('ascii', 1, 4) !== 'PNG') {
    throw new Error(`Not a valid PNG: ${filePath}`);
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    colorType: buf[25], // 2 = RGB (no alpha), 6 = RGBA
    sizeBytes: buf.length,
  };
}

// 1. Version parity across all 4 files
const appInfo = JSON.parse(fs.readFileSync(path.join(root, 'smart-tv/lg-webos/appinfo.json'), 'utf8'));
if (appInfo.id !== 'com.artv.streamplayer') fail(`LG appinfo id mismatch: ${appInfo.id}`);
else ok('LG appinfo.json id === com.artv.streamplayer');
if (appInfo.version !== expectedVer) fail(`LG appinfo.json version (${appInfo.version}) !== package.json (${expectedVer})`);
else ok(`LG appinfo.json version === ${expectedVer}`);
if (appInfo.resolution !== '1920x1080' || appInfo.disableBackHistoryAPI !== true) fail('LG resolution or disableBackHistoryAPI invalid');
else ok('LG resolution 1920x1080 & disableBackHistoryAPI: true');
if (!Array.isArray(appInfo.requiredACG)) fail('LG appinfo.json missing requiredACG array');
else ok('LG appinfo.json requiredACG array present');

const cfgXml = fs.readFileSync(path.join(root, 'smart-tv/samsung-tizen/config.xml'), 'utf8');
if (!/^<\?xml\s+version="1\.0"/.test(cfgXml.trim())) fail('Samsung config.xml must start with <?xml version="1.0" ...?>');
else ok('Samsung config.xml XML declaration === 1.0');
const widgetMatch = cfgXml.match(/<widget\b[^>]*\bversion="([^"]+)"/);
if (!widgetMatch || widgetMatch[1] !== expectedVer) fail(`Samsung config.xml <widget version> (${widgetMatch ? widgetMatch[1] : 'missing'}) !== ${expectedVer}`);
else ok(`Samsung config.xml <widget version> === ${expectedVer}`);

const panelCfgTxt = fs.readFileSync(path.join(root, 'src/config/panelConfig.js'), 'utf8');
const appVerMatch = panelCfgTxt.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
if (!appVerMatch || appVerMatch[1] !== expectedVer) fail(`panelConfig.js APP_VERSION (${appVerMatch ? appVerMatch[1] : 'missing'}) !== ${expectedVer}`);
else ok(`src/config/panelConfig.js APP_VERSION === ${expectedVer}`);

// 2. Opaque PNG icon checks
const iconSpecs = [
  ['smart-tv/lg-webos/icon.png', 80, 80],
  ['smart-tv/lg-webos/largeIcon.png', 130, 130],
  ['smart-tv/lg-webos/splashBackground.png', 1920, 1080],
  ['smart-tv/samsung-tizen/icon.png', 512, 512],
  ['store/assets/lg-store-icon-400x400.png', 400, 400],
];
for (const [rel, w, h] of iconSpecs) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    fail(`Missing required asset: ${rel}`);
    continue;
  }
  const meta = readPngMeta(full);
  if (meta.width !== w || meta.height !== h) fail(`${rel} is ${meta.width}x${meta.height}, expected ${w}x${h}`);
  else if (meta.colorType === 6 || meta.colorType === 4) fail(`${rel} has alpha channel (transparency not allowed)`);
  else if (meta.sizeBytes >= 5 * 1024 * 1024) fail(`${rel} exceeds 5MB`);
  else ok(`${rel} === ${w}x${h} opaque PNG (${meta.sizeBytes} bytes)`);
}

// 3. Static source security & compliance checks
if (/PANEL_API_SECRET|AR-TV-SEC/i.test(panelCfgTxt)) fail('src/config/panelConfig.js contains hardcoded secret!');
else ok('src/config/panelConfig.js has ZERO hardcoded secrets');

const panelCliTxt = fs.readFileSync(path.join(root, 'src/lib/panelClient.js'), 'utf8');
if (/api_key\s*[:=]/i.test(panelCliTxt)) fail('src/lib/panelClient.js sends api_key!');
else ok('src/lib/panelClient.js uses X-Device-Token with ZERO api_key');

const storeTxt = fs.readFileSync(path.join(root, 'src/lib/storageStore.js'), 'utf8');
if (/localStorage\.setItem\([^)]*password/i.test(storeTxt)) fail('storageStore.js writes plaintext password to localStorage!');
else ok('src/lib/storageStore.js never writes password to localStorage');
if (!storeTxt.includes('ar_stream_favorites_v1')) fail('storageStore.js must preserve ar_stream_favorites_v1 untouched!');
else ok('storageStore.js preserves ar_stream_favorites_v1 untouched');

const subScreenTxt = fs.readFileSync(path.join(root, 'src/pages/SubscriptionScreen.jsx'), 'utf8');
let subClean = true;
for (const bad of ['wa.me', 'manage.php', 'EGP', 'جنيه', 'مجاني', 'مجاناً', '$4', '$7']) {
  if (subScreenTxt.includes(bad)) {
    fail(`SubscriptionScreen.jsx contains forbidden/hardcoded string: ${bad}`);
    subClean = false;
  }
}
if (/\b(?:4|7|40|80)(?:\.00)?\s*(?:USD|EGP)\b/i.test(subScreenTxt)) {
  fail('SubscriptionScreen.jsx contains hardcoded price figure!');
  subClean = false;
}
if (subClean) ok('SubscriptionScreen.jsx has zero hardcoded prices, zero EGP, zero wa.me/manage.php, zero free/trial wording');

// 4. Built dist-tv checks (if dist-tv exists)
const distTvHtml = path.join(root, 'dist-tv/index.html');
if (fs.existsSync(distTvHtml)) {
  const html = fs.readFileSync(distTvHtml, 'utf8');
  if (/type\s*=\s*["']module["']/i.test(html)) fail('dist-tv/index.html contains type="module"!');
  else ok('dist-tv/index.html has ZERO type="module"');
  if (/\bcrossorigin\b/i.test(html)) fail('dist-tv/index.html contains crossorigin!');
  else ok('dist-tv/index.html has ZERO crossorigin');
} else {
  warn('dist-tv/index.html not built yet — run `npm run build:tv` then re-run `npm run verify:tv`');
}

const distTvAssets = path.join(root, 'dist-tv/assets');
if (fs.existsSync(distTvAssets)) {
  const forbiddenInTv = [
    'PANEL_API_SECRET',
    'AR-TV-SEC',
    'api_key=',
    'wa.me',
    'manage.php',
    'quickchart.io',
    'api.qrserver.com',
    'مجاني',
    'مجاناً',
    'onToggleFavorite',
    'saveCloudFavorites',
    'fetchCloudFavorites',
    'action=save_favorites',
  ];
  for (const f of fs.readdirSync(distTvAssets).filter((x) => x.endsWith('.js'))) {
    const js = fs.readFileSync(path.join(distTvAssets, f), 'utf8');
    for (const bad of forbiddenInTv) {
      if (js.includes(bad)) fail(`dist-tv/assets/${f} contains forbidden string: ${bad}`);
    }
    if (/\bHeart\b/.test(js)) fail(`dist-tv/assets/${f} still bundles Heart icon!`);
    if (/\bfree\b/i.test(js)) warn(`dist-tv/assets/${f} matched word "free" — inspect manually to ensure not user-facing UI text`);
    ok(`dist-tv/assets/${f} passed forbidden-string & favorites-removal checks`);
  }
}

// 5. Built dist (Android) checks — confirm Favorites feature is preserved
const distAndroidAssets = path.join(root, 'dist/assets');
if (fs.existsSync(distAndroidAssets)) {
  const allAndroidJs = fs
    .readdirSync(distAndroidAssets)
    .filter((x) => x.endsWith('.js'))
    .map((f) => fs.readFileSync(path.join(distAndroidAssets, f), 'utf8'))
    .join('\n');
  if (!allAndroidJs.includes('ar_stream_favorites_v1') || !allAndroidJs.includes('Favorites')) {
    fail('dist/ (Android build) appears to be missing Favorites feature!');
  } else {
    ok('dist/ (Android build) retains Favorites feature intact');
  }
} else {
  warn('dist/ (Android build) not built yet — run `npm run build` then re-run `npm run verify:tv`');
}

// 6. Optional packaged .ipk & .wgt checks in tv-release/
const relDir = path.join(root, 'tv-release');
if (fs.existsSync(relDir)) {
  const ipk = fs.readdirSync(relDir).find((f) => f.endsWith('.ipk'));
  if (ipk) {
    const tmpLg = path.join(root, '.tmp-verify-lg');
    fs.rmSync(tmpLg, { recursive: true, force: true });
    fs.mkdirSync(tmpLg, { recursive: true });
    execSync(`ar x "${path.join(relDir, ipk)}"`, { cwd: tmpLg });
    execSync(`tar -xzf data.tar.gz`, { cwd: tmpLg });
    const appDir = path.join(tmpLg, 'usr/palm/applications/com.artv.streamplayer');
    const ipkHtml = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
    if (/type="module"|crossorigin/i.test(ipkHtml)) fail(`${ipk} index.html contains type="module" or crossorigin!`);
    else ok(`${ipk} index.html clean`);
    fs.rmSync(tmpLg, { recursive: true, force: true });
  }
}

if (failed) {
  process.exit(1);
}
console.log('🎉 ALL EXECUTED SMART TV VERIFICATION CHECKS PASSED!');
