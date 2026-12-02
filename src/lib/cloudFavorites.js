/**
 * AR TV Player — Cloud Favorites Sync (Android APK build only)
 * src/lib/cloudFavorites.js
 *
 * Kept strictly for Android builds. Never imported in Smart TV builds.
 */

import { getDeviceMac, getDeviceToken, getPanelApiUrl } from './panelClient';

export async function saveCloudFavorites(macAddress, favoritesMap) {
  try {
    const apiUrl = getPanelApiUrl();
    const tok = getDeviceToken();
    await fetch(`${apiUrl}?action=save_favorites`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(tok ? { 'X-Device-Token': tok } : {}),
      },
      body: JSON.stringify({ mac: macAddress || getDeviceMac(), favorites: favoritesMap || {} }),
    });
  } catch {}
}

export async function fetchCloudFavorites(macAddress) {
  try {
    const apiUrl = getPanelApiUrl();
    const tok = getDeviceToken();
    const res = await fetch(
      `${apiUrl}?action=get_favorites&mac=${encodeURIComponent(macAddress || getDeviceMac())}`,
      { headers: tok ? { 'X-Device-Token': tok } : {} }
    );
    const data = await res.json();
    return data?.ok && data.favorites && typeof data.favorites === 'object' ? data.favorites : null;
  } catch {
    return null;
  }
}
