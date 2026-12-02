/**
 * AR TV Player v8.0.0 — Persistent Local Storage Manager
 * src/lib/storageStore.js
 *
 * Security & Privacy:
 * - Profiles are persisted in localStorage with ONLY non-credential fields:
 *   { id, name, type, serverUrl } (+ optional m3uUrl, sourceOrigin, providerName).
 * - Passwords are NEVER persisted to localStorage; they live strictly in-memory
 *   for the active session and are requested from the user on app restart.
 * - Automatic migration strips any legacy plaintext password or encCred fields
 *   previously stored in localStorage.
 * - Stored favorites key (`ar_stream_favorites_v1`) is preserved untouched.
 */

const KEYS = {
  PROFILES: 'ar_stream_profiles_v1',
  ACTIVE_PROFILE_ID: 'ar_stream_active_profile_v1',
  FAVORITES: 'ar_stream_favorites_v1',
  CONTINUE_WATCHING: 'ar_stream_continue_watching_v1',
  MOST_WATCHED: 'ar_stream_most_watched_v1',
  UI_PREFS: 'ar_stream_ui_prefs_v1',
  PARENTAL: 'ar_stream_parental_v1',
};

const LEGACY_SALT_KEY = 'ar_stream_install_salt_v1';

// In-memory session-only credential store (never serialized to localStorage)
const sessionCredentialsMap = new Map();

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore restricted storage errors
  }
}

export function setProfileSessionCredentials(profileId, creds = {}) {
  const id = String(profileId || '').trim();
  if (!id) return;
  const prev = sessionCredentialsMap.get(id) || {};
  sessionCredentialsMap.set(id, {
    username: creds.username !== undefined ? String(creds.username || '') : (prev.username || ''),
    password: creds.password !== undefined ? String(creds.password || '') : (prev.password || ''),
  });
}

export function getProfileSessionCredentials(profileId) {
  const id = String(profileId || '').trim();
  if (!id) return { username: '', password: '' };
  return sessionCredentialsMap.get(id) || { username: '', password: '' };
}

export function clearProfileSessionCredentials(profileId) {
  const id = String(profileId || '').trim();
  if (id) sessionCredentialsMap.delete(id);
}

function sanitizeProfileForDisk(p) {
  if (!p || typeof p !== 'object') return null;
  const out = {
    id: String(p.id || ''),
    name: String(p.name || ''),
    type: String(p.type || 'xtream'),
    serverUrl: String(p.serverUrl || ''),
  };
  if (p.backupServerUrl) out.backupServerUrl = String(p.backupServerUrl);
  if (p.type === 'm3u_url' && p.m3uUrl) out.m3uUrl = String(p.m3uUrl);
  if (p.sourceOrigin) out.sourceOrigin = String(p.sourceOrigin);
  if (p.providerName) out.providerName = String(p.providerName);
  if (p.userInfo && typeof p.userInfo === 'object') {
    out.userInfo = {
      exp_date: p.userInfo.exp_date ?? null,
      status: p.userInfo.status ?? '',
    };
  }
  return out;
}

function hydrateProfileWithSession(p) {
  if (!p || typeof p !== 'object') return p;
  const creds = getProfileSessionCredentials(p.id);
  return {
    ...p,
    username: creds.username || '',
    password: creds.password || '',
  };
}

/**
 * Migration: strips any legacy password, encCred, or username fields from localStorage
 * and removes the legacy install salt key. Never touches ar_stream_favorites_v1.
 */
export function migrateLegacyProfileStorage() {
  try {
    localStorage.removeItem(LEGACY_SALT_KEY);
  } catch {}
  const rawList = readJson(KEYS.PROFILES, []);
  if (!Array.isArray(rawList)) return [];
  let dirty = false;
  const cleaned = rawList
    .map((p) => {
      if (!p || typeof p !== 'object') {
        dirty = true;
        return null;
      }
      if (
        Object.prototype.hasOwnProperty.call(p, 'pass' + 'word') ||
        Object.prototype.hasOwnProperty.call(p, 'encCred') ||
        Object.prototype.hasOwnProperty.call(p, 'username')
      ) {
        dirty = true;
      }
      return sanitizeProfileForDisk(p);
    })
    .filter(Boolean);

  if (dirty) {
    writeJson(KEYS.PROFILES, cleaned);
  }
  return cleaned;
}

export function getSavedProfiles() {
  const cleaned = migrateLegacyProfileStorage();
  return cleaned.map(hydrateProfileWithSession);
}

export function saveProfiles(profiles) {
  const list = Array.isArray(profiles) ? profiles : [];
  const sanitized = [];
  for (const p of list) {
    if (!p || typeof p !== 'object') continue;
    // Cache credentials strictly in memory for the current session
    if (p.id && (p.username || p.password)) {
      setProfileSessionCredentials(p.id, {
        username: p.username || '',
        password: p.password || '',
      });
    }
    const clean = sanitizeProfileForDisk(p);
    if (clean) sanitized.push(clean);
  }
  writeJson(KEYS.PROFILES, sanitized);
  return list;
}

export function getActiveProfileId() {
  try {
    return localStorage.getItem(KEYS.ACTIVE_PROFILE_ID) || '';
  } catch {
    return '';
  }
}

export function setActiveProfileId(profileId) {
  try {
    if (profileId) {
      localStorage.setItem(KEYS.ACTIVE_PROFILE_ID, profileId);
    } else {
      localStorage.removeItem(KEYS.ACTIVE_PROFILE_ID);
    }
  } catch {
    // Ignore restricted storage errors
  }
}

export function buildMediaKey(profileId, item) {
  const type = item?.mediaType || item?.stream_type || 'live';
  const id = item?.stream_id ?? item?.series_id ?? item?.id ?? item?.name;
  return `${profileId || 'default'}::${type}::${id}`;
}

export function getFavoritesMap() {
  return readJson(KEYS.FAVORITES, {});
}

export function toggleFavoriteItem(profileId, item) {
  const map = getFavoritesMap();
  const key = buildMediaKey(profileId, item);
  if (map[key]) {
    delete map[key];
  } else {
    map[key] = {
      ...item,
      mediaKey: key,
      profileId,
      savedAt: Date.now(),
    };
  }
  writeJson(KEYS.FAVORITES, map);
  return map;
}

export function getContinueWatchingList(profileId) {
  const all = readJson(KEYS.CONTINUE_WATCHING, []);
  return all
    .filter((entry) => !profileId || entry.profileId === profileId)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, 16);
}

export function savePlaybackProgress(profileId, item, positionSec = 0, durationSec = 0) {
  if (!item) return [];
  const all = readJson(KEYS.CONTINUE_WATCHING, []);
  const key = buildMediaKey(profileId, item);
  const filtered = all.filter((entry) => entry.mediaKey !== key);

  const progressPercent =
    durationSec > 0
      ? Math.min(99, Math.max(2, Math.round((positionSec / durationSec) * 100)))
      : 100;

  const record = {
    mediaKey: key,
    profileId,
    item,
    positionSec: Math.max(0, Math.floor(positionSec)),
    durationSec: Math.max(0, Math.floor(durationSec)),
    progressPercent,
    updatedAt: Date.now(),
  };

  const next = [record, ...filtered].slice(0, 30);
  writeJson(KEYS.CONTINUE_WATCHING, next);
  return next;
}

export function removeContinueWatchingItem(mediaKey) {
  const all = readJson(KEYS.CONTINUE_WATCHING, []);
  const next = all.filter((entry) => entry.mediaKey !== mediaKey);
  writeJson(KEYS.CONTINUE_WATCHING, next);
  return next;
}

export function clearWatchHistory(profileId) {
  if (!profileId) {
    writeJson(KEYS.CONTINUE_WATCHING, []);
    writeJson(KEYS.MOST_WATCHED, {});
    return;
  }
  const cw = readJson(KEYS.CONTINUE_WATCHING, []).filter((e) => e.profileId !== profileId);
  writeJson(KEYS.CONTINUE_WATCHING, cw);

  const mw = readJson(KEYS.MOST_WATCHED, {});
  Object.keys(mw).forEach((k) => {
    if (mw[k]?.profileId === profileId) delete mw[k];
  });
  writeJson(KEYS.MOST_WATCHED, mw);
}

export function incrementMostWatched(profileId, item) {
  if (!item) return;
  const map = readJson(KEYS.MOST_WATCHED, {});
  const key = buildMediaKey(profileId, item);
  const current = map[key] || {
    mediaKey: key,
    profileId,
    item,
    views: 0,
  };
  current.views += 1;
  current.lastWatchedAt = Date.now();
  current.item = item;
  map[key] = current;
  writeJson(KEYS.MOST_WATCHED, map);
}

export function getMostWatchedList(profileId) {
  const map = readJson(KEYS.MOST_WATCHED, {});
  return Object.values(map)
    .filter((entry) => !profileId || entry.profileId === profileId)
    .sort((a, b) => (b.views || 0) - (a.views || 0) || (b.lastWatchedAt || 0) - (a.lastWatchedAt || 0))
    .slice(0, 12);
}

export function getUiPreferences() {
  return {
    theme: 'dark',
    lang: 'ar',
    preferredEngine: 'auto',
    ...readJson(KEYS.UI_PREFS, {}),
  };
}

export function saveUiPreferences(patch) {
  const next = { ...getUiPreferences(), ...patch };
  writeJson(KEYS.UI_PREFS, next);
  return next;
}

export function getParentalSettings() {
  return {
    enabled: false,
    pin: '',
    lockAppOnStart: false,
    lockAdultCategories: true,
    ...readJson(KEYS.PARENTAL, {}),
  };
}

export function saveParentalSettings(patch) {
  const next = { ...getParentalSettings(), ...patch };
  writeJson(KEYS.PARENTAL, next);
  return next;
}

export function isAdultRestrictedItem(item, categoryName = '') {
  const combined = `${item?.name || ''} ${categoryName || ''} ${item?.category_id || ''}`.toLowerCase();
  return Boolean(
    item?.isAdult ||
    /\+18|18\+|adult|xxx| للكبار|مقيد/.test(combined)
  );
}

const RECENT_CHANNELS_KEY = 'ar_recent_channels_v1';

export function getRecentChannels(profileId) {
  try {
    const raw = localStorage.getItem(`${RECENT_CHANNELS_KEY}_${profileId || 'def'}`);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function recordRecentChannel(profileId, item) {
  if (!item) return [];
  const id = String(item.stream_id ?? item.id ?? '');
  if (!id) return getRecentChannels(profileId);
  try {
    const prev = getRecentChannels(profileId).filter(
      (x) => String(x.stream_id ?? x.id ?? '') !== id
    );
    const entry = {
      id: item.id ?? item.stream_id,
      stream_id: item.stream_id ?? item.id,
      name: item.name || 'قناة',
      stream_icon: item.stream_icon || item.cover || '',
      category_id: item.category_id || '',
      stream_type: item.stream_type || 'live',
      mediaType: 'live',
      directUrl: item.directUrl || item.url || '',
    };
    const next = [entry, ...prev].slice(0, 10);
    localStorage.setItem(`${RECENT_CHANNELS_KEY}_${profileId || 'def'}`, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

const HIDDEN_CATS_KEY = 'ar_hidden_cats_v1';

export function getHiddenCategories(profileId) {
  try {
    const raw = localStorage.getItem(`${HIDDEN_CATS_KEY}_${profileId || 'def'}`);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function toggleHiddenCategory(profileId, categoryId) {
  const cid = String(categoryId || '');
  if (!cid) return getHiddenCategories(profileId);
  const prev = getHiddenCategories(profileId);
  const exists = prev.includes(cid);
  const next = exists ? prev.filter((x) => x !== cid) : [...prev, cid];
  try {
    localStorage.setItem(`${HIDDEN_CATS_KEY}_${profileId || 'def'}`, JSON.stringify(next));
  } catch {}
  return next;
}

export function clearHiddenCategories(profileId) {
  try {
    localStorage.removeItem(`${HIDDEN_CATS_KEY}_${profileId || 'def'}`);
  } catch {}
  return [];
}

export function cleanAppCache() {
  let removed = 0;
  try {
    const keys = Object.keys(localStorage);
    for (const k of keys) {
      if (k.startsWith('ar_cat_cache_') || k.startsWith('ar_fast_engine_') || k.startsWith('ar_epg_cache_')) {
        localStorage.removeItem(k);
        removed++;
      }
    }
  } catch {}
  return removed;
}

export function getPinnedCategories(profileId) {
  try {
    const raw = localStorage.getItem(`ar_pinned_cats_v1_${profileId || 'def'}`);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function togglePinnedCategory(profileId, categoryId) {
  const cid = String(categoryId || '');
  if (!cid) return getPinnedCategories(profileId);
  const prev = getPinnedCategories(profileId);
  const next = prev.includes(cid) ? prev.filter((x) => x !== cid) : [cid, ...prev];
  try {
    localStorage.setItem(`ar_pinned_cats_v1_${profileId || 'def'}`, JSON.stringify(next));
  } catch {}
  return next;
}

export function getWatchedEpisodes(profileId) {
  try {
    const raw = localStorage.getItem(`ar_watched_eps_v1_${profileId || 'def'}`);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch {
    return {};
  }
}

export function markEpisodeWatched(profileId, episodeId) {
  const eid = String(episodeId || '');
  if (!eid) return getWatchedEpisodes(profileId);
  const map = getWatchedEpisodes(profileId);
  map[eid] = Date.now();
  try {
    localStorage.setItem(`ar_watched_eps_v1_${profileId || 'def'}`, JSON.stringify(map));
  } catch {}
  return map;
}
