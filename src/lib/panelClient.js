/**
 * AR TV Player v8.0.0 — Per-Device Token Panel Client
 * src/lib/panelClient.js
 *
 * - ZERO hardcoded shared secrets in the client bundle.
 * - Uses server-issued opaque X-Device-Token returned by sync_device.
 * - Server is the single source of truth for entitlements and USD pricing config.
 */

import { APP_VERSION, DEFAULT_PANEL_API_URL } from '../config/panelConfig';
import { smartRequestJson, normalizeServerUrl } from './iptvConnection';

const DEVICE_MAC_KEY = 'ar_stream_device_mac_v2';
const DEVICE_TOKEN_KEY = 'ar_stream_device_token_v1';
const PRIVACY_CONSENT_KEY = 'ar_stream_privacy_consent_v1';
const LICENSE_STORAGE_KEY = 'ar_stream_app_license_v2';
const PANEL_URL_OVERRIDE_KEY = 'ar_stream_panel_api_url_v2';

export function getPrivacyConsent() {
  try {
    const v = localStorage.getItem(PRIVACY_CONSENT_KEY);
    return v === 'accepted' || v === 'declined' ? v : null;
  } catch {
    return null;
  }
}

export function setPrivacyConsent(value) {
  try {
    if (value === 'accepted' || value === 'declined') {
      localStorage.setItem(PRIVACY_CONSENT_KEY, value);
    } else {
      localStorage.removeItem(PRIVACY_CONSENT_KEY);
    }
  } catch {}
  return value;
}

export function getDeviceToken() {
  try {
    return (localStorage.getItem(DEVICE_TOKEN_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function saveDeviceToken(tok) {
  try {
    const clean = String(tok || '').trim();
    if (clean) localStorage.setItem(DEVICE_TOKEN_KEY, clean);
    else localStorage.removeItem(DEVICE_TOKEN_KEY);
  } catch {}
}

function generateRandomMac() {
  const bytes = [];
  for (let i = 0; i < 6; i++) {
    let b = Math.floor(Math.random() * 256);
    if (i === 0) b = (b & 0xfe) | 0x02;
    bytes.push(b.toString(16).padStart(2, '0').toUpperCase());
  }
  return bytes.join(':');
}

export function getDeviceMac() {
  try {
    const nativeMac = window.AndroidBridge?.getDeviceMac?.();
    if (nativeMac && /^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$/.test(String(nativeMac).trim())) {
      const normalized = String(nativeMac).trim().toUpperCase();
      localStorage.setItem(DEVICE_MAC_KEY, normalized);
      return normalized;
    }
  } catch {}

  try {
    let saved = localStorage.getItem(DEVICE_MAC_KEY);
    if (saved && /^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$/.test(saved)) {
      return saved.toUpperCase();
    }
    saved = generateRandomMac();
    localStorage.setItem(DEVICE_MAC_KEY, saved);
    return saved;
  } catch {
    return '02:AR:00:00:00:01';
  }
}

/**
 * Computes a deterministic SHA-256 hex hash of the device ID for Paymentwall `uid`.
 * Falls back to a deterministic 64-bit hex digest on legacy TV WebViews without crypto.subtle.
 */
export async function getHashedDeviceUid(macInput) {
  const raw = String(macInput || getDeviceMac()).trim().toUpperCase();
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`artv:${raw}`));
      return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {}
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `uid_${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export function isLicenseLocallyExpired(lic) {
  if (!lic) return true;
  if (lic.isLifetime === true || lic.isLifetime === 1 || lic.planType === 'lifetime') return false;
  const exp = String(lic.expiresAt || '').trim();
  if (!exp || exp === 'مدى الحياة' || exp === '2099-12-31' || exp.toLowerCase() === 'lifetime') return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(exp)) {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return exp < today;
  }
  return false;
}

export function getSavedLicense() {
  try {
    const raw = localStorage.getItem(LICENSE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || (!parsed.code && !parsed.entitlementId)) return null;
    if (isLicenseLocallyExpired(parsed)) {
      localStorage.removeItem(LICENSE_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveLicense(license) {
  try {
    if (license) localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(license));
    else localStorage.removeItem(LICENSE_STORAGE_KEY);
  } catch {}
  return license;
}

export function clearLicense() {
  saveLicense(null);
}

export function getPanelApiUrl() {
  try {
    const override = (localStorage.getItem(PANEL_URL_OVERRIDE_KEY) || '').trim();
    if (override) return override.replace(/\/+$/, '');
  } catch {}
  return (DEFAULT_PANEL_API_URL || '').trim().replace(/\/+$/, '');
}

export function savePanelApiUrl(rawUrl) {
  const clean = String(rawUrl || '').trim().replace(/\/+$/, '');
  try {
    if (clean) localStorage.setItem(PANEL_URL_OVERRIDE_KEY, clean);
    else localStorage.removeItem(PANEL_URL_OVERRIDE_KEY);
  } catch {}
  return clean;
}

export function compareSemver(a, b) {
  const pa = String(a || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
  }
  return 0;
}

function buildPanelUrl(baseUrl, params) {
  const sep = baseUrl.includes('?') ? '&' : '?';
  const merged = { ...params, v: APP_VERSION };
  return `${baseUrl}${sep}${new URLSearchParams(merged).toString()}`;
}

async function fetchPanelJson(url) {
  const devTok = getDeviceToken();
  const headers = devTok ? { 'X-Device-Token': devTok } : {};
  try {
    const res = await fetch(url, { method: 'GET', headers });
    const data = await res.json();
    if (data?.deviceToken) saveDeviceToken(data.deviceToken);
    return { data };
  } catch {
    const fallback = await smartRequestJson(url);
    const data = fallback?.data || fallback;
    if (data?.deviceToken) saveDeviceToken(data.deviceToken);
    return { data };
  }
}

export async function fetchRemoteConfig() {
  const baseUrl = getPanelApiUrl();
  if (!baseUrl) return null;
  try {
    const url = buildPanelUrl(baseUrl, { action: 'config' });
    const res = await fetchPanelJson(url);
    const data = res?.data || res;
    return data?.ok && data?.config ? data.config : null;
  } catch {
    return null;
  }
}

/**
 * Syncs device with the panel using MAC + X-Device-Token:
 * - Issues/refreshes per-device X-Device-Token
 * - Reads server-verified paid entitlement (Paymentwall or activation code)
 * - Fetches server-driven USD pricing config and pending provider playlists (never auto-injected)
 */
export async function syncDeviceWithPanel() {
  const baseUrl = getPanelApiUrl();
  if (!baseUrl) return null;
  try {
    const mac = getDeviceMac();
    const uid = await getHashedDeviceUid(mac);
    const url = buildPanelUrl(baseUrl, {
      action: 'sync_device',
      mac,
      uid,
      platform: window.AndroidBridge?.isDesktop ? 'windows_desktop' : window.Capacitor ? 'android_apk' : 'smart_tv',
    });
    const res = await fetchPanelJson(url);
    const data = res?.data || res;
    if (data?.ok) {
      if (data.activated && data.license) {
        saveLicense(data.license);
      }
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function activateAppLicense(rawCode, customPanelUrl = '') {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) throw new Error('يرجى إدخال كود تفعيل التطبيق أولاً.');

  const baseUrl = (customPanelUrl || getPanelApiUrl()).trim().replace(/\/+$/, '');
  if (!baseUrl) throw new Error('لم يتم ضبط رابط لوحة التفعيل.');
  if (customPanelUrl) savePanelApiUrl(baseUrl);

  const mac = getDeviceMac();
  const uid = await getHashedDeviceUid(mac);
  const url = buildPanelUrl(baseUrl, {
    action: 'activate',
    code,
    mac,
    uid,
    platform: window.AndroidBridge?.isDesktop ? 'windows_desktop' : window.Capacitor ? 'android_apk' : 'smart_tv',
  });

  const res = await fetchPanelJson(url);
  const data = res?.data || res;

  if (!data || data.ok !== true || !data.license) {
    throw new Error(data?.message || 'كود التفعيل غير صالح أو تعذر التحقق منه.');
  }

  saveLicense(data.license);
  return {
    license: data.license,
    config: data.config || null,
    branding: data.branding || null,
    remotePlaylists: data.remotePlaylists || [],
    targetedMessage: data.targetedMessage || null,
  };
}

export async function verifySavedLicense() {
  const saved = getSavedLicense();
  if (!saved?.code && !saved?.entitlementId) return { valid: false, reason: 'NO_LICENSE' };

  const baseUrl = getPanelApiUrl();
  if (!baseUrl) return { valid: true, license: saved };

  try {
    const mac = getDeviceMac();
    const url = buildPanelUrl(baseUrl, {
      action: 'verify',
      code: saved.code || '',
      mac,
      platform: window.AndroidBridge?.isDesktop ? 'windows_desktop' : window.Capacitor ? 'android_apk' : 'smart_tv',
    });
    const res = await fetchPanelJson(url);
    const data = res?.data || res;
    if (data?.ok === true && data?.license) {
      saveLicense(data.license);
      return {
        valid: true,
        license: data.license,
        config: data.config || null,
        branding: data.branding || null,
        remotePlaylists: data.remotePlaylists || [],
        targetedMessage: data.targetedMessage || null,
      };
    }
    if (data && data.ok === false) {
      clearLicense();
      return { valid: false, reason: data.error || 'REVOKED', message: data.message };
    }
    return { valid: true, license: saved };
  } catch {
    return { valid: true, license: saved };
  }
}

export async function runNetworkDiagnostics(activeProfile = null) {
  const baseUrl = getPanelApiUrl();
  let internetPingMs = null;
  let iptvPingMs = null;

  try {
    const t0 = performance.now();
    await smartRequestJson(buildPanelUrl(baseUrl, { action: 'config' }));
    internetPingMs = Math.round(performance.now() - t0);
  } catch {
    internetPingMs = -1;
  }

  if (activeProfile?.serverUrl && activeProfile?.username && activeProfile?.password) {
    try {
      const cleanSrv = normalizeServerUrl(activeProfile.serverUrl);
      const t1 = performance.now();
      await smartRequestJson(
        `${cleanSrv}/player_api.php?username=${encodeURIComponent(activeProfile.username)}&password=${encodeURIComponent(activeProfile.password)}`
      );
      iptvPingMs = Math.round(performance.now() - t1);
    } catch {
      iptvPingMs = -1;
    }
  }

  let verdict = 'الإنترنت وسيرفر البث يعملان بكفاءة ممتازة.';
  let level = 'good';
  if (internetPingMs < 0) {
    verdict = 'انقطاع أو ضعف شديد في اتصال الإنترنت لديك — تحقق من الراوتر.';
    level = 'bad';
  } else if (internetPingMs > 600) {
    verdict = `اتصال الإنترنت لديك بطيء (${internetPingMs}ms) — قد يسبب تقطيعاً في البث.`;
    level = 'warn';
  } else if (iptvPingMs !== null && iptvPingMs < 0) {
    verdict = 'الإنترنت لديك سليم تماماً، لكن سيرفر الـ IPTV لا يستجيب حالياً (المشكلة من السيرفر وليس من التطبيق).';
    level = 'bad';
  } else if (iptvPingMs !== null && iptvPingMs > 900) {
    verdict = `الإنترنت لديك ممتاز (${internetPingMs}ms)، لكن استجابة سيرفر الـ IPTV بطيئة (${iptvPingMs}ms) — التقطيع من السيرفر.`;
    level = 'warn';
  }

  return { internetPingMs, iptvPingMs, verdict, level };
}
