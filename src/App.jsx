/**
 * AR TV Player v8.0.0 — Root Controller
 * src/App.jsx
 *
 * - Paid application only (LG webOS, Samsung Tizen & Android APK). USD subscriptions only.
 * - First-launch Privacy Consent before any syncDeviceWithPanel() call.
 * - Per-device X-Device-Token authentication (zero hardcoded shared secrets).
 * - Profiles stored without passwords; passwords live strictly in memory per session with an explicit prompt on restart.
 * - Remote playlists from the panel are NEVER auto-injected: an explicit Import dialog shows provider name & URLs.
 * - Favorites UI & handlers are completely excluded from TV builds via @favorite-ui while preserving ar_stream_favorites_v1 untouched.
 * - In-player Full Channel List Overlay integrates with Back key handling and mini-player state.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { getPlatformUpdatePackage, compareAppSemver, triggerPlatformUpdate } from './lib/platformUpdater';
import { extractXtreamFromM3uUrl } from './lib/iptvConnection';
import { authenticateXtreamAccount, clearCatalogCache } from './lib/xtreamClient';
import { Lock, Maximize2, X, DownloadCloud, Megaphone, Bell, KeyRound, Loader2 } from 'lucide-react';
import { resolveMediaPlaybackRoutes } from './lib/playbackRoutes';
import { APP_VERSION, IS_TV_BUILD } from './config/panelConfig';
import { initTvSpatialNavigation } from './lib/tvRemoteNav';
import {
  getSavedLicense,
  clearLicense,
  syncDeviceWithPanel,
  getPanelApiUrl,
  getDeviceMac,
  getPrivacyConsent,
  setPrivacyConsent,
  saveDeviceToken,
} from './lib/panelClient';
import ActiveGate from '@active-gate';
import { FAVORITES_ENABLED } from '@favorite-ui';
import PrivacyConsentModal from './components/PrivacyConsentModal';
import SourceSetup from './pages/SourceSetup';
import HomeHub from './pages/HomeHub';
import Browser from './pages/Browser';
import Player from './pages/Player';
import SettingsModal from './components/SettingsModal';
import {
  getSavedProfiles,
  saveProfiles,
  getActiveProfileId,
  setActiveProfileId,
  setProfileSessionCredentials,
  clearProfileSessionCredentials,
  getFavoritesMap,
  toggleFavoriteItem,
  clearWatchHistory,
  getUiPreferences,
  saveUiPreferences,
  getParentalSettings,
  cleanAppCache,
} from './lib/storageStore';

function playStartupChime() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 3 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(idx === 3 ? 0.14 : 0.09, now + idx * 0.09 + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 1.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 1.15);
    });
    setTimeout(() => { try { ctx.close(); } catch {} }, 1800);
  } catch {}
}

function getDeletedRemoteIds() {
  try {
    const raw = localStorage.getItem('ar_deleted_remote_ids_v1');
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function addDeletedRemoteId(pid) {
  try {
    const s = getDeletedRemoteIds();
    s.add(String(pid));
    localStorage.setItem('ar_deleted_remote_ids_v1', JSON.stringify(Array.from(s).slice(-200)));
  } catch {}
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [isOffline, setIsOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false));
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState(0);

  useEffect(() => {
    const onOffline = () => setIsOffline(true);
    const onOnline = () => setIsOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  useEffect(() => {
    if (!sleepTimerMinutes || sleepTimerMinutes <= 0) return undefined;
    const t = setTimeout(() => {
      setPlayerSession(null);
      setMiniPlayer(null);
      setSleepTimerMinutes(0);
      try { window.webOSSystem?.close?.(); } catch {}
      try { window.tizen?.application?.getCurrentApplication?.().exit(); } catch {}
    }, sleepTimerMinutes * 60 * 1000);
    return () => clearTimeout(t);
  }, [sleepTimerMinutes]);
  const [appLicense, setAppLicense] = useState(() => getSavedLicense());
  const [privacyConsent, setPrivacyConsentState] = useState(() => getPrivacyConsent());
  const [pendingRemotePlaylists, setPendingRemotePlaylists] = useState([]);
  const [licenseNotice, setLicenseNotice] = useState('');
  const [remoteConfig, setRemoteConfig] = useState(null);
  const [branding, setBranding] = useState(null);
  const [targetedMessage, setTargetedMessage] = useState(null);
  const [otaDownloading, setOtaDownloading] = useState(false);
  const [otaProgress, setOtaProgress] = useState(0);
  const [otaError, setOtaError] = useState('');

  // Session credential prompt when an Xtream profile needs its password after app restart
  const [credPromptProfile, setCredPromptProfile] = useState(null);
  const [credUsername, setCredUsername] = useState('');
  const [credPassword, setCredPassword] = useState('');
  const [credError, setCredError] = useState('');
  const [credLoading, setCredLoading] = useState(false);

  useEffect(() => {
    window.__arOtaProgress = (pct) => {
      setOtaError('');
      setOtaProgress(Number(pct) || 0);
    };
    window.__arOtaError = (msg) => {
      setOtaDownloading(false);
      setOtaProgress(0);
      setOtaError(String(msg || 'تعذر تحميل التحديث'));
    };
    return () => {
      delete window.__arOtaProgress;
      delete window.__arOtaError;
    };
  }, []);

  const [otaDismissed, setOtaDismissed] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshStatus, setRefreshStatus] = useState('');
  const [refreshProgress, setRefreshProgress] = useState(0);

  const [profiles, setProfiles] = useState(() => getSavedProfiles());
  const [activeProfile, setActiveProfile] = useState(() => {
    const list = getSavedProfiles();
    const activeId = getActiveProfileId();
    return list.find((p) => p.id === activeId) || list[0] || null;
  });

  // Refresh Xtream user_info only when in-memory session credentials are present
  useEffect(() => {
    if (!activeProfile || !activeProfile.serverUrl || !activeProfile.username || !activeProfile.password) return;
    if (activeProfile.type === 'm3u_url' || activeProfile.type === 'm3u_file') return;
    let cancelled = false;
    const profId = activeProfile.id;
    authenticateXtreamAccount({
      serverUrl: activeProfile.serverUrl,
      username: activeProfile.username,
      password: activeProfile.password,
    })
      .then((res) => {
        if (cancelled || !res?.userInfo) return;
        setActiveProfile((cur) =>
          cur && cur.id === profId ? { ...cur, userInfo: res.userInfo, serverInfo: res.serverInfo || cur.serverInfo } : cur
        );
        setProfiles((prev) => {
          const next = prev.map((p) =>
            p.id === profId ? { ...p, userInfo: res.userInfo, serverInfo: res.serverInfo || p.serverInfo } : p
          );
          saveProfiles(next);
          return next;
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [activeProfile?.id, activeProfile?.serverUrl, activeProfile?.username, activeProfile?.password]);

  const [viewMode, setViewMode] = useState(() => (getSavedProfiles().length > 0 ? 'home' : 'source'));
  const [activeSection, setActiveSection] = useState('vod');
  const [pendingSection, setPendingSection] = useState(null);

  const [uiPrefs, setUiPrefs] = useState(() => getUiPreferences());
  useEffect(() => {
    try {
      if (uiPrefs?.largeText) document.documentElement.classList.add('ar-large-text');
      else document.documentElement.classList.remove('ar-large-text');
    } catch {}
  }, [uiPrefs?.largeText]);

  const [favoritesMap, setFavoritesMap] = useState(() => (FAVORITES_ENABLED ? getFavoritesMap() : {}));
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState('connection');
  const [pendingSearchFocus, setPendingSearchFocus] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);

  const [appLocked, setAppLocked] = useState(() => {
    const p = getParentalSettings();
    return Boolean(p.enabled && p.lockAppOnStart && p.pin);
  });
  const [startupPin, setStartupPin] = useState('');
  const [startupPinErr, setStartupPinErr] = useState('');
  const [playerSession, setPlayerSession] = useState(null);
  const [miniPlayer, setMiniPlayer] = useState(null);
  const [backToast, setBackToast] = useState('');

  const browserBackRef = useRef(null);
  const playerBackRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showBackToast = useCallback((msg) => {
    setBackToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setBackToast(''), 2200);
  }, []);

  /**
   * Explicit user-initiated import of provider playlists (NEVER called automatically).
   * Never stores credentials from the panel; marks each imported item as sourceOrigin='provider'.
   */
  const importApprovedRemotePlaylists = useCallback((remoteList = []) => {
    const listArr = Array.isArray(remoteList) ? remoteList : [];
    const dismissedSet = getDeletedRemoteIds();

    setProfiles((prev) => {
      const next = [...prev];
      let firstAdded = null;

      for (const rp of listArr) {
        const pid = `remote_${rp.id}`;
        if (dismissedSet.has(pid)) continue;

        const providerName = rp.providerName || rp.provider_name || rp.name || 'مزوّد خارجي';
        let prof;
        if (rp.type === 'xtream') {
          prof = {
            id: pid,
            name: rp.name || providerName,
            type: 'xtream',
            serverUrl: rp.serverUrl || rp.server_url || '',
            backupServerUrl: rp.backupServerUrl || rp.backup_server_url || '',
            username: '',
            password: '',
            sourceOrigin: 'provider',
            providerName,
          };
        } else {
          const rawUrl = rp.m3uUrl || rp.m3u_url || rp.serverUrl || rp.server_url || '';
          const ext = extractXtreamFromM3uUrl(rawUrl);
          if (ext) {
            prof = {
              id: pid,
              name: rp.name || providerName,
              type: 'xtream',
              serverUrl: ext.serverUrl,
              username: '',
              password: '',
              sourceOrigin: 'provider',
              providerName,
            };
          } else {
            prof = {
              id: pid,
              name: rp.name || providerName,
              type: 'm3u_url',
              m3uUrl: rawUrl,
              serverUrl: rawUrl,
              sourceOrigin: 'provider',
              providerName,
            };
          }
        }

        const existingIdx = next.findIndex((x) => x.id === pid);
        if (existingIdx >= 0) {
          next[existingIdx] = { ...next[existingIdx], ...prof };
        } else {
          next.unshift(prof);
          if (!firstAdded) firstAdded = prof;
        }
      }

      saveProfiles(next);

      if (firstAdded) {
        setActiveProfile(firstAdded);
        setActiveProfileId(firstAdded.id);
        setViewMode('home');
      }

      return next;
    });
  }, []);

  const queuePendingRemotePlaylists = useCallback((remoteList = []) => {
    if (!Array.isArray(remoteList) || remoteList.length === 0) return;
    const dismissed = getDeletedRemoteIds();
    const filtered = remoteList.filter((rp) => !dismissed.has(`remote_${rp.id}`));
    if (filtered.length > 0) {
      setPendingRemotePlaylists(filtered);
    }
  }, []);

  const handleBackNavigation = useCallback(() => {
    if (showSplash) { setShowSplash(false); return 'handled'; }
    if (credPromptProfile) { setCredPromptProfile(null); return 'handled'; }
    if (pendingRemotePlaylists.length > 0) { setPendingRemotePlaylists([]); return 'handled'; }
    if (targetedMessage) { setTargetedMessage(null); return 'handled'; }
    if (isSettingsOpen) { setIsSettingsOpen(false); return 'handled'; }
    if (playerSession) {
      if (typeof playerBackRef.current === 'function' && playerBackRef.current()) return 'handled';
      setPlayerSession(null);
      return 'handled';
    }
    if (miniPlayer) { setMiniPlayer(null); return 'handled'; }
    if (viewMode === 'browser') {
      if (typeof browserBackRef.current === 'function' && browserBackRef.current()) return 'handled';
      setViewMode('home');
      return 'handled';
    }
    if (viewMode === 'source' && profiles.length > 0) {
      setViewMode('home');
      return 'handled';
    }

    if (typeof window !== 'undefined' && (window.webOSSystem || window.PalmSystem)) {
      try {
        if (window.webOSSystem?.platformBack) {
          window.webOSSystem.platformBack();
          return 'handled';
        }
        if (window.webOSSystem?.close) {
          window.webOSSystem.close();
          return 'handled';
        }
        if (window.PalmSystem?.close) {
          window.PalmSystem.close();
          return 'handled';
        }
      } catch {}
    }
    if (showExitConfirm) {
      setShowExitConfirm(false);
      return 'handled';
    }
    setShowExitConfirm(true);
    return 'handled';
  }, [
    showSplash,
    credPromptProfile,
    pendingRemotePlaylists.length,
    targetedMessage,
    isSettingsOpen,
    playerSession,
    miniPlayer,
    viewMode,
    profiles.length,
    showExitConfirm,
  ]);

  const handleConfirmExitApp = useCallback(() => {
    try {
      if (window.tizen?.application?.getCurrentApplication) {
        window.tizen.application.getCurrentApplication().exit();
        return;
      }
    } catch {}
    try {
      if (window.webOSSystem?.close) {
        window.webOSSystem.close();
        return;
      }
      if (window.PalmSystem?.close) {
        window.PalmSystem.close();
        return;
      }
    } catch {}
    try {
      window.Capacitor?.Plugins?.App?.exitApp?.();
    } catch {}
    try { window.close(); } catch {}
    setShowExitConfirm(false);
  }, []);

  useEffect(() => {
    window.__arHandleBackPress = handleBackNavigation;
    const onKeyDown = (e) => {
      if (showSplash && (e.key === 'Enter' || e.key === ' ' || e.keyCode === 13 || e.keyCode === 23)) {
        e.preventDefault();
        setShowSplash(false);
        return;
      }
      const tag = (e.target?.tagName || '').toLowerCase();
      const isInput = tag === 'input' || tag === 'textarea' || tag === 'select';
      const code = e.keyCode || e.which;
      if (code === 10009 || code === 461 || ((e.key === 'Escape' || e.key === 'Backspace') && !isInput)) {
        e.preventDefault();
        handleBackNavigation();
      }
    };
    try {
      window.tizen?.tvinputdevice?.registerKeyBatch?.([
        'MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop',
        'MediaRewind', 'MediaFastForward',
        'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue',
      ]);
    } catch {}
    const cleanupSpatial = initTvSpatialNavigation();
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cleanupSpatial();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handleBackNavigation]);

  // Startup sync ONLY after explicit user privacy consent
  useEffect(() => {
    try { window.Capacitor?.Plugins?.SplashScreen?.hide?.(); } catch {}
    playStartupChime();
    const timer = setTimeout(() => setShowSplash(false), 950);

    if (privacyConsent === 'accepted') {
      syncDeviceWithPanel().then((res) => {
        if (!res) return;
        if (res.config) setRemoteConfig(res.config);
        if (res.branding) setBranding(res.branding);
        if (res.targetedMessage) setTargetedMessage(res.targetedMessage);
        if (Array.isArray(res.remotePlaylists) && res.remotePlaylists.length > 0) {
          queuePendingRemotePlaylists(res.remotePlaylists);
        }

        if (res.activated && res.license) {
          setAppLicense(res.license);
          const hasAnyServer = getSavedProfiles().length > 0;
          setViewMode(hasAnyServer ? 'home' : 'source');
        } else if (res.activated === false) {
          clearLicense();
          setAppLicense(null);
          if (res.message) setLicenseNotice(res.message);
        }
      });
    }

    return () => clearTimeout(timer);
  }, [privacyConsent, queuePendingRemotePlaylists]);

  const handleRefreshAll = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setRefreshProgress(25);
    setRefreshStatus('جاري مزامنة الاشتراك والسيرفرات... 25%');
    try {
      cleanAppCache();
      if (activeProfile?.id) clearCatalogCache(activeProfile.id);

      const res = privacyConsent === 'accepted' ? await syncDeviceWithPanel() : null;
      setRefreshProgress(60);
      setRefreshStatus('جاري تحديث القوائم وحالة الخادم... 60%');
      if (res) {
        if (res.config) setRemoteConfig(res.config);
        if (res.branding) setBranding(res.branding);
        if (res.targetedMessage) setTargetedMessage(res.targetedMessage);
        if (Array.isArray(res.remotePlaylists) && res.remotePlaylists.length > 0) {
          queuePendingRemotePlaylists(res.remotePlaylists);
        }

        if (res.activated && res.license) {
          setAppLicense(res.license);
          setViewMode('home');
        } else if (res.activated === false) {
          clearLicense();
          setAppLicense(null);
          if (res.message) setLicenseNotice(res.message);
          setIsRefreshing(false);
          setRefreshStatus('');
          return;
        }
      }

      if (
        activeProfile &&
        activeProfile.serverUrl &&
        activeProfile.username &&
        activeProfile.password &&
        activeProfile.type !== 'm3u_url' &&
        activeProfile.type !== 'm3u_file'
      ) {
        try {
          const authRes = await authenticateXtreamAccount({
            serverUrl: activeProfile.serverUrl,
            username: activeProfile.username,
            password: activeProfile.password,
          });
          if (authRes?.userInfo) {
            setActiveProfile((cur) =>
              cur && cur.id === activeProfile.id ? { ...cur, userInfo: authRes.userInfo, serverInfo: authRes.serverInfo || cur.serverInfo } : cur
            );
            setProfiles((prev) => {
              const next = prev.map((p) =>
                p.id === activeProfile.id ? { ...p, userInfo: authRes.userInfo, serverInfo: authRes.serverInfo || p.serverInfo } : p
              );
              saveProfiles(next);
              return next;
            });
          }
        } catch {}
      }

      setViewMode('home');
      setRefreshProgress(100);
      setRefreshStatus('تم التحديث بنجاح (100%)');
      setTimeout(() => setRefreshProgress(0), 2200);
      setTimeout(() => setRefreshStatus(''), 2800);
    } catch {
      setRefreshProgress(0);
      setRefreshStatus('تعذر الاتصال بالخادم — تحقق من الإنترنت');
      setTimeout(() => setRefreshStatus(''), 2800);
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, activeProfile, privacyConsent, queuePendingRemotePlaylists]);

  const handleOpenSectionFromHome = useCallback(
    (section) => {
      if (!FAVORITES_ENABLED && section === 'favorites') return;
      if (!activeProfile) {
        setPendingSection(section);
        setViewMode('source');
        return;
      }
      if (
        activeProfile.type === 'xtream' &&
        (!activeProfile.username || !activeProfile.password)
      ) {
        setPendingSection(section);
        setCredPromptProfile(activeProfile);
        setCredUsername(activeProfile.username || '');
        setCredPassword('');
        setCredError('');
        return;
      }
      setActiveSection(section);
      setViewMode('browser');
    },
    [activeProfile]
  );

  const handleSubmitSessionCredentials = async (e) => {
    e.preventDefault();
    if (!credPromptProfile) return;
    const u = credUsername.trim();
    const p = credPassword.trim();
    if (!u || !p) {
      setCredError(uiPrefs.lang === 'en' ? 'Please enter username and password.' : 'يرجى إدخال اسم المستخدم وكلمة المرور للجلسة.');
      return;
    }
    setCredLoading(true);
    setCredError('');
    try {
      const authRes = await authenticateXtreamAccount({
        serverUrl: credPromptProfile.serverUrl,
        username: u,
        password: p,
      });
      setProfileSessionCredentials(credPromptProfile.id, { username: u, password: p });
      const hydrated = {
        ...credPromptProfile,
        username: u,
        password: p,
        userInfo: authRes?.userInfo || credPromptProfile.userInfo,
        serverInfo: authRes?.serverInfo || credPromptProfile.serverInfo,
      };
      setActiveProfile(hydrated);
      setProfiles((prev) => prev.map((x) => (x.id === hydrated.id ? hydrated : x)));
      setCredPromptProfile(null);
      setCredPassword('');
      if (pendingSection) {
        setActiveSection(pendingSection);
        setPendingSection(null);
        setViewMode('browser');
      } else {
        setViewMode('home');
      }
    } catch (err) {
      setCredError(err?.message || (uiPrefs.lang === 'en' ? 'Authentication failed.' : 'تعذر تسجيل الدخول إلى السيرفر، تأكد من البيانات.'));
    } finally {
      setCredLoading(false);
    }
  };

  const handleSaveNewProfile = useCallback(
    (newProf) => {
      if (newProf.id && (newProf.username || newProf.password)) {
        setProfileSessionCredentials(newProf.id, {
          username: newProf.username || '',
          password: newProf.password || '',
        });
      }
      setProfiles((prev) => {
        const filtered = prev.filter((p) => p.id !== newProf.id);
        const updated = [newProf, ...filtered];
        saveProfiles(updated);
        return updated;
      });
      setActiveProfile(newProf);
      setActiveProfileId(newProf.id);
      if (pendingSection) {
        setActiveSection(pendingSection);
        setPendingSection(null);
        setViewMode('browser');
      } else {
        setViewMode('home');
      }
    },
    [pendingSection]
  );

  const handleActivateProfile = useCallback(
    (prof) => {
      setActiveProfile(prof);
      setActiveProfileId(prof.id);
      if (prof.type === 'xtream' && (!prof.username || !prof.password)) {
        setCredPromptProfile(prof);
        setCredUsername(prof.username || '');
        setCredPassword('');
        setCredError('');
        return;
      }
      if (pendingSection) {
        setActiveSection(pendingSection);
        setPendingSection(null);
        setViewMode('browser');
      } else {
        setViewMode('home');
      }
    },
    [pendingSection]
  );

  const handleUpdateProfile = useCallback((updatedProf) => {
    if (updatedProf.id && (updatedProf.username || updatedProf.password)) {
      setProfileSessionCredentials(updatedProf.id, {
        username: updatedProf.username || '',
        password: updatedProf.password || '',
      });
    }
    setProfiles((prev) => {
      const next = prev.map((p) => (p.id === updatedProf.id ? { ...p, ...updatedProf } : p));
      saveProfiles(next);
      return next;
    });
    setActiveProfile((curr) => (curr && curr.id === updatedProf.id ? { ...curr, ...updatedProf } : curr));
  }, []);

  const handleDeleteProfile = useCallback(
    (profileId) => {
      clearProfileSessionCredentials(profileId);
      if (String(profileId || '').startsWith('remote_')) {
        addDeletedRemoteId(profileId);
      }
      setProfiles((prev) => {
        const next = prev.filter((p) => p.id !== profileId);
        saveProfiles(next);
        if (activeProfile?.id === profileId) {
          const fallback = next[0] || null;
          setActiveProfile(fallback);
          setActiveProfileId(fallback?.id || '');
        }
        return next;
      });
    },
    [activeProfile?.id]
  );

  const handleUpdateUiPrefs = useCallback((patch) => {
    setUiPrefs((prev) => saveUiPreferences({ ...prev, ...patch }));
  }, []);

  const handleToggleTheme = useCallback(() => {
    setUiPrefs((prev) => saveUiPreferences({ ...prev, theme: prev.theme === 'light' ? 'dark' : 'light' }));
  }, []);

  const handleToggleFav = useCallback(
    (item) => {
      if (!FAVORITES_ENABLED) return;
      const nextMap = toggleFavoriteItem(activeProfile?.id, item);
      setFavoritesMap({ ...nextMap });
    },
    [activeProfile?.id]
  );

  const effectiveRemoteConfig = {
    ...(remoteConfig || {}),
    websiteFooter: remoteConfig?.websiteFooter || 'www.ar-stream-player.com',
  };

  if (showSplash) {
    return (
      <div
        dir="rtl"
        onClick={() => setShowSplash(false)}
        style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, width: '100vw', height: '100vh' }}
        className="z-50 ar-crimson-bg flex flex-col items-center justify-center select-none overflow-hidden"
      >
        <div className="relative flex flex-col items-center justify-center">
          <div className="ar-halo-3d absolute w-64 h-64 rounded-full bg-amber-500/20 border border-amber-400/30 pointer-events-none" />
          <img src="./logo.png" alt="AR TV" className="ar-logo-3d relative z-10 w-52 sm:w-64 h-auto mb-4 drop-shadow-[0_14px_30px_rgba(245,158,11,0.45)]" />
        </div>
        <div className="relative z-10 text-xl font-black tracking-[0.22em] text-amber-300/95 mb-3">AR TV PLAYER</div>
        <div className="relative z-10 w-44 h-1.5 rounded-full bg-white/15 overflow-hidden">
          <div className="h-full w-3/4 bg-gradient-to-r from-cyan-400 via-amber-400 to-orange-500 rounded-full animate-pulse" />
        </div>
      </div>
    );
  }

  // OTA Updater only on non-TV builds (LG/Samsung updates go through store)
  const platformUpdatePkg = !IS_TV_BUILD ? getPlatformUpdatePackage(remoteConfig) : { downloadUrl: '', latestVersion: APP_VERSION, forceUpdate: false };
  const hasNewUpdate =
    !IS_TV_BUILD &&
    Boolean(platformUpdatePkg.downloadUrl) &&
    compareAppSemver(APP_VERSION, platformUpdatePkg.latestVersion) < 0;
  const mustUpdate = Boolean(platformUpdatePkg.forceUpdate) && hasNewUpdate;
  const showUpdateScreen = hasNewUpdate && (mustUpdate || !otaDismissed);

  if (showUpdateScreen) {
    const handleOtaInstall = () => {
      if (!platformUpdatePkg.downloadUrl) return;
      setOtaDownloading(true);
      triggerPlatformUpdate(platformUpdatePkg);
    };
    return (
      <div
        dir="rtl"
        style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, width: '100vw', height: '100vh' }}
        className="z-50 ar-crimson-bg text-white flex items-center justify-center p-5"
      >
        <div className="w-full max-w-md rounded-3xl ar-glass p-7 text-center space-y-4 shadow-2xl border border-amber-500/40">
          <DownloadCloud className="w-12 h-12 text-amber-400 mx-auto" />
          <div>
            <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 font-mono text-xs font-black">
              v{APP_VERSION} → v{remoteConfig.latestVersion}
            </span>
            <h1 className="text-xl font-black mt-2">تحديث جديد متاح للتطبيق</h1>
          </div>
          {remoteConfig.updateNotes && (
            <div className="p-3 rounded-2xl bg-black/45 border border-white/10 text-xs text-slate-200 leading-relaxed">
              {remoteConfig.updateNotes}
            </div>
          )}
          <p className="text-xs text-slate-300">
            {otaDownloading
              ? 'جاري تحميل التحديث تلقائياً — ستفتح نافذة التثبيت فور اكتمال التحميل...'
              : 'اضغط على الزر بالأسفل للتحميل والتثبيت المباشر من داخل التطبيق.'}
          </p>
          {otaError && (
            <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs font-bold">
              {otaError}
            </div>
          )}
          {otaDownloading && otaProgress > 0 && (
            <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
              <div className="h-full bg-gradient-to-r from-cyan-400 to-amber-400 transition-all duration-200" style={{ width: `${otaProgress}%` }} />
            </div>
          )}
          <button
            type="button"
            data-tv-autofocus="true"
            onClick={handleOtaInstall}
            className="tv-focusable w-full py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm"
          >
            {otaDownloading ? (otaProgress > 0 ? `جاري التحميل... ${otaProgress}%` : 'جاري بدء التحميل...') : 'تحديث وتثبيت الآن'}
          </button>
          {!mustUpdate && (
            <button
              type="button"
              onClick={() => setOtaDismissed(true)}
              className="tv-focusable w-full py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-slate-200 font-bold text-xs"
            >
              تذكيري لاحقاً
            </button>
          )}
        </div>
      </div>
    );
  }

  if (privacyConsent === null) {
    return (
      <PrivacyConsentModal
        lang={uiPrefs.lang}
        onAccept={() => {
          setPrivacyConsent('accepted');
          setPrivacyConsentState('accepted');
        }}
        onDecline={() => {
          setPrivacyConsent('declined');
          setPrivacyConsentState('declined');
          setViewMode(getSavedProfiles().length > 0 ? 'home' : 'source');
        }}
      />
    );
  }

  if (!appLicense && privacyConsent !== 'declined') {
    return (
      <>
        <ActiveGate
          initialNotice={licenseNotice}
          remoteConfig={remoteConfig}
          theme={uiPrefs.theme}
          lang={uiPrefs.lang}
          onActivated={(lic, cfg, br, rpl, tmsg) => {
            setAppLicense(lic);
            setLicenseNotice('');
            if (cfg) setRemoteConfig(cfg);
            if (br) setBranding(br);
            if (tmsg) setTargetedMessage(tmsg);
            if (Array.isArray(rpl) && rpl.length > 0) queuePendingRemotePlaylists(rpl);
            const hasServerAfterActivate = Boolean(activeProfile || getSavedProfiles().length > 0);
            setViewMode(hasServerAfterActivate ? 'home' : 'source');
          }}
        />
        {isOffline && (
        <div
          dir={uiPrefs.lang === 'en' ? 'ltr' : 'rtl'}
          role="dialog"
          data-tv-modal="true"
          style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, width: '100vw', height: '100vh' }}
          className="z-50 bg-black/90 flex items-center justify-center p-6"
        >
          <div className="w-full max-w-xl rounded-3xl bg-[#101528] border-2 border-rose-500/70 p-8 text-center space-y-5 shadow-2xl text-white">
            <h2 className="text-3xl font-black text-rose-400">
              {uiPrefs.lang === 'en' ? 'No Internet Connection' : 'انقطع الاتصال بالإنترنت'}
            </h2>
            <p className="text-xl text-slate-200">
              {uiPrefs.lang === 'en'
                ? 'Please check your TV network connection and press Retry.'
                : 'يرجى التحقق من اتصال التلفزيون بالإنترنت ثم الضغط على إعادة المحاولة.'}
            </p>
            <button
              type="button"
              data-tv-autofocus="true"
              onClick={() => setIsOffline(!navigator.onLine)}
              className="tv-focusable min-w-[200px] min-h-[75px] px-8 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-2xl"
            >
              {uiPrefs.lang === 'en' ? 'Retry' : 'إعادة المحاولة'}
            </button>
          </div>
        </div>
      )}

      {backToast && (
          <div dir="rtl" className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-black/90 border border-amber-500/60 text-amber-200 text-xl font-extrabold shadow-2xl">
            {backToast}
          </div>
        )}
      </>
    );
  }

  if (appLocked) {
    return (
      <div dir="rtl" className="min-h-screen ar-crimson-bg text-white flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-3xl ar-glass p-6 text-center space-y-4">
          <Lock className="w-10 h-10 text-amber-400 mx-auto" />
          <h1 className="text-xl font-extrabold">AR TV مقفل</h1>
          {startupPinErr && <p className="text-base text-rose-400 font-bold">{startupPinErr}</p>}
          <input
            type="password"
            maxLength={4}
            inputMode="numeric"
            dir="ltr"
            value={startupPin}
            onChange={(e) => setStartupPin(e.target.value.replace(/\D/g, ''))}
            placeholder="••••"
            className="tv-focusable w-full py-3 rounded-2xl border bg-black/50 border-white/15 text-center text-2xl font-mono tracking-widest"
          />
          <button
            type="button"
            onClick={() => {
              const p = getParentalSettings();
              if (startupPin === p.pin) setAppLocked(false);
              else setStartupPinErr('الرمز السري غير صحيح');
            }}
            className="tv-focusable w-full py-3.5 rounded-2xl bg-amber-500 text-slate-950 font-extrabold text-xl"
          >
            فتح التطبيق
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {remoteConfig?.broadcastEnabled && remoteConfig?.broadcastText && (
        <div dir="rtl" className="bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 px-4 py-1.5 text-sm font-extrabold flex items-center justify-center gap-2 text-center">
          <Megaphone className="w-4 h-4 shrink-0" />
          <span>{remoteConfig.broadcastText}</span>
        </div>
      )}

      {viewMode === 'source' ? (
        <SourceSetup
          appLicense={appLicense}
          onDeactivateLicense={() => { clearLicense(); setAppLicense(null); }}
          savedProfiles={profiles}
          onActivateProfile={handleActivateProfile}
          onSaveNewProfile={handleSaveNewProfile}
          onEditProfile={handleUpdateProfile}
          onDeleteProfile={handleDeleteProfile}
          theme={uiPrefs.theme}
          lang={uiPrefs.lang}
        />
      ) : viewMode === 'browser' && activeProfile ? (
        <Browser
          key={`${activeProfile.id}-${activeSection}`}
          profile={activeProfile}
          appLicense={appLicense}
          remoteConfig={effectiveRemoteConfig}
          initialNav={activeSection}
          uiPrefs={uiPrefs}
          favoritesMap={FAVORITES_ENABLED ? favoritesMap : undefined}
          backHandlerRef={browserBackRef}
          onFavAction={FAVORITES_ENABLED ? handleToggleFav : undefined}
          onPlayMedia={(item, resumePositionSec = 0, channelList = [], episodeList = []) => {
            setPlayerSession({ item, resumePositionSec, channelList, episodeList });
          }}
          onToggleTheme={handleToggleTheme}
          onOpenSettings={() => { setSettingsInitialTab('connection'); setIsSettingsOpen(true); }}
          onSwitchServer={() => setViewMode('source')}
          onReturnHome={() => setViewMode('home')}
          autoFocusSearch={pendingSearchFocus}
          onConsumeAutoFocusSearch={() => setPendingSearchFocus(false)}
        />
      ) : (
        <HomeHub
          profile={activeProfile}
          appLicense={appLicense}
          remoteConfig={effectiveRemoteConfig}
          lang={uiPrefs.lang}
          theme={uiPrefs.theme}
          onToggleTheme={handleToggleTheme}
          onOpenSection={handleOpenSectionFromHome}
          onOpenSettings={() => { setSettingsInitialTab('connection'); setIsSettingsOpen(true); }}
          onSwitchServer={() => setViewMode('source')}
          onRefreshAll={handleRefreshAll}
          onResumeMedia={(item, posSec = 0) => setPlayerSession({ item, resumePositionSec: posSec, channelList: [], episodeList: [] })}
          isRefreshing={isRefreshing}
          refreshStatus={refreshStatus}
          refreshProgress={refreshProgress}
          hasUpdateAvailable={hasNewUpdate}
          onOpenUpdate={() => { setSettingsInitialTab('update'); setIsSettingsOpen(true); }}
          onOpenSearch={() => { setPendingSearchFocus(true); handleOpenSectionFromHome('vod'); }}
        />
      )}

      {playerSession && activeProfile && (
        <Player
          profile={activeProfile}
          mediaItem={playerSession.item}
          resumePositionSec={playerSession.resumePositionSec}
          channelList={playerSession.channelList}
          episodeList={playerSession.episodeList}
          preferredEngine={uiPrefs.preferredEngine}
          lang={uiPrefs.lang}
          backHandlerRef={playerBackRef}
          onSelectMedia={(nextItem) => setPlayerSession((prev) => ({ ...prev, item: nextItem, resumePositionSec: 0 }))}
          onMinimizePip={(item, currentSec) => {
            const preservedChannels = playerSession.channelList || [];
            const preservedEpisodes = playerSession.episodeList || [];
            setPlayerSession(null);
            setMiniPlayer({
              item,
              positionSec: currentSec || 0,
              channelList: preservedChannels,
              episodeList: preservedEpisodes,
            });
          }}
          onClose={() => setPlayerSession(null)}
        />
      )}

      {miniPlayer && activeProfile && !playerSession && (
        <div dir="rtl" className="fixed bottom-16 left-4 z-40 w-72 sm:w-80 aspect-video rounded-2xl overflow-hidden bg-black border-2 border-amber-500 shadow-2xl">
          <video src={resolveMediaPlaybackRoutes(activeProfile, miniPlayer.item)[0]?.url || ''} autoPlay playsInline controls className="w-full h-full object-contain bg-black" />
          <div className="absolute inset-x-0 top-0 p-2 bg-gradient-to-b from-black/85 to-transparent flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-amber-400 truncate">{miniPlayer.item?.name}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const r = miniPlayer;
                  setMiniPlayer(null);
                  setPlayerSession({
                    item: r.item,
                    resumePositionSec: r.positionSec || 0,
                    channelList: r.channelList || [],
                    episodeList: r.episodeList || [],
                  });
                }}
                className="tv-focusable p-1.5 rounded-lg bg-amber-500 text-slate-950"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setMiniPlayer(null)} className="tv-focusable p-1.5 rounded-lg bg-black/70 text-white hover:bg-red-500">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Session Password Prompt Modal (since passwords are never persisted to localStorage) */}
      {credPromptProfile && (
        <div
          dir={uiPrefs.lang === 'en' ? 'ltr' : 'rtl'}
          role="dialog"
          data-tv-modal="true"
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-6"
        >
          <form
            onSubmit={handleSubmitSessionCredentials}
            className="w-full max-w-xl rounded-3xl bg-[#101528] border-2 border-amber-500/50 p-7 space-y-4 shadow-2xl text-white"
          >
            <div className="flex items-center gap-3">
              <KeyRound className="w-7 h-7 text-amber-400 shrink-0" />
              <h2 className="text-2xl font-black">
                {uiPrefs.lang === 'en' ? 'Enter Session Credentials' : 'أدخل بيانات الجلسة للسيرفر'}
              </h2>
            </div>
            <p className="text-xl text-slate-300">
              {uiPrefs.lang === 'en'
                ? `For your privacy, passwords are not saved on disk. Enter credentials for "${credPromptProfile.name}" for this session.`
                : `حفاظاً على خصوصيتك لا يتم حفظ كلمة المرور على الجهاز. أدخل بيانات «${credPromptProfile.name}» لهذه الجلسة فقط.`}
            </p>
            {credError && (
              <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-400/50 text-rose-200 text-xl font-bold">
                {credError}
              </div>
            )}
            <input
              type="text"
              dir="ltr"
              data-tv-autofocus="true"
              value={credUsername}
              onChange={(e) => setCredUsername(e.target.value)}
              placeholder="Username"
              className="tv-focusable w-full px-4 py-3.5 rounded-2xl bg-black/60 border-2 border-white/20 text-white text-xl font-mono outline-none focus:border-amber-400"
            />
            <input
              type="password"
              dir="ltr"
              value={credPassword}
              onChange={(e) => setCredPassword(e.target.value)}
              placeholder="Password"
              className="tv-focusable w-full px-4 py-3.5 rounded-2xl bg-black/60 border-2 border-white/20 text-white text-xl font-mono outline-none focus:border-amber-400"
            />
            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={credLoading}
                className="tv-focusable flex-1 py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xl flex items-center justify-center gap-2"
              >
                {credLoading && <Loader2 className="w-6 h-6 animate-spin" />}
                <span>{uiPrefs.lang === 'en' ? 'Connect' : 'اتصال'}</span>
              </button>
              <button
                type="button"
                onClick={() => setCredPromptProfile(null)}
                className="tv-focusable flex-1 py-3.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-xl"
              >
                {uiPrefs.lang === 'en' ? 'Cancel' : 'إلغاء'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Explicit User-Approved Provider Playlist Import Dialog (Never Silent) */}
      {pendingRemotePlaylists.length > 0 && (
        <div
          dir={uiPrefs.lang === 'en' ? 'ltr' : 'rtl'}
          role="dialog"
          data-tv-modal="true"
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-6"
        >
          <div className="w-full max-w-2xl rounded-3xl bg-[#101528] border-2 border-amber-400/60 p-7 space-y-4 shadow-2xl text-white">
            <h2 className="text-2xl font-black text-amber-400">
              {uiPrefs.lang === 'en' ? 'Import Provider Playlist?' : 'استيراد قائمة من مزوّد؟'}
            </h2>
            <p className="text-xl text-slate-200">
              {uiPrefs.lang === 'en'
                ? 'Review the provider details below. No passwords are saved from the panel; imported sources are tagged as provider sources.'
                : 'راجع اسم المزوّد والبيانات التي ستُضاف أدناه. لا يتم حفظ أي كلمات مرور من البانل، ويتم تمييز المصدر بأنه من مزوّد.'}
            </p>
            <div className="space-y-2 max-h-56 overflow-y-auto ar-scroll">
              {pendingRemotePlaylists.map((rp) => (
                <div key={rp.id} className="p-4 rounded-2xl bg-black/45 border border-white/15 space-y-1">
                  <div className="text-xl font-black text-white">
                    {rp.providerName || rp.provider_name || rp.name || 'Provider'}
                  </div>
                  <div dir="ltr" className="text-xl font-mono text-amber-300 truncate">
                    {rp.serverUrl || rp.server_url || rp.m3uUrl || rp.m3u_url || ''}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={() => {
                  importApprovedRemotePlaylists(pendingRemotePlaylists);
                  setPendingRemotePlaylists([]);
                }}
                className="tv-focusable flex-1 py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xl"
              >
                {uiPrefs.lang === 'en' ? 'Import' : 'استيراد'}
              </button>
              <button
                type="button"
                onClick={() => setPendingRemotePlaylists([])}
                className="tv-focusable flex-1 py-3.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-xl"
              >
                {uiPrefs.lang === 'en' ? 'Dismiss' : 'تجاهل'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showExitConfirm && (
        <div
          dir="rtl"
          role="dialog"
          data-tv-modal="true"
          style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, width: '100vw', height: '100vh' }}
          className="z-50 bg-black/85 flex items-center justify-center p-5"
        >
          <div className="w-full max-w-md rounded-3xl ar-glass border border-amber-500/45 p-7 text-center space-y-5 shadow-2xl">
            <h2 className="text-2xl font-black text-white">تأكيد الخروج من التطبيق</h2>
            <p className="text-xl text-slate-300">هل تريد إغلاق تطبيق AR TV Player الآن؟</p>
            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={() => setShowExitConfirm(false)}
                className="tv-focusable flex-1 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-black text-xl"
              >
                البقاء في التطبيق
              </button>
              <button
                type="button"
                onClick={handleConfirmExitApp}
                className="tv-focusable flex-1 py-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xl"
              >
                خروج الآن
              </button>
            </div>
          </div>
        </div>
      )}

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        profiles={profiles}
        activeProfile={activeProfile}
        onSwitchProfile={handleActivateProfile}
        onAddNewProfile={() => { setIsSettingsOpen(false); setViewMode('source'); }}
        onDeleteProfile={handleDeleteProfile}
        uiPrefs={uiPrefs}
        onUpdateUiPrefs={handleUpdateUiPrefs}
        onClearHistory={() => clearWatchHistory(activeProfile?.id)}
        privacyConsent={privacyConsent}
        onTogglePrivacyConsent={() => {
          const next = privacyConsent === 'accepted' ? 'declined' : 'accepted';
          setPrivacyConsent(next);
          setPrivacyConsentState(next);
          if (next === 'declined') {
            saveDeviceToken('');
          }
        }}
        onResetLicense={() => {
          clearLicense();
          saveDeviceToken('');
          setAppLicense(null);
          setIsSettingsOpen(false);
        }}
        appLicense={appLicense}
        remoteConfig={remoteConfig}
        initialTab={settingsInitialTab}
        sleepTimerMinutes={sleepTimerMinutes}
        onSetSleepTimer={setSleepTimerMinutes}
      />

      {targetedMessage && (
        <div
          dir="rtl"
          role="dialog"
          data-tv-modal="true"
          style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, width: '100vw', height: '100vh' }}
          className="z-50 bg-black/85 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-3xl ar-glass p-6 text-center space-y-4 shadow-2xl border-2 border-amber-500/50">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center mx-auto">
              <Bell className="w-6 h-6" />
            </div>
            <h3 className="text-2xl font-black text-amber-400">{targetedMessage.title}</h3>
            <p className="text-xl text-white/90 leading-relaxed">{targetedMessage.body}</p>
            <button
              type="button"
              data-tv-autofocus="true"
              onClick={() => setTargetedMessage(null)}
              className="tv-focusable w-full py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xl"
            >
              حسناً، فهمت
            </button>
          </div>
        </div>
      )}

      {backToast && (
        <div dir="rtl" className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-black/90 border border-amber-500/60 text-amber-200 text-xl font-extrabold shadow-2xl whitespace-nowrap">
          {backToast}
        </div>
      )}
    </>
  );
}
