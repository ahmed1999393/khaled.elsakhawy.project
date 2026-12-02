/**
 * AR TV Player v8.0.0 — First-Launch Privacy & Data Consent Screen
 * src/components/PrivacyConsentModal.jsx
 *
 * Displayed before any syncDeviceWithPanel() call.
 * Discloses what data is sent (device identifier, subscription status, purchase data)
 * and lets the user Accept or Decline (Local Player Mode without subscription sync).
 * Minimum 20px typography at 1920x1080 with full 4-way D-Pad focus trapping.
 */

import React from 'react';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { PRIVACY_POLICY_URL } from '../config/panelConfig';

export default function PrivacyConsentModal({ onAccept, onDecline, lang = 'ar' }) {
  const isAr = lang === 'ar';

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      data-tv-modal="true"
      className="fixed inset-0 z-50 bg-[#070914] text-white flex items-center justify-center p-6 sm:p-10"
    >
      <div className="w-full max-w-5xl rounded-3xl bg-[#101528] border-2 border-amber-500/35 p-8 sm:p-10 shadow-2xl space-y-6">
        <div className="space-y-2 border-b border-white/10 pb-4">
          <div className="text-amber-400 text-xl font-black">
            AR TV Player — Privacy &amp; Data Consent / إشعار الخصوصية والموافقة
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white">
            {isAr ? 'الموافقة قبل إرسال بيانات الجهاز والاشتراك' : 'Consent Before Sending Device & Subscription Data'}
          </h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xl leading-relaxed">
          <div dir="rtl" className="p-5 rounded-2xl bg-black/35 border border-white/10 space-y-3">
            <div className="font-black text-amber-300">العربية</div>
            <p className="text-slate-200">
              للتحقق من اشتراكك وتفعيل التطبيق، يرسل التطبيق <strong>معرّف الجهاز</strong>، و<strong>حالة الاشتراك</strong>، و<strong>بيانات الشراء</strong> إلى خادم مزوّد الخدمة.
            </p>
            <p className="text-slate-300">
              يمكنك مراجعة الموافقة أو سحبها في أي وقت من الإعدادات. إذا اخترت «مش موافق»، يستمر التطبيق كمشغّل محلي فقط بدون اشتراك أو مزامنة.
            </p>
            <div dir="ltr" className="text-xl font-mono text-amber-400 break-all">
              {PRIVACY_POLICY_URL}
            </div>
          </div>

          <div dir="ltr" className="p-5 rounded-2xl bg-black/35 border border-white/10 space-y-3">
            <div className="font-black text-amber-300">English</div>
            <p className="text-slate-200">
              To verify your subscription and activate the app, AR TV Player sends your <strong>device identifier</strong>, <strong>subscription status</strong>, and <strong>purchase data</strong> to the provider&apos;s server.
            </p>
            <p className="text-slate-300">
              You can review or withdraw consent anytime in Settings. If you decline, the app continues in Local Player Mode without subscription sync.
            </p>
            <div className="text-xl font-mono text-amber-400 break-all">
              {PRIVACY_POLICY_URL}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <button
            type="button"
            data-tv-autofocus="true"
            autoFocus
            onClick={onAccept}
            className="tv-focusable py-4 px-6 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xl flex items-center justify-center gap-3 outline-none focus:ring-4 focus:ring-white transition"
          >
            <ShieldCheck className="w-6 h-6" />
            <span>موافق — Accept</span>
          </button>

          <button
            type="button"
            onClick={onDecline}
            className="tv-focusable py-4 px-6 rounded-2xl bg-white/10 hover:bg-white/20 border-2 border-white/25 text-white font-black text-xl flex items-center justify-center gap-3 outline-none focus:ring-4 focus:ring-amber-400 transition"
          >
            <ShieldOff className="w-6 h-6" />
            <span>مش موافق — Decline</span>
          </button>
        </div>
      </div>
    </div>
  );
}
