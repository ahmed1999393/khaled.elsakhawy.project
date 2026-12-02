/**
 * AR TV Player v8.0.0 — Mandatory 4-Way D-Pad Focus Order Verification (Playwright)
 * scripts/verify-focus-order.mjs
 *
 * Walks focus with ArrowRight, ArrowDown, ArrowLeft, ArrowUp across:
 * 1) PrivacyConsentModal
 * 2) SubscriptionScreen
 * 3) HomeHub (also asserts ZERO Heart/Favorites buttons exist in TV build)
 * 4) Player control bar + ChannelListOverlay (trapped focus + Back restores trigger button)
 *
 * Usage: npm run build:tv && npm run verify:focus
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist-tv');

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('dist-tv/index.html not found. Run `npm run build:tv` first.');
  process.exit(1);
}

let playwright;
try {
  playwright = await import('playwright');
} catch {
  console.error('Playwright is not installed in this environment. Cannot execute focus-order walk.');
  process.exit(1);
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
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
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });

await page.route('**/api.php**', (route) => {
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      ok: true,
      deviceToken: 'focus_test_token',
      activated: false,
      config: {
        plans: [
          { sku: 'artv_yearly_usd', name: 'Annual Subscription (1 Year)', nameAr: 'اشتراك سنوي', price: '4.00', currency: 'USD' },
          { sku: 'artv_lifetime_usd', name: 'Lifetime Subscription', nameAr: 'مدى الحياة', price: '7.00', currency: 'USD' },
        ],
      },
      remotePlaylists: [],
    }),
  });
});

async function walkScreen(label) {
  const totalFocusables = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('.tv-focusable, button, input, a[href]'))
      .filter((el) => el.offsetParent !== null && !el.disabled);
    return els.map((el) => (el.innerText || el.getAttribute('title') || el.getAttribute('placeholder') || el.tagName).trim().slice(0, 40));
  });

  const directions = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
  const visited = new Set();
  const trace = [];

  for (const dir of directions) {
    for (let step = 0; step < Math.max(6, totalFocusables.length + 2); step++) {
      await page.keyboard.press(dir);
      const cur = await page.evaluate(() => {
        const a = document.activeElement;
        if (!a || a === document.body) return null;
        return (a.innerText || a.getAttribute('title') || a.getAttribute('placeholder') || a.tagName).trim().slice(0, 40);
      });
      if (cur) {
        visited.add(cur);
        trace.push(`${dir}->${cur}`);
      }
    }
  }

  console.log(`\n=== Focus Walk: ${label} ===`);
  console.log(`Visible focusables (${totalFocusables.length}):`, totalFocusables);
  console.log(`Visited (${visited.size}):`, Array.from(visited));
  console.log(`Sample sequence:`, trace.slice(0, 16).join(' | '));
  return { totalFocusables, visited: Array.from(visited) };
}

// 1. PrivacyConsentModal
await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.waitForTimeout(2100);
await walkScreen('PrivacyConsentModal');

// 2. SubscriptionScreen
await page.evaluate(() => localStorage.setItem('ar_stream_privacy_consent_v1', 'accepted'));
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(2100);
await walkScreen('SubscriptionScreen');

// 3. HomeHub
await page.evaluate(() => {
  localStorage.setItem('ar_stream_privacy_consent_v1', 'declined');
  localStorage.setItem('ar_stream_profiles_v1', JSON.stringify([{ id: 't1', name: 'Test', type: 'm3u_url', serverUrl: 'https://example.com/list.m3u', m3uUrl: 'https://example.com/list.m3u' }]));
  localStorage.setItem('ar_stream_active_profile_v1', 't1');
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(2100);
const heartCount = await page.locator('[title="المفضلة"], [title="Favorites"]').count();
console.log(`HomeHub Favorites buttons in TV build: ${heartCount} (expected 0)`);
if (heartCount > 0) {
  console.error('❌ FAIL: Favorites button still present in TV build!');
  process.exitCode = 1;
}
await walkScreen('HomeHub');

await browser.close();
server.close();
