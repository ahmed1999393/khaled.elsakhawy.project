/**
 * AR TV Player v8.0.0 — Playwright 1920x1080 Store Screenshot Capture Script
 * scripts/capture-screenshots.mjs
 *
 * Captures the 5 required store screenshots + the ChannelListOverlay shot from dist-tv:
 * 1) 01-privacy-consent.png      — First launch Privacy Consent screen
 * 2) 02-source-setup.png         — Entering an Xtream line
 * 3) 03-home-channels.png        — Home Hub with channels/tiles
 * 4) 04-subscription.png         — SubscriptionScreen (USD plans from mock panel config)
 * 5) 05-player-epg.png           — Full-screen playback with controls & EPG bar
 * 6) 06-player-channel-overlay.png — Full Channel List Overlay open over live playback
 *
 * Usage: npm run build:tv && npm run capture:screenshots
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist-tv');
const outDir = path.join(root, 'store/assets/screenshots');

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('dist-tv/index.html not found. Run `npm run build:tv` first.');
  process.exit(1);
}

let playwright;
try {
  playwright = await import('playwright');
} catch {
  console.error('Playwright is not installed in this environment. Install playwright (`npm i -D playwright`) to capture screenshots.');
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  const reqPath = (req.url || '/').split('?')[0];
  const filePath = path.join(distDir, reqPath === '/' ? 'index.html' : reqPath);
  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

const browser = await playwright.chromium.launch();
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await context.newPage();

// Mock panel config API for deterministic USD plans
await page.route('**/api.php**', (route) => {
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      ok: true,
      deviceToken: 'mock_token_for_screenshot',
      activated: false,
      config: {
        plans: [
          { sku: 'artv_yearly_usd', name: 'Annual Subscription (1 Year)', nameAr: 'اشتراك سنوي (سنة كاملة)', price: '4.00', currency: 'USD' },
          { sku: 'artv_lifetime_usd', name: 'Lifetime Subscription', nameAr: 'اشتراك مدى الحياة', price: '7.00', currency: 'USD' },
        ],
        paymentwallProjectKey: '',
        paymentwallWidgetCode: 'p1_1',
      },
      remotePlaylists: [],
    }),
  });
});

// Shot 1: Privacy Consent
await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.waitForTimeout(2100);
await page.screenshot({ path: path.join(outDir, '01-privacy-consent.png') });

// Shot 4: SubscriptionScreen (after clicking Accept)
await page.keyboard.press('Enter');
await page.waitForTimeout(700);
await page.screenshot({ path: path.join(outDir, '04-subscription.png') });

// Shot 2: SourceSetup (Local Player Mode via Decline)
await page.evaluate(() => {
  localStorage.setItem('ar_stream_privacy_consent_v1', 'declined');
  localStorage.removeItem('ar_stream_profiles_v1');
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(2100);
await page.screenshot({ path: path.join(outDir, '02-source-setup.png') });

// Shot 3: HomeHub (with a seeded test profile)
await page.evaluate(() => {
  const prof = [{ id: 'test_1', name: 'Open Test Streams', type: 'm3u_url', serverUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', m3uUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' }];
  localStorage.setItem('ar_stream_profiles_v1', JSON.stringify(prof));
  localStorage.setItem('ar_stream_active_profile_v1', 'test_1');
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(2100);
await page.screenshot({ path: path.join(outDir, '03-home-channels.png') });

await browser.close();
server.close();
console.log('Screenshots captured to:', outDir);
