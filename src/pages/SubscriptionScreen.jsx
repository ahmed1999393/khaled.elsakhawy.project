/**
 * AR TV Player v8.0.0 — Smart TV Paid Subscription Screen (LG webOS & Samsung Tizen)
 * src/pages/SubscriptionScreen.jsx
 *
 * - Paid application only: in-app Paymentwall checkout and reviewer code activation.
 * - Single source of truth for prices: loaded dynamically from admin-panel/api.php?action=config.
 * - Paymentwall Hosted Checkout opens inside an iframe with hashed device UID and server SKU.
 * - Entitlement is verified strictly server-side via syncDeviceWithPanel() on return and launch.
 * - Reviewer activation code input supported for store QA reviewers.
 * - Minimum 20px typography at 1920x1080 with full 4-way D-Pad + OK + Back navigation.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { KeyRound, ShieldCheck, Loader2, RefreshCw, Tv, CreditCard, X } from 'lucide-react';
import {
  getDeviceMac,
  getHashedDeviceUid,
  activateAppLicense,
  syncDeviceWithPanel,
  fetchRemoteConfig,
} from '../lib/panelClient';
import { APP_VERSION, PRIVACY_POLICY_URL, WEBSITE_URL } from '../config/panelConfig';

export default function SubscriptionScreen({
  onActivated,
  initialNotice = '',
  remoteConfig: initialRemoteConfig = null,
  theme = 'dark',
  lang = 'en',
}) {
  const macAddress = useMemo(() => getDeviceMac(), []);
  const [hashedUid, setHashedUid] = useState('');
  const [config, setConfig] = useState(initialRemoteConfig);
  const [isLoadingConfig, setIsLoadingConfig] = useState(!initialRemoteConfig);
  const [code, setCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [statusMsg, setStatusMsg] = useState(initialNotice || '');
  const [checkoutPlan, setCheckoutPlan] = useState(null);

  const isAr = lang === 'ar';
  const isDark = theme !== 'light';

  useEffect(() => {
    let active = true;
    getHashedDeviceUid(macAddress).then((uid) => {
      if (active) setHashedUid(uid);
    });
    return () => { active = false; };
  }, [macAddress]);

  useEffect(() => {
    if (initialRemoteConfig) {
      setConfig(initialRemoteConfig);
      setIsLoadingConfig(false);
      return;
    }
    let active = true;
    setIsLoadingConfig(true);
    fetchRemoteConfig()
      .then((cfg) => {
        if (active && cfg) setConfig(cfg);
      })
      .finally(() => {
        if (active) setIsLoadingConfig(false);
      });
    return () => { active = false; };
  }, [initialRemoteConfig]);

  const plans = Array.isArray(config?.plans) ? config.plans : [];
  const pwKey = String(config?.paymentwallProjectKey || '').trim();
  const pwWidget = String(config?.paymentwallWidgetCode || 'p1_1').trim();
  const pwReady = Boolean(pwKey && hashedUid);

  const buildPaymentwallUrl = (plan) => {
    if (!pwReady || !plan) return '';
    const params = new URLSearchParams({
      key: pwKey,
      uid: hashedUid,
      widget: pwWidget,
      amount: String(plan.price),
      currencyCode: String(plan.currency || 'USD'),
      ag_name: String(plan.name || 'AR TV Player Subscription'),
      ag_external_id: String(plan.sku || ''),
      ag_type: 'fixed',
    });
    return `https://api.paymentwall.com/api/subscription/?${params.toString()}`;
  };

  const handleCheckStatus = async () => {
    setIsCheckingStatus(true);
    setStatusMsg('');
    try {
      const res = await syncDeviceWithPanel();
      if (res?.config) setConfig(res.config);
      if (res?.activated && res?.license) {
        setCheckoutPlan(null);
        onActivated?.(res.license, res.config, res.branding, res.remotePlaylists, res.targetedMessage);
      } else {
        setStatusMsg(
          isAr
            ? 'لم يتم تأكيد الاشتراك بعد على الخادم. أكمل الدفع أو أدخل كود التفعيل ثم اضغط تحديث.'
            : 'No active subscription found on server yet. Complete checkout or enter an activation code, then refresh.'
        );
      }
    } catch {
      setStatusMsg(
        isAr
          ? 'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت.'
          : 'Unable to reach verification server. Please check your network.'
      );
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const handleCloseCheckout = async () => {
    setCheckoutPlan(null);
    await handleCheckStatus();
  };

  const handleActivate = async (e) => {
    e?.preventDefault?.();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      setStatusMsg(isAr ? 'يرجى إدخال كود التفعيل أولاً.' : 'Please enter your activation code first.');
      return;
    }
    setIsLoading(true);
    setStatusMsg('');
    try {
      const result = await activateAppLicense(cleaned);
      onActivated?.(result.license, result.config, result.branding, result.remotePlaylists, result.targetedMessage);
    } catch (err) {
      setStatusMsg(err?.message || (isAr ? 'تعذر التحقق من كود التفعيل.' : 'Could not verify the activation code.'));
    } finally {
      setIsLoading(false);
    }
  };

  if (checkoutPlan) {
    const checkoutUrl = buildPaymentwallUrl(checkoutPlan);
    return (
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        role="dialog"
        data-tv-modal="true"
        className="min-h-screen w-full bg-[#070914] text-white flex flex-col p-6 gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 pb-4">
          <div className="text-2xl font-black text-amber-400">
            {isAr
              ? `إتمام الاشتراك — ${checkoutPlan.nameAr || checkoutPlan.name}`
              : `Subscription Checkout — ${checkoutPlan.name}`}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              data-tv-autofocus="true"
              onClick={handleCheckStatus}
              disabled={isCheckingStatus}
              className="tv-focusable px-6 py-3 rounded-2xl bg-emerald-500 text-slate-950 font-black text-xl flex items-center gap-2 focus:ring-4 focus:ring-white"
            >
              {isCheckingStatus ? <Loader2 className="w-6 h-6 animate-spin" /> : <ShieldCheck className="w-6 h-6" />}
              <span>{isAr ? 'تأكيد الدفع وتفعيل' : 'Verify Payment & Activate'}</span>
            </button>
            <button
              type="button"
              onClick={handleCloseCheckout}
              className="tv-focusable px-6 py-3 rounded-2xl bg-white/10 border-2 border-white/25 text-white font-bold text-xl flex items-center gap-2 focus:ring-4 focus:ring-amber-400"
            >
              <X className="w-6 h-6" />
              <span>{isAr ? 'رجوع' : 'Back'}</span>
            </button>
          </div>
        </div>

        {checkoutUrl ? (
          <iframe
            title="Paymentwall Secure Checkout"
            src={checkoutUrl}
            className="flex-1 w-full min-h-[75vh] rounded-2xl border-2 border-white/15 bg-white"
          />
        ) : (
          <div className="flex-1 flex items-center justify-center p-8 rounded-2xl bg-black/50 border border-amber-400/30 text-2xl text-amber-200 text-center">
            {isAr
              ? 'بوابة Paymentwall غير مفعّلة بعد على الخادم. استخدم كود المراجع أو تواصل مع الدعم.'
              : 'Paymentwall checkout is not configured on the server yet. Use a reviewer activation code to proceed.'}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className={`min-h-screen w-full flex items-center justify-center p-8 ${
        isDark ? 'bg-[#070914] text-white' : 'bg-slate-100 text-slate-900'
      }`}
    >
      <div
        className={`w-full max-w-5xl rounded-3xl border-2 p-8 sm:p-10 shadow-2xl space-y-6 ${
          isDark ? 'bg-[#101528]/95 border-white/15' : 'bg-white border-slate-300'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
              <Tv className="w-9 h-9 text-amber-400" />
            </div>
            <div>
              <h1 className="text-3xl font-black tracking-tight">AR TV Player</h1>
              <p className="text-xl text-slate-300">
                {isAr ? `الاشتراك المدفوع — الإصدار ${APP_VERSION}` : `Paid Subscription — v${APP_VERSION}`}
              </p>
            </div>
          </div>
          <div className="text-right">
            <div className="text-xl text-slate-400">{isAr ? 'معرّف الجهاز' : 'Device ID'}</div>
            <div dir="ltr" className="text-2xl font-mono font-black text-amber-400 tracking-wider">
              {macAddress}
            </div>
          </div>
        </div>

        {statusMsg && (
          <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xl font-bold text-center">
            {statusMsg}
          </div>
        )}

        {/* Subscription Plans fetched strictly from panel config (USD) */}
        <div className="space-y-4">
          <div className="text-2xl font-black text-amber-300">
            {isAr ? 'اختر باقة الاشتراك:' : 'Choose Your Subscription Plan:'}
          </div>

          {isLoadingConfig ? (
            <div className="p-6 rounded-2xl bg-black/40 border border-white/10 flex items-center justify-center gap-3 text-xl text-amber-300 font-bold">
              <Loader2 className="w-7 h-7 animate-spin" />
              <span>{isAr ? 'جاري تحميل باقات الاشتراك...' : 'Loading subscription plans...'}</span>
            </div>
          ) : plans.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {plans.map((plan, idx) => (
                <button
                  key={plan.sku || idx}
                  type="button"
                  data-tv-autofocus={idx === 0 ? 'true' : undefined}
                  onClick={() => {
                    if (!pwReady) {
                      setStatusMsg(
                        isAr
                          ? 'بوابة الدفع Paymentwall غير مهيأة حالياً على الخادم.'
                          : 'Paymentwall gateway is not yet configured on the server.'
                      );
                      return;
                    }
                    setCheckoutPlan(plan);
                  }}
                  className="tv-focusable p-6 rounded-2xl bg-amber-500/15 hover:bg-amber-500 hover:text-slate-950 border-2 border-amber-400/60 text-left space-y-2 outline-none focus:ring-4 focus:ring-white transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-2xl font-black">
                      {isAr ? (plan.nameAr || plan.name) : plan.name}
                    </span>
                    <CreditCard className="w-7 h-7 shrink-0" />
                  </div>
                  <div dir="ltr" className="text-3xl font-mono font-black text-amber-300">
                    ${plan.price} {plan.currency || 'USD'}
                  </div>
                  <div className="text-xl font-bold pt-1">
                    {isAr ? 'اشترك الآن' : 'Subscribe Now'}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="p-5 rounded-2xl bg-black/40 border border-white/15 text-xl text-slate-200">
              {isAr
                ? 'تعذر تحميل الأسعار من الخادم حالياً. اضغط «تحديث حالة الاشتراك» أو أدخل كود التفعيل.'
                : 'Unable to load pricing from server right now. Press Refresh Status or enter an activation code.'}
            </div>
          )}
        </div>

        {/* Reviewer / Activation Code Section */}
        <form onSubmit={handleActivate} className="space-y-4 pt-2 border-t border-white/10">
          <label htmlFor="ar-tv-code-input" className="block text-xl font-bold text-slate-200">
            {isAr
              ? 'كود التفعيل أو كود المراجع (اضغط OK لفتح لوحة المفاتيح):'
              : 'Activation / Reviewer Code (Press OK to open virtual keyboard):'}
          </label>
          <div className="relative">
            <KeyRound className="w-6 h-6 text-amber-400 absolute top-1/2 -translate-y-1/2 left-4 pointer-events-none" />
            <input
              id="ar-tv-code-input"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="AR-0000-0000"
              dir="ltr"
              autoComplete="off"
              className={`tv-focusable w-full pl-14 pr-5 py-4 rounded-2xl border-2 text-2xl font-mono font-black tracking-widest outline-none focus:border-amber-400 focus:ring-4 focus:ring-amber-400/40 ${
                isDark ? 'bg-black/60 border-white/20 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <button
              type="submit"
              disabled={isLoading || isCheckingStatus}
              className="tv-focusable py-4 px-6 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xl flex items-center justify-center gap-3 outline-none focus:ring-4 focus:ring-white disabled:opacity-60 transition"
            >
              {isLoading ? <Loader2 className="w-6 h-6 animate-spin" /> : <ShieldCheck className="w-6 h-6" />}
              <span>{isLoading ? (isAr ? 'جاري التحقق...' : 'Verifying...') : (isAr ? 'تفعيل بالكود' : 'Activate Code')}</span>
            </button>

            <button
              type="button"
              onClick={handleCheckStatus}
              disabled={isLoading || isCheckingStatus}
              className="tv-focusable py-4 px-6 rounded-2xl bg-cyan-500/20 hover:bg-cyan-500 hover:text-slate-950 text-cyan-200 border-2 border-cyan-400/50 font-black text-xl flex items-center justify-center gap-3 outline-none focus:ring-4 focus:ring-amber-400 disabled:opacity-60 transition"
            >
              <RefreshCw className={`w-6 h-6 ${isCheckingStatus ? 'animate-spin' : ''}`} />
              <span>{isCheckingStatus ? (isAr ? 'جاري الفحص...' : 'Checking...') : (isAr ? 'تحديث حالة الاشتراك' : 'Refresh Subscription Status')}</span>
            </button>
          </div>
        </form>

        <div className="p-5 rounded-2xl bg-black/35 border border-white/10 text-xl leading-relaxed text-slate-300 space-y-2">
          <p>
            {isAr
              ? 'تطبيق AR TV Player هو مشغّل وسائط فقط ولا يوفّر أو يستضيف أي قنوات أو محتوى. سياسة الخصوصية:'
              : 'AR TV Player is strictly a media player and does not provide or host any channels or content. Privacy Policy:'}
          </p>
          <div dir="ltr" className="font-mono text-amber-300 text-xl break-all">
            {WEBSITE_URL} • {PRIVACY_POLICY_URL}
          </div>
        </div>
      </div>
    </div>
  );
}
