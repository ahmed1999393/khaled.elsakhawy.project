/**
 * Shared App License & IPTV Server Expiry formatters (v8.0.0)
 * Paid application only — Yearly & Lifetime subscriptions (no trial/free modes).
 */

export function formatAppLicenseInfo(appLicense) {
  if (!appLicense) {
    return {
      type: 'none',
      badge: 'غير مفعّل',
      expiryText: '—',
      shortLabel: 'التطبيق: غير مفعّل',
      pillClass: 'bg-rose-500/20 border-rose-400/50 text-rose-300',
    };
  }

  const rawExp = String(appLicense.expiresAt || '').trim();

  const isLifetime =
    appLicense.isLifetime === true ||
    appLicense.isLifetime === 1 ||
    appLicense.planType === 'lifetime' ||
    rawExp === 'مدى الحياة' ||
    rawExp === '2099-12-31' ||
    rawExp.toLowerCase() === 'lifetime';

  if (isLifetime) {
    return {
      type: 'lifetime',
      badge: 'مدى الحياة',
      expiryText: 'Lifetime',
      shortLabel: 'التطبيق: مدى الحياة',
      pillClass: 'bg-amber-500/25 border-amber-400/60 text-amber-300',
    };
  }

  const expDate = rawExp || 'نشط';

  return {
    type: 'yearly',
    badge: 'سنوي',
    expiryText: expDate,
    shortLabel: `اشتراك سنوي • ينتهي: ${expDate}`,
    pillClass: 'bg-emerald-500/20 border-emerald-400/55 text-emerald-300',
  };
}

export function formatServerExpiryInfo(profile) {
  if (!profile) {
    return { label: '—', isExpired: false, isUnlimited: false };
  }

  const isM3u = profile.type === 'm3u_url' || profile.type === 'm3u_file' || (!profile.username && !profile.password);
  const hasUserInfo = Boolean(profile.userInfo && typeof profile.userInfo === 'object');
  const raw = profile?.userInfo?.exp_date ?? profile?.exp_date ?? undefined;

  if (!hasUserInfo && raw === undefined) {
    return {
      label: isM3u ? 'قائمة M3U' : 'جاري التحقق...',
      isExpired: false,
      isUnlimited: false,
    };
  }

  if (raw === null || raw === '' || String(raw).toLowerCase() === 'null' || String(raw) === '0') {
    return {
      label: 'غير محدود',
      isExpired: false,
      isUnlimited: true,
    };
  }

  const num = Number(raw);
  let dateObj = null;
  if (Number.isFinite(num) && num > 0) {
    const ms = num < 1e12 ? num * 1000 : num;
    dateObj = new Date(ms);
  } else {
    const parsed = Date.parse(String(raw));
    if (!Number.isNaN(parsed)) {
      dateObj = new Date(parsed);
    }
  }

  if (!dateObj || Number.isNaN(dateObj.getTime()) || dateObj.getFullYear() < 2015 || dateObj.getFullYear() > 2099) {
    return {
      label: String(raw),
      isExpired: false,
      isUnlimited: false,
    };
  }

  const yyyy = dateObj.getFullYear();
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const formatted = `${yyyy}-${mm}-${dd}`;
  return {
    label: formatted,
    isExpired: dateObj.getTime() < Date.now(),
    isUnlimited: false,
  };
}
