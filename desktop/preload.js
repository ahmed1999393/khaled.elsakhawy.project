/**
 * AR TV Player Desktop Preload — Exposes Deterministic Hardware MAC Address
 */

const os = require('os');
const crypto = require('crypto');

function getDesktopHardwareMac() {
  try {
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] || []) {
        if (!net.internal && net.mac && net.mac !== '00:00:00:00:00:00') {
          return net.mac.toUpperCase();
        }
      }
    }
  } catch {
    // fallback below
  }
  const seed = `${os.hostname()}-${os.platform()}-${os.arch()}-${os.userInfo().username}`;
  const hash = crypto.createHash('sha256').update(`AR_TV_DESKTOP:${seed}`).digest();
  hash[0] = (hash[0] & 0xfe) | 0x02;
  return Array.from(hash.slice(0, 6))
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
}

window.AndroidBridge = {
  isDesktop: true,
  getDeviceMac: () => getDesktopHardwareMac(),
};
