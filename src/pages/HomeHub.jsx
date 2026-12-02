/**
 * AR TV Player v8.0.0 — Flagship Cinema Smart TV Home Hub
 * src/pages/HomeHub.jsx
 *
 * - TV build (IS_TV_BUILD):
 *   * Top bar simplified to 4 large (>=75x75px) action buttons: Search, EPG, Sync, Server.
 *   * Multi-screen, OTA Update, and Favorites (Heart) excluded in TV build.
 *   * 4 Hero Flexbox Tiles (webOS 4 / Chromium 53 safe) with layered specular rim & bold typography.
 *   * Local "Continue Watching" row (last 10 items with progress bar, lazy-loaded posters).
 *   * Minimum 20px body typography & 24px headings at 1920x1080.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { formatAppLicenseInfo, formatServerExpiryInfo } from '../lib/subscriptionInfo';
import { getContinueWatchingList } from '../lib/storageStore';
import { APP_VERSION, IS_TV_BUILD } from '../config/panelConfig';
import { HomeFavoritesHeaderButton } from '@favorite-ui';
import {
  Tv,
  Film,
  Clapperboard,
  Settings,
  Search,
  LayoutGrid,
  CalendarClock,
  Info,
  RefreshCw,
  DownloadCloud,
  User,
  Sun,
  Moon,
  Play,
  Radio,
} from 'lucide-react';

export default function HomeHub({
  profile,
  appLicense,
  remoteConfig,
  lang = 'ar',
  theme = 'dark',
  onToggleTheme,
  onOpenSection,
  onOpenSettings,
  onSwitchServer,
  onRefreshAll,
  onResumeMedia,
  isRefreshing = false,
  refreshStatus = '',
  refreshProgress = 0,
  hasUpdateAvailable = false,
  onOpenUpdate,
  onOpenSearch,
}) {
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  );
  const [showInfoToast, setShowInfoToast] = useState(false);

  useEffect(() => {
    const id = setInterval(() => {
      setClockText(new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }));
    }, 15000);
    return () => clearInterval(id);
  }, []);

  const continueWatching = useMemo(
    () => getContinueWatchingList(profile?.id).slice(0, 10),
    [profile?.id]
  );

  const isAr = lang !== 'en';
  const isDark = theme !== 'light';
  const appLicInfo = formatAppLicenseInfo(appLicense);
  const serverExpInfo = formatServerExpiryInfo(profile);
  const websiteFooter = remoteConfig?.websiteFooter || 'www.ar-stream-player.com';

  const tiles = [
    {
      id: 'live',
      title: 'LIVE TV',
      subtitle: isAr ? 'البث المباشر' : 'Live Channels',
      badge: isAr ? 'بث حي' : 'LIVE',
      icon: Tv,
      gradient: 'from-sky-500 via-blue-700 to-indigo-950',
      border: 'border-sky-300/75',
      iconBg: 'bg-sky-400/25 border-sky-200/40',
      iconColor: 'text-sky-100',
    },
    {
      id: 'vod',
      title: 'VOD',
      subtitle: isAr ? 'مكتبة الأفلام' : 'Movies',
      badge: '4K / HD',
      icon: Film,
      gradient: 'from-fuchsia-500 via-purple-700 to-violet-950',
      border: 'border-fuchsia-300/75',
      iconBg: 'bg-fuchsia-400/25 border-fuchsia-200/40',
      iconColor: 'text-fuchsia-100',
    },
    {
      id: 'series',
      title: 'SERIES',
      subtitle: isAr ? 'المسلسلات والحلقات' : 'TV Shows',
      badge: isAr ? 'مواسم' : 'SEASONS',
      icon: Clapperboard,
      gradient: 'from-amber-500 via-rose-600 to-red-950',
      border: 'border-amber-300/75',
      iconBg: 'bg-amber-400/25 border-amber-200/40',
      iconColor: 'text-amber-100',
    },
    {
      id: 'settings',
      title: 'SETTINGS',
      subtitle: isAr ? 'الإعدادات والتخصيص' : 'Preferences',
      badge: `v${APP_VERSION}`,
      icon: Settings,
      gradient: 'from-emerald-500 via-teal-700 to-emerald-950',
      border: 'border-emerald-300/75',
      iconBg: 'bg-emerald-400/25 border-emerald-200/40',
      iconColor: 'text-emerald-100',
    },
  ];

  const iconBtnCls = IS_TV_BUILD
    ? isDark
      ? 'tv-focusable min-w-[82px] min-h-[75px] px-4 rounded-2xl bg-[#141a33] hover:bg-[#1e274a] border-2 border-white/15 flex flex-col items-center justify-center gap-1 text-white'
      : 'tv-focusable min-w-[82px] min-h-[75px] px-4 rounded-2xl bg-white hover:bg-orange-50 border-2 border-orange-300 flex flex-col items-center justify-center gap-1 text-slate-900'
    : isDark
    ? 'tv-focusable p-2.5 mx-0.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 transition'
    : 'tv-focusable p-2.5 mx-0.5 rounded-xl bg-white/90 hover:bg-white border border-orange-200 text-slate-800 transition';

  return (
    <div
      dir="ltr"
      style={{
        paddingTop: 'max(env(safe-area-inset-top, 0px), 12px)',
        paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 12px)',
        paddingLeft: 'max(env(safe-area-inset-left, 0px), 32px)',
        paddingRight: 'max(env(safe-area-inset-right, 0px), 32px)',
      }}
      className={`ar-page-enter h-screen w-screen flex flex-col justify-between select-none overflow-hidden relative ${
        isDark ? 'ar-crimson-bg text-white' : 'ar-light-bg text-slate-900'
      }`}
    >
      {/* Top Cinema Utility Bar */}
      <header className="relative z-10 flex items-center justify-between gap-4 border-b border-white/10 pb-3 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <img src="./logo.png" alt="AR TV" className="h-12 sm:h-14 w-auto object-contain shrink-0" />
          {profile?.name && (
            <div className={`hidden sm:flex items-center gap-2 px-4 py-2 rounded-2xl border ${isDark ? 'bg-[#121830] border-white/15 text-slate-100' : 'bg-white border-orange-200 text-slate-800'} max-w-xs`}>
              <Radio className="w-5 h-5 text-emerald-400 shrink-0" />
              <span className={`${IS_TV_BUILD ? 'text-xl' : 'text-xs'} font-black truncate`}>{profile.name}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap justify-end">
          <button
            type="button"
            onClick={() => (onOpenSearch ? onOpenSearch() : onOpenSection('vod'))}
            className={iconBtnCls}
            title={isAr ? 'بحث' : 'Search'}
          >
            <Search className={IS_TV_BUILD ? 'w-7 h-7 text-amber-300' : 'w-5 h-5'} />
            {IS_TV_BUILD && <span className="text-xl font-black leading-none">{isAr ? 'بحث' : 'Search'}</span>}
          </button>

          <HomeFavoritesHeaderButton
            onOpenFavorites={() => onOpenSection('favorites')}
            className={iconBtnCls}
          />

          {!IS_TV_BUILD && (
            <button type="button" onClick={() => onOpenSection('multiscreen')} className={iconBtnCls} title="تعدد الشاشات">
              <LayoutGrid className="w-5 h-5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenSection('epg')}
            className={iconBtnCls}
            title={isAr ? 'دليل البرامج EPG' : 'EPG Guide'}
          >
            <CalendarClock className={IS_TV_BUILD ? 'w-7 h-7 text-cyan-300' : 'w-5 h-5'} />
            {IS_TV_BUILD && <span className="text-xl font-black leading-none">EPG</span>}
          </button>

          {!IS_TV_BUILD && (
            <button type="button" onClick={() => setShowInfoToast((v) => !v)} className={iconBtnCls} title="معلومات الاشتراك">
              <Info className="w-5 h-5" />
            </button>
          )}

          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => (onRefreshAll ? onRefreshAll() : null)}
            className={iconBtnCls}
            title={isAr ? 'تحديث' : 'Sync'}
          >
            <RefreshCw className={`${IS_TV_BUILD ? 'w-7 h-7 text-emerald-300' : 'w-5 h-5'} ${isRefreshing ? 'animate-spin text-amber-400' : ''}`} />
            {IS_TV_BUILD && <span className="text-xl font-black leading-none">{isAr ? 'تحديث' : 'Sync'}</span>}
          </button>

          {!IS_TV_BUILD && (
            <button
              type="button"
              onClick={() => (onOpenUpdate ? onOpenUpdate() : onOpenSettings?.())}
              className={`tv-focusable relative px-2.5 py-2 mx-0.5 rounded-xl border transition inline-flex items-center ${
                hasUpdateAvailable
                  ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                  : isDark
                  ? 'bg-white/5 hover:bg-white/15 border-white/10 text-amber-300'
                  : 'bg-white/85 hover:bg-white border-orange-300 text-orange-600'
              }`}
              title="فحص تحديثات التطبيق"
            >
              <DownloadCloud className="w-5 h-5" />
              <span className="hidden md:inline text-xs font-black" style={{ marginLeft: '5px' }}>
                {hasUpdateAvailable ? 'تحديث متاح' : 'Update'}
              </span>
            </button>
          )}

          {!IS_TV_BUILD && (
            <button
              type="button"
              onClick={onToggleTheme}
              className={`tv-focusable p-2.5 mx-0.5 rounded-xl border transition ${
                isDark
                  ? 'bg-white/5 hover:bg-white/15 border-white/10 text-amber-300'
                  : 'bg-white/85 hover:bg-white border-orange-300 text-orange-600'
              }`}
              title={isDark ? 'الوضع النهاري' : 'الوضع المظلم'}
            >
              {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          )}

          {!IS_TV_BUILD && (
            <button type="button" onClick={onOpenSettings} className={iconBtnCls} title="الإعدادات">
              <Settings className="w-5 h-5" />
            </button>
          )}

          <button
            type="button"
            onClick={onSwitchServer}
            className={iconBtnCls}
            title={isAr ? 'السيرفر' : 'Server'}
          >
            <User className={IS_TV_BUILD ? 'w-7 h-7 text-amber-300' : 'w-5 h-5'} />
            {IS_TV_BUILD && <span className="text-xl font-black leading-none">{isAr ? 'السيرفر' : 'Server'}</span>}
          </button>

          <div className={`px-4 py-2 rounded-2xl border ${isDark ? 'bg-[#121830] border-white/15 text-amber-300' : 'bg-white border-orange-200 text-slate-900'} ${IS_TV_BUILD ? 'text-2xl' : 'text-sm'} font-black font-mono tracking-wider`}>
            {clockText}
          </div>
        </div>
      </header>

      {/* Center Cinema Stage: 4 Hero Flexbox Tiles + Local Continue Watching Row */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center gap-5 py-3 overflow-hidden">
        {(refreshStatus || refreshProgress > 0) && (
          <div dir="rtl" className={`w-full max-w-xl px-5 py-3 rounded-2xl bg-[#101528] border-2 border-amber-400/70 ${IS_TV_BUILD ? 'text-xl' : 'text-xs'} font-extrabold text-amber-200 shadow-2xl space-y-2`}>
            <div className="flex items-center justify-between">
              <span>{refreshStatus || 'جاري التحديث...'}</span>
              {refreshProgress > 0 && <span className="font-mono text-amber-400">{refreshProgress}%</span>}
            </div>
            {refreshProgress > 0 && (
              <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                <div className="h-full bg-gradient-to-r from-cyan-400 to-amber-400 transition-all duration-300" style={{ width: `${refreshProgress}%` }} />
              </div>
            )}
          </div>
        )}

        {showInfoToast && !IS_TV_BUILD && (
          <div dir="rtl" className="px-4 py-2 rounded-2xl bg-black/90 border border-amber-500/40 text-xs font-bold text-amber-200 flex flex-wrap items-center gap-3 shadow-xl">
            <span>السيرفر: <strong className="text-white">{profile?.name || 'غير محدد'}</strong></span>
            {appLicense?.macAddress && <span>MAC: <strong dir="ltr" className="font-mono text-amber-400">{appLicense.macAddress}</strong></span>}
            <span className={`px-2 py-0.5 rounded border ${appLicInfo.pillClass}`}>{appLicInfo.shortLabel}</span>
            <span>انتهاء السيرفر: <strong className={serverExpInfo.isExpired ? 'text-rose-400' : 'text-emerald-400'}>{serverExpInfo.label}</strong></span>
          </div>
        )}

        {/* 4 Main Hero Tiles — Flexbox (webOS 4 / Chromium 53 safe) */}
        <div className="w-full max-w-6xl flex flex-row items-stretch justify-between gap-4 sm:gap-6 px-2">
          {tiles.map((t, idx) => {
            const IconComp = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                data-tv-autofocus={idx === 0 ? 'true' : undefined}
                onClick={() => (t.id === 'settings' ? onOpenSettings() : onOpenSection(t.id))}
                className={`tv-focusable ar-tile-rim flex-1 min-w-0 ${continueWatching.length > 0 ? 'h-[35vh] max-h-60' : 'h-[46vh] max-h-72'} min-h-[160px] rounded-3xl border-2 ${t.border} bg-gradient-to-b ${t.gradient} p-5 flex flex-col items-center justify-between text-center`}
              >
                <span className="self-end px-3 py-1 rounded-xl bg-black/35 border border-white/20 text-white/95 font-mono text-base font-black">
                  {t.badge}
                </span>

                <div className={`w-24 h-24 rounded-3xl border ${t.iconBg} flex items-center justify-center ${t.iconColor}`}>
                  <IconComp className="w-14 h-14 stroke-[1.75]" />
                </div>

                <div>
                  <div className={`${IS_TV_BUILD ? 'text-3xl' : 'text-lg sm:text-xl'} font-black tracking-wider text-white drop-shadow`}>
                    {t.title}
                  </div>
                  <div className={`${IS_TV_BUILD ? 'text-xl' : 'text-xs'} font-bold text-white/90 mt-1`}>
                    {t.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Local Continue Watching Row (Last 10 movies/episodes) */}
        {continueWatching.length > 0 && (
          <section dir={isAr ? 'rtl' : 'ltr'} className="w-full max-w-6xl px-2 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between">
              <h2 className={`${IS_TV_BUILD ? 'text-2xl' : 'text-sm'} font-black text-amber-300`}>
                {isAr ? 'كمّل المشاهدة' : 'Continue Watching'}
              </h2>
              <span className={`${IS_TV_BUILD ? 'text-xl' : 'text-xs'} text-slate-300 font-bold`}>
                {continueWatching.length} {isAr ? 'عنصر' : 'Items'}
              </span>
            </div>
            <div className="flex flex-row items-stretch gap-4 overflow-x-auto ar-scroll pb-1">
              {continueWatching.map((entry) => {
                const it = entry.item || {};
                const thumb = it.stream_icon || it.cover || '';
                const pct = Math.min(100, Math.max(0, Number(entry.progressPercent) || 0));
                return (
                  <button
                    key={entry.mediaKey}
                    type="button"
                    onClick={() => onResumeMedia?.(it, entry.positionSec || 0)}
                    className="tv-focusable ar-surface-card shrink-0 w-72 min-h-[100px] rounded-2xl p-3.5 flex items-center gap-3.5 text-right"
                  >
                    <div className="w-16 h-16 rounded-xl bg-black/70 border border-white/15 overflow-hidden flex items-center justify-center shrink-0">
                      {thumb ? (
                        <img src={thumb} alt="" loading="lazy" className="w-full h-full object-cover" />
                      ) : (
                        <Play className="w-8 h-8 text-amber-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className={`${IS_TV_BUILD ? 'text-xl' : 'text-xs'} font-black text-white truncate`}>
                        {it.name || it.title || (isAr ? 'متابعة' : 'Resume')}
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2.5 rounded-full bg-white/15 overflow-hidden">
                          <div className="h-full bg-gradient-to-r from-amber-400 to-orange-500" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="font-mono text-base font-black text-amber-300 shrink-0">{pct}%</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Bottom Status Footer */}
      <footer className={`relative z-10 flex items-center justify-between ${IS_TV_BUILD ? 'text-xl' : 'text-xs'} font-semibold pt-2.5 border-t border-white/10 shrink-0`}>
        <div className="flex items-center gap-3 flex-wrap">
          <span dir="rtl" className={`px-3 py-1 rounded-xl border ${IS_TV_BUILD ? 'text-xl' : 'text-xs'} font-black ${appLicInfo.pillClass}`}>
            {appLicInfo.shortLabel}
          </span>
          <span dir="rtl" className={`${IS_TV_BUILD ? 'text-xl' : 'text-xs'} font-bold ${serverExpInfo.isExpired ? 'text-rose-400' : 'text-white/90'}`}>
            {isAr ? 'انتهاء السيرفر:' : 'Server Expiry:'} {serverExpInfo.label}
          </span>
          <span className={`px-3 py-1 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 font-mono ${IS_TV_BUILD ? 'text-xl' : 'text-xs'} font-black`}>
            v{APP_VERSION}
          </span>
        </div>
        <span dir="ltr" className="font-mono text-amber-300">{websiteFooter}</span>
      </footer>
    </div>
  );
}
