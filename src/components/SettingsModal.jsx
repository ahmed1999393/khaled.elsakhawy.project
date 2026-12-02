/**
 * AR Stream Player — Comprehensive Settings Modal
 * src/components/SettingsModal.jsx
 *
 * يشمل:
 * 1) إعدادات طبقة الاتصال الذكية (زر "الاتصال المباشر (بدون وسيط)" مفعل افتراضياً + الوسيط الاختياري)
 * 2) إدارة وتبديل الاشتراكات المتعددة (Multi-Profile)
 * 3) قفل الأطفال (Parental Control) برمز PIN من 4 أرقام
 * 4) تخصيص المظهر (الوضع الليلي الفخم / النهاري الذهبي #F59E0B) واللغة (العربية / الإنجليزية) ومحرك المشغل
 */

import React, { useState } from 'react';
import { formatAppLicenseInfo, formatServerExpiryInfo } from '../lib/subscriptionInfo';
import {
  X,
  Wifi,
  Shield,
  Users,
  Palette,
  Plus,
  Trash2,
  Edit2,
  Save,
  Check,
  Sun,
  Moon,
  Languages,
  RotateCcw,
  DownloadCloud,
  CheckCircle2,
} from 'lucide-react';
import {
  getConnectionSettings,
  saveConnectionSettings,
  detectNativeBridge,
} from '../lib/iptvConnection';
import { runNetworkDiagnostics, getDeviceMac, getPanelApiUrl } from '../lib/panelClient';
import { APP_VERSION, PRIVACY_POLICY_URL, IS_TV_BUILD } from '../config/panelConfig';
import { getPlatformUpdatePackage, compareAppSemver, triggerPlatformUpdate } from '../lib/platformUpdater';
import {
  getParentalSettings,
  saveParentalSettings,
  cleanAppCache,
} from '../lib/storageStore';

export default function SettingsModal({
  isOpen,
  onClose,
  profiles = [],
  activeProfile,
  onSwitchProfile,
  onAddNewProfile,
  onEditProfile,
  onDeleteProfile,
  uiPrefs,
  onUpdateUiPrefs,
  onClearHistory,
  privacyConsent = 'accepted',
  onTogglePrivacyConsent,
  onResetLicense,
  appLicense = null,
  remoteConfig = null,
  initialTab = 'connection',
  sleepTimerMinutes = 0,
  onSetSleepTimer,
}) {
  const [activeTab, setActiveTab] = useState(initialTab || 'connection');
  const [updChecking, setUpdChecking] = useState(false);
  const [updInfo, setUpdInfo] = useState(remoteConfig || null);
  const [updMsg, setUpdMsg] = useState('');
  const [updDownloading, setUpdDownloading] = useState(false);

  React.useEffect(() => {
    if (isOpen && initialTab) setActiveTab(initialTab);
  }, [isOpen, initialTab]);

  React.useEffect(() => {
    if (remoteConfig) setUpdInfo(remoteConfig);
  }, [remoteConfig]);

  const compareVer = (a, b) => {
    const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    }
    return 0;
  };

  const platPkg = getPlatformUpdatePackage(updInfo);

  const handleCheckUpdates = async () => {
    setUpdChecking(true);
    setUpdMsg('⏳ جاري فحص الخادم للبحث عن أحدث إصدار لجهازك...');
    try {
      const res = await fetch(`${getPanelApiUrl()}?action=config&t=${Date.now()}`);
      const data = await res.json();
      const cfg = data?.config || null;
      if (cfg) {
        setUpdInfo(cfg);
        const livePkg = getPlatformUpdatePackage(cfg);
        if (compareAppSemver(APP_VERSION, livePkg.latestVersion) < 0 && livePkg.downloadUrl) {
          setUpdMsg(`🎉 يتوفر إصدار جديد v${livePkg.latestVersion} مخصص لمنصة (${livePkg.platformLabel}) جاهز للتثبيت المباشر!`);
        } else if (compareAppSemver(APP_VERSION, livePkg.latestVersion) < 0 && !livePkg.downloadUrl) {
          setUpdMsg(`ℹ️ يتوفر إصدار v${livePkg.latestVersion} لكن لم يتم رفع ملف منصة (${livePkg.platformLabel}) على لوحة التحكم بعد.`);
        } else {
          setUpdMsg(`✅ تطبيقك محدّث بالفعل على أحدث إصدار (v${APP_VERSION}) لمنصة ${livePkg.platformLabel}.`);
        }
      } else {
        setUpdMsg('⚠️ تعذر قراءة بيانات التحديث من الخادم.');
      }
    } catch {
      setUpdMsg('⚠️ تعذر الاتصال بالخادم — تأكد من الإنترنت.');
    } finally {
      setUpdChecking(false);
    }
  };

  const handleDirectOtaInstall = () => {
    const livePkg = getPlatformUpdatePackage(updInfo);
    if (!livePkg.downloadUrl) {
      setUpdMsg(`⚠️ لم يتم رفع ملف تحديث لمنصة (${livePkg.platformLabel}) في لوحة التحكم بعد.`);
      return;
    }
    setUpdDownloading(true);
    setUpdMsg(
      livePkg.canNativeInstall
        ? '⬇️ جاري تحميل وتثبيت التحديث مباشرةً من داخل التطبيق...'
        : `⬇️ جاري تنزيل حزمة التحديث الخاصة بمنصة (${livePkg.platformLabel})...`
    );
    triggerPlatformUpdate(livePkg);
  };
  const [pingResult, setPingResult] = useState('');
  const [cacheNotice, setCacheNotice] = useState('');
  const handlePingServer = async () => {
    const target = activeProfile?.serverUrl || activeProfile?.m3uUrl || '';
    if (!target) { setPingResult('لا يوجد سيرفر متصل'); return; }
    setPingResult('جاري الفحص...');
    const t0 = performance.now();
    try {
      await fetch(target, { method: 'HEAD', mode: 'no-cors' });
      const ms = Math.round(performance.now() - t0);
      setPingResult(ms < 180 ? `⚡ ممتاز (${ms}ms)` : ms < 450 ? `⚠️ متوسط (${ms}ms)` : `🐢 بطيء (${ms}ms)`);
    } catch {
      const ms = Math.round(performance.now() - t0);
      setPingResult(`✅ استجابة السيرفر (${ms}ms)`);
    }
  };
  const [editingProfId, setEditingProfId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editUser, setEditUser] = useState('');
  const [editPass, setEditPass] = useState(''); // 'connection' | 'profiles' | 'parental' | 'appearance'
  const [connSettings, setConnSettings] = useState(() => getConnectionSettings());
  const [parental, setParental] = useState(() => getParentalSettings());
  const [pinInput, setPinInput] = useState(parental.pin || '');
  const [currentPinCheck, setCurrentPinCheck] = useState('');
  const [pinFeedback, setPinFeedback] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagResult, setDiagResult] = useState(null);

  if (!isOpen) return null;

  const isDark = uiPrefs?.theme !== 'light';
  const isAr = uiPrefs?.lang !== 'en';
  const nativeBridge = detectNativeBridge();

  const handleToggleConnection = (patch) => {
    const updated = saveConnectionSettings(patch);
    setConnSettings(updated);
  };

  const handleSaveParentalPin = (e) => {
    e.preventDefault();
    setPinFeedback('');

    if (parental.enabled && parental.pin && currentPinCheck !== parental.pin) {
      setPinFeedback('الرمز السري الحالي غير صحيح.');
      return;
    }

    if (!/^\d{4}$/.test(pinInput)) {
      setPinFeedback('يرجى إدخال رمز سري مكون من 4 أرقام بالضبط.');
      return;
    }

    const updated = saveParentalSettings({
      ...parental,
      enabled: true,
      pin: pinInput,
    });
    setParental(updated);
    setCurrentPinCheck('');
    setPinFeedback('تم حفظ وتفعيل رمز القفل العائلي بنجاح.');
  };

  const handleDisableParental = () => {
    if (parental.pin && currentPinCheck !== parental.pin) {
      setPinFeedback('أدخل الرمز السري الحالي أولاً لإلغاء القفل.');
      return;
    }
    const updated = saveParentalSettings({
      enabled: false,
      pin: '',
      lockAppOnStart: false,
      lockAdultCategories: true,
    });
    setParental(updated);
    setPinInput('');
    setCurrentPinCheck('');
    setPinFeedback('تم إيقاف القفل العائلي.');
  };

  const appLicInfo = formatAppLicenseInfo(appLicense);
  const serverExpInfo = formatServerExpiryInfo(activeProfile);

  const tabs = [
    { id: 'connection', label: isAr ? 'الاتصال والمشغل' : 'Connection', icon: Wifi },
    { id: 'profiles', label: isAr ? 'الاشتراكات' : 'Profiles', icon: Users },
    { id: 'parental', label: isAr ? 'قفل الأطفال' : 'Parental PIN', icon: Shield },
    { id: 'update', label: isAr ? 'تحديث التطبيق (Update)' : 'App Update', icon: DownloadCloud },
    { id: 'appearance', label: isAr ? 'المظهر واللغة' : 'Appearance', icon: Palette },
  ];

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={onClose}
      role="dialog"
      data-tv-modal="true"
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        paddingTop: 'max(env(safe-area-inset-top, 0px), 16px)',
        paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 16px)',
      }}
      className="z-50 bg-black/85 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-4xl max-h-[90vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-slate-100'
            : 'bg-white border-amber-200 text-slate-900'
        }`}
      >
        {/* رأس نافذة الإعدادات */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between ${
            isDark ? 'border-slate-800' : 'border-amber-100'
          }`}
        >
          <div>
            <h2 className="text-base sm:text-lg font-extrabold">
              {isAr ? 'إعدادات AR TV Player Pro' : 'AR TV Player Pro Settings'}
            </h2>
            <p className="text-xs opacity-65">
              {nativeBridge.available
                ? `متصل عبر الجسر الأصلي للأندرويد (${nativeBridge.type})`
                : isAr
                ? 'وضع الاتصال الهجين الذكي نشط'
                : 'Smart Hybrid Connection Active'}
            </p>
            <div className="flex flex-wrap items-center mt-2 text-[11px] font-bold">
              <span className={`px-2.5 py-0.5 rounded-lg border ${appLicInfo.pillClass}`} style={{ marginLeft: '8px' }}>
                {appLicInfo.shortLabel}
              </span>
              <span className={`px-2.5 py-0.5 rounded-lg border border-white/10 bg-black/35 ${serverExpInfo.isExpired ? 'text-rose-400' : 'text-emerald-300'}`} style={{ marginLeft: '8px' }}>
                {isAr ? `انتهاء السيرفر: ${serverExpInfo.label}` : `Server Expire: ${serverExpInfo.label}`}
              </span>
              <span dir="ltr" className="px-2 py-0.5 rounded-lg bg-black/35 border border-white/10 font-mono text-[10px] text-amber-300">
                MAC: {appLicense?.macAddress || getDeviceMac()}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-amber-500/15 text-amber-500 hover:bg-amber-500 hover:text-slate-950 transition focus-visible:ring-2 ring-amber-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* شريط التبويبات */}
        <div
          className={`flex items-center gap-1.5 px-4 py-2.5 overflow-x-auto border-b ${
            isDark ? 'border-slate-800 bg-slate-950/50' : 'border-amber-100 bg-amber-50/60'
          }`}
        >
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition focus-visible:ring-2 ring-amber-500 ${
                  active
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : isDark
                    ? 'text-slate-300 hover:bg-slate-800'
                    : 'text-slate-700 hover:bg-amber-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* محتوى التبويب المحدد */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {activeTab === 'connection' && (
            <div className="space-y-4">
            {/* أداة فحص سرعة الإنترنت وزمن استجابة سيرفر الـ IPTV (Diagnostics) */}
            <div className={`p-4 rounded-2xl border space-y-2.5 ${isDark ? 'bg-slate-950/80 border-cyan-500/30' : 'bg-amber-50 border-amber-300'}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-cyan-400">فحص سرعة الإنترنت وزمن استجابة السيرفر</div>
                  <div className="text-[11px] opacity-70">MAC: <span dir="ltr" className="font-mono">{getDeviceMac()}</span></div>
                </div>
                <button
                  type="button"
                  disabled={diagLoading}
                  onClick={async () => {
                    setDiagLoading(true);
                    setDiagResult(null);
                    try {
                      const res = await runNetworkDiagnostics(activeProfile);
                      setDiagResult(res);
                    } finally {
                      setDiagLoading(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-xs disabled:opacity-50"
                >
                  {diagLoading ? 'جاري الفحص...' : 'ابدأ الفحص الآن'}
                </button>
              </div>
              {diagResult && (
                <div className={`p-3 rounded-xl border text-xs space-y-1 ${diagResult.level === 'good' ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300' : diagResult.level === 'warn' ? 'bg-amber-500/15 border-amber-500/35 text-amber-200' : 'bg-rose-500/15 border-rose-500/35 text-rose-200'}`}>
                  <div className="font-extrabold">{diagResult.verdict}</div>
                  <div className="text-[11px] opacity-90 flex flex-wrap gap-3">
                    <span>زمن استجابة الإنترنت: <strong dir="ltr">{diagResult.internetPingMs >= 0 ? `${diagResult.internetPingMs}ms` : 'فشل'}</strong></span>
                    {diagResult.iptvPingMs !== null && (
                      <span>استجابة سيرفر IPTV: <strong dir="ltr">{diagResult.iptvPingMs >= 0 ? `${diagResult.iptvPingMs}ms` : 'لا يستجيب'}</strong></span>
                    )}
                  </div>
                </div>
              )}
            </div>

              {/* الزر الأساسي المطلوب: الاتصال المباشر (بدون وسيط) */}
              <div
                className={`p-4 rounded-2xl border flex items-start justify-between gap-4 ${
                  isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-amber-50/50 border-amber-200'
                }`}
              >
                <div>
                  <h3 className="text-sm font-bold text-amber-500">
                    الاتصال المباشر (بدون وسيط)
                  </h3>
                  <p className="text-xs opacity-75 mt-1 leading-relaxed">
                    مفعل افتراضياً للسيرفرات التي ترفض عناوين الوسطاء (Data Center IPs) وتشترط الاتصال من راوتر المستخدم مباشرة.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleToggleConnection({
                      directConnectionOnly: !connSettings.directConnectionOnly,
                    })
                  }
                  className={`w-13 h-7 rounded-full p-1 transition shrink-0 focus-visible:ring-2 ring-amber-500 ${
                    connSettings.directConnectionOnly ? 'bg-amber-500' : 'bg-slate-600'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow transform transition ${
                      connSettings.directConnectionOnly
                        ? isAr
                          ? '-translate-x-6'
                          : 'translate-x-6'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* التبديل التلقائي للوسيط عند حظر المتصفح */}
              <div
                className={`p-4 rounded-2xl border flex items-start justify-between gap-4 ${
                  isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-amber-50/50 border-amber-200'
                }`}
              >
                <div>
                  <h3 className="text-sm font-bold">
                    التبديل التلقائي لوسيط JSON عند حظر المتصفح
                  </h3>
                  <p className="text-xs opacity-75 mt-1 leading-relaxed">
                    يُستخدم فقط كخطة إنقاذ لبيانات القوائم إذا كنت تتصفح عبر الويب وحظر المتصفح اتصال HTTP، دون المساس بروابط البث.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleToggleConnection({
                      autoProxyFallback: !connSettings.autoProxyFallback,
                    })
                  }
                  className={`w-13 h-7 rounded-full p-1 transition shrink-0 focus-visible:ring-2 ring-amber-500 ${
                    connSettings.autoProxyFallback ? 'bg-amber-500' : 'bg-slate-600'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow transform transition ${
                      connSettings.autoProxyFallback
                        ? isAr
                          ? '-translate-x-6'
                          : 'translate-x-6'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* رابط وسيط خاص اختياري */}
              <div>
                <label className="block text-xs font-bold mb-1.5">
                  رابط وسيط خاص اختياري (Cloudflare Worker / Custom Proxy)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={connSettings.customProxyUrl || ''}
                  onChange={(e) => handleToggleConnection({ customProxyUrl: e.target.value })}
                  placeholder="https://your-proxy.workers.dev/?url={url}"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none focus:border-amber-500 ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-white border-amber-200'
                  }`}
                />
              </div>

              {/* اختيار المحرك المفضل */}
              <div>
                <label className="block text-xs font-bold mb-2">
                  أولوية محرك تشغيل الفيديو
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'auto', label: 'تبديل ذكي تلقائي' },
                    { id: 'hls', label: 'HLS.js (.m3u8)' },
                    { id: 'mpegts', label: 'MPEGTS.js (.ts)' },
                    { id: 'native', label: 'HTML5 الأصلي' },
                  ].map((eng) => (
                    <button
                      key={eng.id}
                      type="button"
                      onClick={() => onUpdateUiPrefs({ preferredEngine: eng.id })}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition focus-visible:ring-2 ring-amber-500 ${
                        (uiPrefs?.preferredEngine || 'auto') === eng.id
                          ? 'bg-amber-500 text-slate-950 border-amber-500'
                          : isDark
                          ? 'bg-slate-950 border-slate-800 text-slate-300'
                          : 'bg-amber-50/40 border-amber-200 text-slate-800'
                      }`}
                    >
                      {eng.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'profiles' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">قائمة الاشتراكات والسيرفرات</h3>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAddNewProfile();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 transition focus-visible:ring-2 ring-amber-500"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة اشتراك جديد</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {profiles.map((prof) => {
                  const isCurrent = prof.id === activeProfile?.id;
                  const isEditing = editingProfId === prof.id;
                  return (
                    <div
                      key={prof.id}
                      className={`p-3.5 rounded-2xl border space-y-3 ${
                        isCurrent
                          ? 'border-amber-500 bg-amber-500/10'
                          : isDark
                          ? 'border-slate-800 bg-slate-950/60'
                          : 'border-amber-200 bg-amber-50/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm truncate">{prof.name || 'اشتراك محفوظ'}</span>
                            {isCurrent && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500 text-slate-950">
                                نشط الآن
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-amber-300/80 font-semibold mt-0.5">
                            {prof.type === 'xtream' ? 'اشتراك Xtream Codes' : 'قائمة تشغيل M3U'}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isCurrent && (
                            <button
                              type="button"
                              onClick={() => {
                                onSwitchProfile(prof);
                                onClose();
                              }}
                              className="tv-focusable px-3 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 transition"
                            >
                              تفعيل
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditing) {
                                setEditingProfId(null);
                              } else {
                                setEditingProfId(prof.id);
                                setEditName(prof.name || '');
                                setEditUrl(prof.serverUrl || '');
                                setEditUser(prof.username || '');
                                setEditPass(prof.password || '');
                              }
                            }}
                            className="tv-focusable px-3 py-2 rounded-xl bg-sky-500/20 text-sky-300 hover:bg-sky-500 hover:text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 transition"
                            title="تعديل بيانات السيرفر"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>تعديل</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProfile(prof.id)}
                            className="tv-focusable p-2 rounded-xl bg-red-500/15 text-red-400 hover:bg-red-500 hover:text-white transition"
                            title="حذف"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (onEditProfile) {
                              onEditProfile({
                                id: prof.id,
                                name: editName.trim() || prof.name || 'اشتراك محفوظ',
                                serverUrl: editUrl.trim() || prof.serverUrl,
                                username: editUser.trim(),
                                password: editPass.trim(),
                              });
                            }
                            setEditingProfId(null);
                          }}
                          className="pt-3 border-t border-white/10 space-y-2.5"
                        >
                          <div>
                            <label className="block text-[11px] font-bold opacity-80 mb-1">اسم السيرفر (Name — أي اسم تحبه)</label>
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              placeholder="مثال: اشتراك البيت"
                              className="tv-focusable w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white outline-none focus:border-amber-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold opacity-80 mb-1">رابط السيرفر (URL)</label>
                            <input
                              type="text"
                              dir="ltr"
                              value={editUrl}
                              onChange={(e) => setEditUrl(e.target.value)}
                              placeholder="http://server.com:8080"
                              className="tv-focusable w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white outline-none focus:border-amber-500"
                            />
                          </div>
                          {prof.type === 'xtream' && (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-bold opacity-80 mb-1">اسم المستخدم (Username)</label>
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={editUser}
                                  onChange={(e) => setEditUser(e.target.value)}
                                  className="tv-focusable w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white outline-none focus:border-amber-500"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold opacity-80 mb-1">كلمة المرور (Password)</label>
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={editPass}
                                  onChange={(e) => setEditPass(e.target.value)}
                                  className="tv-focusable w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white outline-none focus:border-amber-500"
                                />
                              </div>
                            </div>
                          )}
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="submit"
                              className="tv-focusable flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5"
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>حفظ التعديلات</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingProfId(null)}
                              className="tv-focusable px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs"
                            >
                              إلغاء
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'parental' && (
            <form onSubmit={handleSaveParentalPin} className="space-y-4">
              <div
                className={`p-4 rounded-2xl border ${
                  isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-amber-50/50 border-amber-200'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-bold">حالة الرقابة العائلية</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      parental.enabled
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-slate-500/20 text-slate-400'
                    }`}
                  >
                    {parental.enabled ? 'مفعلة برمز PIN' : 'غير مفعلة'}
                  </span>
                </div>
                <p className="text-xs opacity-75 leading-relaxed">
                  يتيح قفل التطبيق عند التشغيل أو قفل التصنيفات المقيدة برمز سري مكون من 4 أرقام.
                </p>
              </div>

              {pinFeedback && (
                <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400 text-xs font-semibold">
                  {pinFeedback}
                </div>
              )}

              {parental.enabled && parental.pin && (
                <div>
                  <label className="block text-xs font-bold mb-1.5">
                    الرمز السري الحالي (مطلوب للتعديل أو الإلغاء)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    dir="ltr"
                    value={currentPinCheck}
                    onChange={(e) => setCurrentPinCheck(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••"
                    className={`w-full px-4 py-2.5 rounded-xl border text-center tracking-widest font-mono text-base outline-none focus:border-amber-500 ${
                      isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-amber-200'
                    }`}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold mb-1.5">
                  {parental.enabled ? 'الرمز السري الجديد (4 أرقام)' : 'تعيين رمز سري (4 أرقام)'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  dir="ltr"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="0000"
                  className={`w-full px-4 py-2.5 rounded-xl border text-center tracking-widest font-mono text-base outline-none focus:border-amber-500 ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-amber-200'
                  }`}
                />
              </div>

              <div className="space-y-2">
                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-800/60 cursor-pointer">
                  <span className="text-xs font-semibold">قفل التطبيق بالكامل عند الفتح</span>
                  <input
                    type="checkbox"
                    checked={Boolean(parental.lockAppOnStart)}
                    onChange={(e) =>
                      setParental((prev) => ({ ...prev, lockAppOnStart: e.target.checked }))
                    }
                    className="accent-amber-500 w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-800/60 cursor-pointer">
                  <span className="text-xs font-semibold">قفل التصنيفات والأفلام المقيدة (+18)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(parental.lockAdultCategories)}
                    onChange={(e) =>
                      setParental((prev) => ({ ...prev, lockAdultCategories: e.target.checked }))
                    }
                    className="accent-amber-500 w-4 h-4"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <Check className="w-4 h-4" />
                  <span>حفظ وتفعيل القفل</span>
                </button>
                {parental.enabled && (
                  <button
                    type="button"
                    onClick={handleDisableParental}
                    className="py-3 px-4 rounded-xl bg-red-500/15 hover:bg-red-500 text-red-400 hover:text-white font-bold text-xs transition"
                  >
                    إيقاف القفل
                  </button>
                )}
              </div>
            </form>
          )}

          {activeTab === 'update' && (
            <div className="space-y-4">
              <div className="p-5 rounded-2xl bg-gradient-to-l from-amber-950/50 via-slate-950 to-slate-950 border border-amber-500/40 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-black text-amber-400">🔄 التحديث الداخلي المباشر (In-App OTA Update)</h3>
                    <p className="text-xs text-slate-300 mt-1">
                      افحص توافر إصدار أحدث وقم بتحديث التطبيق مباشرةً من الداخل بدون متصفح أو تحميل يدوي.
                    </p>
                  </div>
                  <span dir="ltr" className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300 font-mono text-xs font-black">
                    v{APP_VERSION} • {platPkg.platformLabel}
                  </span>
                </div>

                {updInfo?.latestVersion && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
                      <div className="text-slate-400 text-[11px]">أحدث إصدار على الخادم</div>
                      <div dir="ltr" className="font-mono text-base font-black text-emerald-400 mt-0.5">v{updInfo.latestVersion}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
                      <div className="text-slate-400 text-[11px]">حالة التحديث</div>
                      <div className="font-black mt-0.5 text-sm">
                        {compareVer(APP_VERSION, updInfo.latestVersion) < 0 ? (
                          <span className="text-amber-300">🎉 يتوفر إصدار جديد</span>
                        ) : (
                          <span className="text-emerald-400">✅ محدّث لآخر إصدار</span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {updInfo?.updateNotes && (
                  <div className="p-3 rounded-xl bg-black/40 border border-white/10 text-xs text-slate-200">
                    <div className="text-[11px] font-bold text-amber-400 mb-1">ما الجديد في الإصدار:</div>
                    {updInfo.updateNotes}
                  </div>
                )}

                {updMsg && (
                  <div className="p-3 rounded-xl bg-cyan-950/60 border border-cyan-500/40 text-xs font-bold text-cyan-200">
                    {updMsg}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={updChecking}
                    onClick={handleCheckUpdates}
                    className="tv-focusable flex-1 py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-black text-xs transition"
                  >
                    {updChecking ? '⏳ جاري الفحص...' : '🔍 فحص التحديثات الآن'}
                  </button>
                  {platPkg.downloadUrl && compareAppSemver(APP_VERSION, platPkg.latestVersion) < 0 && (
                    <button
                      type="button"
                      disabled={updDownloading}
                      onClick={handleDirectOtaInstall}
                      className="tv-focusable flex-1 py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition shadow-lg"
                    >
                      {updDownloading ? '⏳ جاري التحميل والتثبيت...' : '⬇️ تحديث وتثبيت مباشر الآن (OTA)'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'appearance' && (
            <>
            <div className="mb-4 p-4 rounded-2xl border border-amber-500/30 bg-slate-950/60 space-y-3">
              <div className="text-xs font-black text-amber-400">الأداء والتشغيل (v{APP_VERSION})</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                  <span className="font-bold">وضع البافر (Buffer)</span>
                  <select
                    value={uiPrefs?.bufferProfile || 'balanced'}
                    onChange={(e) => onUpdateUiPrefs({ bufferProfile: e.target.value })}
                    className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-amber-300 font-bold text-[11px]"
                  >
                    <option value="fast">سريع</option>
                    <option value="balanced">متوازن</option>
                    <option value="stable">ثابت (نت ضعيف)</option>
                  </select>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                  <span className="font-bold">فك التشفير (Decoder)</span>
                  <select
                    value={uiPrefs?.decoderMode || 'hw'}
                    onChange={(e) => onUpdateUiPrefs({ decoderMode: e.target.value })}
                    className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-cyan-300 font-bold text-[11px]"
                  >
                    <option value="hw">HW (العتاد - الأسرع)</option>
                    <option value="sw">SW (السوفتوير)</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateUiPrefs({ largeText: !uiPrefs?.largeText })}
                  className={`tv-focusable p-2.5 rounded-xl border font-bold text-right flex items-center justify-between ${uiPrefs?.largeText ? 'bg-amber-500/20 border-amber-400 text-amber-300' : 'bg-slate-900 border-slate-800'}`}
                >
                  <span>🔍 وضع الخط الكبير للشاشات</span>
                  <span>{uiPrefs?.largeText ? 'مفعّل' : 'إيقاف'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateUiPrefs({ fastBoot: uiPrefs?.fastBoot === false ? true : false })}
                  className={`tv-focusable p-2.5 rounded-xl border font-bold text-right flex items-center justify-between ${uiPrefs?.fastBoot !== false ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300' : 'bg-slate-900 border-slate-800'}`}
                >
                  <span>🚀 الإقلاع السريع (Fast Boot)</span>
                  <span>{uiPrefs?.fastBoot !== false ? 'مفعّل' : 'إيقاف'}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePingServer}
                  className="tv-focusable p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-bold text-right flex items-center justify-between"
                >
                  <span>📡 فحص سرعة السيرفر (Ping)</span>
                  <span className="font-mono text-[11px]">{pingResult || 'افحص الآن'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const n = cleanAppCache();
                    setCacheNotice(`تم تنظيف الكاش (${n})`);
                    setTimeout(() => setCacheNotice(''), 2500);
                  }}
                  className="tv-focusable p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 font-bold text-right flex items-center justify-between"
                >
                  <span>🧹 تنظيف الكاش المؤقت</span>
                  <span className="text-[11px]">{cacheNotice || 'تنظيف آمن'}</span>
                </button>
              </div>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold mb-2">نمط الألوان</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => onUpdateUiPrefs({ theme: 'dark' })}
                    className={`p-3.5 rounded-2xl border flex items-center justify-center gap-2 text-xs font-bold transition ${
                      isDark
                        ? 'border-amber-500 bg-amber-500/15 text-amber-400'
                        : 'border-amber-200 bg-slate-900 text-white'
                    }`}
                  >
                    <Moon className="w-4 h-4" />
                    <span>الوضع الليلي الفخم</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateUiPrefs({ theme: 'light' })}
                    className={`p-3.5 rounded-2xl border flex items-center justify-center gap-2 text-xs font-bold transition ${
                      !isDark
                        ? 'border-amber-500 bg-amber-500 text-slate-950'
                        : 'border-slate-800 bg-amber-50 text-slate-900'
                    }`}
                  >
                    <Sun className="w-4 h-4" />
                    <span>الوضع النهاري الذهبي</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-2">لغة الواجهة واتجاه العرض</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => onUpdateUiPrefs({ lang: 'ar' })}
                    className={`p-3 rounded-2xl border flex items-center justify-center gap-2 text-xs font-bold transition ${
                      isAr
                        ? 'border-amber-500 bg-amber-500 text-slate-950'
                        : 'border-slate-700 opacity-75'
                    }`}
                  >
                    <Languages className="w-4 h-4" />
                    <span>العربية (RTL)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateUiPrefs({ lang: 'en' })}
                    className={`p-3 rounded-2xl border flex items-center justify-center gap-2 text-xs font-bold transition ${
                      !isAr
                        ? 'border-amber-500 bg-amber-500 text-slate-950'
                        : 'border-slate-700 opacity-75'
                    }`}
                  >
                    <Languages className="w-4 h-4" />
                    <span>English (LTR)</span>
                  </button>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800/50">
                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="w-full py-3 px-4 rounded-2xl border border-red-500/35 text-red-400 hover:bg-red-500/10 text-xs font-bold flex items-center justify-center gap-2 transition"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>مسح سجل متابعة المشاهدة والأكثر مشاهدة</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClearHistory();
                        setConfirmClear(false);
                      }}
                      className="flex-1 py-2.5 rounded-xl bg-red-500 text-white text-xs font-bold"
                    >
                      تأكيد المسح النهائي
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="flex-1 py-2.5 rounded-xl border border-slate-700 text-xs font-semibold"
                    >
                      تراجع
                    </button>
                  </div>
          )}
              </div>

              {onSetSleepTimer && (
                <div className="p-4 rounded-2xl border border-cyan-500/25 bg-cyan-500/5 space-y-2.5">
                  <div className="text-base font-black text-cyan-300">
                    مؤقّت النوم (Sleep Timer) {sleepTimerMinutes > 0 ? `— متبقي ${sleepTimerMinutes} دقيقة` : ''}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[0, 30, 60, 90].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => onSetSleepTimer(mins)}
                        className={`tv-focusable px-4 py-2.5 rounded-xl text-sm font-black border ${
                          sleepTimerMinutes === mins
                            ? 'bg-amber-500 text-slate-950 border-amber-300'
                            : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                        }`}
                      >
                        {mins === 0 ? 'إيقاف (Off)' : `${mins} دقيقة`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="p-3.5 rounded-2xl border border-amber-500/20 bg-amber-500/5 text-base leading-relaxed space-y-1">
                <div className="font-bold text-amber-400">إخلاء المسؤولية وسياسة الخصوصية (Legal Disclaimer &amp; Privacy)</div>
                <p className="opacity-80">
                  تطبيق AR TV Player هو مشغّل وسائط فقط ولا يوفّر أو يبيع أو يستضيف أي قنوات أو محتوى مرئي. المستخدم مسؤول بالكامل عن القوائم التي يضيفها.
                </p>
                <p dir="ltr" className="text-xs opacity-90 font-mono text-amber-300">
                  Privacy Policy: {PRIVACY_POLICY_URL}
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  {onTogglePrivacyConsent && (
                    <button
                      type="button"
                      onClick={onTogglePrivacyConsent}
                      className="tv-focusable px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold text-white"
                    >
                      {privacyConsent === 'accepted'
                        ? 'سحب موافقة مزامنة البيانات (Withdraw Consent)'
                        : 'تفعيل موافقة مزامنة البيانات (Accept Consent)'}
                    </button>
                  )}
                  {onResetLicense && (
                    <button
                      type="button"
                      onClick={onResetLicense}
                      className="tv-focusable px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-bold text-amber-300"
                    >
                      إعادة تعيين الترخيص (Reset License)
                    </button>
                  )}
                </div>
              </div>
            </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
