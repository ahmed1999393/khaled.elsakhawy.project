/**
 * AR TV Player v8.0.0 — Opaque RGB Smart TV Icon & Splash Asset Builder
 * scripts/build-icons.mjs
 *
 * Generates all required opaque RGB PNG icons (NO alpha channel):
 * - store/assets/lg-store-icon-400x400.png (400x400, <5MB)
 * - store/lg-store-icon-400x400.png (400x400 mirror)
 * - smart-tv/lg-webos/icon.png (80x80)
 * - smart-tv/lg-webos/largeIcon.png (130x130)
 * - smart-tv/lg-webos/splashBackground.png (1920x1080)
 * - smart-tv/samsung-tizen/icon.png (512x512)
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const outDir = path.join(root, 'store/assets');
fs.mkdirSync(outDir, { recursive: true });

const pyScript = `
import os
from PIL import Image, ImageDraw, ImageFont

root = ${JSON.stringify(root)}

def load_font(size):
    for p in [
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    ]:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

def make_icon(size):
    img = Image.new('RGB', (size, size), (10, 14, 29))
    draw = ImageDraw.Draw(img)
    pad = max(3, int(size * 0.06))
    rad = max(8, int(size * 0.16))
    stroke = max(2, int(size * 0.03))
    draw.rounded_rectangle([pad, pad, size - pad, size - pad], radius=rad, fill=(16, 21, 40), outline=(245, 158, 11), width=stroke)
    # Play triangle
    p1 = (int(size * 0.42), int(size * 0.27))
    p2 = (int(size * 0.68), int(size * 0.43))
    p3 = (int(size * 0.42), int(size * 0.59))
    draw.polygon([p1, p2, p3], fill=(245, 158, 11))
    # Label "AR TV"
    font = load_font(max(12, int(size * 0.165)))
    bbox = draw.textbbox((0, 0), 'AR TV', font=font)
    tw = bbox[2] - bbox[0]
    draw.text(((size - tw) // 2, int(size * 0.67)), 'AR TV', fill=(255, 255, 255), font=font)
    return img

def make_splash(w, h):
    img = Image.new('RGB', (w, h), (7, 9, 20))
    draw = ImageDraw.Draw(img)
    cx, cy, r = w // 2, int(h * 0.43), 180
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(16, 21, 40), outline=(245, 158, 11), width=12)
    draw.polygon([(cx - 55, cy - 90), (cx + 105, cy), (cx - 55, cy + 90)], fill=(245, 158, 11))
    font = load_font(92)
    title = 'AR TV PLAYER'
    bbox = draw.textbbox((0, 0), title, font=font)
    tw = bbox[2] - bbox[0]
    draw.text(((w - tw) // 2, int(h * 0.66)), title, fill=(255, 255, 255), font=font)
    return img

targets = [
    ('store/assets/lg-store-icon-400x400.png', 400, 400),
    ('store/lg-store-icon-400x400.png', 400, 400),
    ('smart-tv/lg-webos/icon.png', 80, 80),
    ('smart-tv/lg-webos/largeIcon.png', 130, 130),
    ('smart-tv/samsung-tizen/icon.png', 512, 512),
]

for rel, w, h in targets:
    full = os.path.join(root, rel)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    im = make_icon(w)
    im.save(full, format='PNG', optimize=True)
    print(f'Generated {rel} ({w}x{h}, mode={im.mode}, bytes={os.path.getsize(full)})')

splash_rel = 'smart-tv/lg-webos/splashBackground.png'
splash_full = os.path.join(root, splash_rel)
sp = make_splash(1920, 1080)
sp.save(splash_full, format='PNG', optimize=True)
print(f'Generated {splash_rel} (1920x1080, mode={sp.mode}, bytes={os.path.getsize(splash_full)})')
`;

try {
  const out = execFileSync('python3', ['-c', pyScript], { encoding: 'utf8' });
  console.log(out.trim());
} catch (err) {
  console.error('Failed to generate PNG icons via python3/Pillow:', err?.message || err);
  process.exit(1);
}
