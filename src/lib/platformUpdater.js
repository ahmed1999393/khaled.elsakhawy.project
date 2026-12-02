/**
 * Platform-Aware In-App OTA Update Resolver (v7.5)
 * Automatically detects the screen/device type (Android TV, Windows, LG webOS, Samsung Tizen)
 * and picks the matching uploaded release package from the Control Panel.
 */

export function detectDevicePlatform() {
  if (typeof window === 'undefined') {
    return { id: 'android', label: 'Android / Android TV' };
  }
  const ua = String(navigator.userAgent || '').toLowerCase();
  if (window.tizen || ua.includes('tizen')) {
    return { id: 'samsung', label: 'Samsung Tizen TV' };
  }
  if (window.webOS || ua.includes('web0s') || ua.includes('webos')) {
    return { id: 'lg', label: 'LG webOS TV' };
  }
  if (window.AndroidBridge || window.Capacitor?.getPlatform?.() === 'android' || ua.includes('android')) {
    return { id: 'android', label: 'Android / Android TV' };
  }
  if (window.electronAPI || ua.includes('windows') || ua.includes('electron')) {
    return { id: 'windows', label: 'Windows Desktop' };
  }
  return { id: 'android', label: 'Android / Android TV' };
}

export function compareAppSemver(current, latest) {
  const pa = String(current || '0').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(latest || '0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

export function getPlatformUpdatePackage(remoteConfig) {
  const plat = detectDevicePlatform();
  const cfg = remoteConfig || {};
  let downloadUrl = '';
  if (plat.id === 'samsung') downloadUrl = cfg.samsungDownloadUrl || '';
  else if (plat.id === 'lg') downloadUrl = cfg.lgDownloadUrl || '';
  else if (plat.id === 'windows') downloadUrl = cfg.windowsDownloadUrl || '';
  else downloadUrl = cfg.apkDownloadUrl || '';

  return {
    platformId: plat.id,
    platformLabel: plat.label,
    downloadUrl: String(downloadUrl || '').trim(),
    latestVersion: String(cfg.latestVersion || '').trim(),
    updateNotes: String(cfg.updateNotes || '').trim(),
    forceUpdate: Boolean(cfg.forceUpdate),
    canNativeInstall: Boolean(plat.id === 'android' && typeof window !== 'undefined' && window.AndroidBridge?.downloadAndInstallApk),
  };
}

export function triggerPlatformUpdate(pkg) {
  if (!pkg || !pkg.downloadUrl) return false;
  if (pkg.canNativeInstall && window.AndroidBridge?.downloadAndInstallApk) {
    window.AndroidBridge.downloadAndInstallApk(pkg.downloadUrl);
    return true;
  }
  try {
    const a = document.createElement('a');
    a.href = pkg.downloadUrl;
    a.download = '';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    try {
      window.location.href = pkg.downloadUrl;
      return true;
    } catch {
      return false;
    }
  }
}
