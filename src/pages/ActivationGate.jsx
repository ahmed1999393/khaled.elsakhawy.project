/**
 * AR TV Player v8.0.0 — Android APK Activation Gate
 * src/pages/ActivationGate.jsx
 *
 * Used strictly in Android APK builds (`npm run build`).
 * Supports activation code entry, direct device status sync, and a link to purchase on the website.
 * Paid USD subscriptions only.
 */

import React, { useState, useMemo } from 'react';
import {
  KeyRound,
  Copy,
  Check,
  ShieldCheck,
  Loader2,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
import {
  getDeviceMac,
  getPanelApiUrl,
  activateAppLicense,
  syncDeviceWithPanel,
} from '../lib/panelClient';
import { APP_VERSION, WEBSITE_URL, PRIVACY_POLICY_URL } from '../config/panelConfig';

export default function ActivationGate({
  onActivated,
  initialNotice = '',
  remoteConfig = null,
  theme = 'dark',
  lang = 'ar',
}) {
  const macAddress = useMemo(() => getDeviceMac(), []);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingMac, setIsCheckingMac] = useState(false);
  const [errorMsg, setErrorMsg] = useState(initialNotice || '');

  const isDark = theme !== 'light';
  const isAr = lang !== 'en';
  const purchaseUrl = `${WEBSITE_URL}/checkout.php`;
  const plans = Array.isArray(remoteConfig?.plans) ? remoteConfig.plans : [];

  const handleCopyMac = () => {
    try {
      navigator.clipboard?.writeText(macAddress);
    } catch {}
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleActivate = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!code.trim()) {
      setErrorMsg(isAr ? 'يرجى إدخال كود تفعيل التطبيق أولاً.' : 'Please enter your activation code first.');
      return;
    }
    setIsLoading(true);
    try {
      const result = await activateAppLicense(code, getPanelApiUrl());
      onActivated(result.license, result.config, result.branding, result.remotePlaylists, result.targetedMessage);
    } catch (err) {
      setErrorMsg(err?.message || (isAr ? 'تعذر تفعيل التطبيق، تأكد من كود التفعيل.' : 'Unable to activate. Please check your code.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleCheckDirectMac = async () => {
    setIsCheckingMac(true);
    setErrorMsg('');
    try {
      const res = await syncDeviceWithPanel();
      if (res?.activated && res?.license) {
        onActivated(res.license, res.config, res.branding, res.remotePlaylists, res.targetedMessage);
      } else {
        setErrorMsg(
          isAr
            ? 'لم يتم تفعيل هذا الجهاز بعد — اشترِ اشتراكاً من الموقع أو أدخل كود التفعيل.'
            : 'This device is not activated yet. Purchase a subscription on our website or enter an activation code.'
        );
      }
    } catch {
      setErrorMsg(isAr ? 'تعذر التحقق من حالة الجهاز، تأكد من الاتصال بالإنترنت.' : 'Unable to check device status. Check your internet connection.');
    } finally {
      setIsCheckingMac(false);
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className={`min-h-screen px-4 py-5 flex items-center justify-center ${
        isDark ? 'ar-crimson-bg text-slate-100' : 'ar-light-bg text-slate-900'
      }`}
    >
      <div
        className={`w-full max-w-2xl rounded-3xl border p-6 sm:p-8 shadow-2xl space-y-5 ${
          isDark ? 'ar-glass' : 'ar-glass-light'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <img src="./logo.png" alt="AR TV" className="w-16 h-auto drop-shadow-lg" />
            <div>
              <h1 className="text-xl font-black">AR TV Player • v{APP_VERSION}</h1>
              <p className="text-xs opacity-80">
                {isAr ? 'أدخل كود التفعيل أو اشترِ اشتراكك من الموقع الرسمي.' : 'Enter your activation code or purchase a subscription from our website.'}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-black/50 border border-amber-500/35 px-3 py-2 flex items-center gap-2">
            <span dir="ltr" className="font-mono text-xs sm:text-sm font-black text-amber-400 tracking-wider select-all">
              {macAddress}
            </span>
            <button
              type="button"
              onClick={handleCopyMac}
              className="tv-focusable p-1.5 rounded-lg bg-amber-500/20 text-amber-300 hover:bg-amber-500 hover:text-slate-950 transition"
              title={isAr ? 'نسخ معرّف الجهاز' : 'Copy Device ID'}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs font-bold text-center">
            {errorMsg}
          </div>
        )}

        {plans.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {plans.map((plan, idx) => (
              <div
                key={plan.sku || idx}
                className="p-3.5 rounded-2xl bg-black/35 border border-amber-500/30 flex items-center justify-between"
              >
                <span className="text-sm font-bold">{isAr ? (plan.nameAr || plan.name) : plan.name}</span>
                <span dir="ltr" className="font-mono text-base font-black text-amber-400">
                  ${plan.price} {plan.currency || 'USD'}
                </span>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleActivate} className="space-y-3">
          <div className="relative">
            <KeyRound className="w-4 h-4 text-amber-500 absolute top-3.5 right-3.5" />
            <input
              type="text"
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="AR-0000-0000"
              className={`w-full pr-10 pl-4 py-3 rounded-2xl border text-center text-base font-mono font-extrabold tracking-widest outline-none focus:border-amber-500 ${
                isDark ? 'bg-black/50 border-white/15 text-white' : 'bg-white border-orange-200 text-slate-900'
              }`}
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="tv-focusable w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg disabled:opacity-60 transition"
          >
            {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            <span>{isLoading ? (isAr ? 'جاري التفعيل...' : 'Activating...') : (isAr ? 'تفعيل بكود التفعيل' : 'Activate with Code')}</span>
          </button>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href={purchaseUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="tv-focusable w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition"
          >
            <ExternalLink className="w-4 h-4" />
            <span>{isAr ? 'اشتري من الموقع' : 'Buy from Website'}</span>
          </a>

          <button
            type="button"
            disabled={isCheckingMac}
            onClick={handleCheckDirectMac}
            className="tv-focusable w-full py-3 rounded-2xl bg-cyan-500/15 hover:bg-cyan-500 hover:text-slate-950 text-cyan-300 border border-cyan-500/40 font-extrabold text-xs flex items-center justify-center gap-2 transition"
          >
            <RefreshCw className={`w-4 h-4 ${isCheckingMac ? 'animate-spin' : ''}`} />
            <span>{isCheckingMac ? (isAr ? 'جاري الفحص...' : 'Checking...') : (isAr ? 'تحديث حالة التفعيل' : 'Refresh License Status')}</span>
          </button>
        </div>

        <div className="p-3 rounded-xl bg-black/25 border border-white/10 text-xs leading-relaxed opacity-85 text-center space-y-1">
          <div>
            {isAr
              ? 'إخلاء مسؤولية: التطبيق مشغّل وسائط فقط ولا يوفّر أو يستضيف أي قنوات أو محتوى.'
              : 'Disclaimer: Media player only — no channels or content provided.'}
          </div>
          <div dir="ltr" className="font-mono text-amber-300 break-all">
            {WEBSITE_URL} • {PRIVACY_POLICY_URL}
          </div>
        </div>
      </div>
    </div>
  );
}
