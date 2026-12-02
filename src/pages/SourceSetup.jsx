/**
 * AR Stream Player — Step 2: Optional User IPTV Server Setup
 * src/pages/SourceSetup.jsx
 *
 * تظهر بعد تفعيل التطبيق بنجاح بكود التفعيل المرتبط بالماك:
 * - تتيح للمستخدم إدخال أي سيرفر IPTV يريده (Xtream Codes أو M3U أو Playlist)
 * - 3 طرق إدخال مرنة:
 *   1) بيانات سيرفر Xtream Codes (URL + Username + Password) — اتصال مباشر من الراوتر للسيرفر بدون وسيط
 *   2) رابط قائمة Playlist / M3U URL — جلب مباشر بدون وسيط
 *   3) رفع ملف M3U جاهز من الجهاز (.m3u / .m3u8) أو لصق النص مباشرةً
 */

import React, { useState, useMemo } from 'react';
import {
  Server,
  User,
  Lock,
  PlayCircle,
  Plus,
  Trash2,
  CheckCircle2,
  FileText,
  Sparkles,
  ShieldCheck,
  Loader2,
  Link2,
  Upload,
  LogOut,
  Edit2,
  X,
} from 'lucide-react';
import { normalizeServerUrl, smartRequestText, extractXtreamFromM3uUrl } from '../lib/iptvConnection';
import { authenticateXtreamAccount, parseM3uContent, cacheM3uItemsInMemory } from '../lib/xtreamClient';

export default function SourceSetup({
  appLicense = null,
  onDeactivateLicense,
  savedProfiles = [],
  onActivateProfile,
  onSaveNewProfile,
  onDeleteProfile,
  theme = 'dark',
  lang = 'ar',
}) {
  const [tab, setTab] = useState('xtream'); // 'xtream' | 'm3u_url' | 'm3u_file'
  const [profileName, setProfileName] = useState('');
  const [serverUrl, setServerUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [playlistName, setPlaylistName] = useState('');
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [m3uName, setM3uName] = useState('');
  const [m3uRawText, setM3uRawText] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [editingProfileId, setEditingProfileId] = useState(null);

  const isDark = theme !== 'light';
  const normalizedPreview = useMemo(() => normalizeServerUrl(serverUrl), [serverUrl]);

  const handleStartEdit = (prof) => {
    setErrorMessage('');
    setEditingProfileId(prof.id);
    if (prof.type === 'xtream') {
      setTab('xtream');
      setProfileName(prof.name || '');
      setServerUrl(prof.serverUrl || '');
      setUsername(prof.username || '');
      setPassword(prof.password || '');
    } else if (prof.serverUrl) {
      setTab('m3u_url');
      setPlaylistName(prof.name || '');
      setPlaylistUrl(prof.serverUrl || '');
    } else {
      setTab('m3u_file');
      setM3uName(prof.name || '');
    }
  };

  const handleCancelEdit = () => {
    setEditingProfileId(null);
    setProfileName('');
    setServerUrl('');
    setUsername('');
    setPassword('');
    setPlaylistName('');
    setPlaylistUrl('');
  };

  const handleXtreamSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    const autoFromUrl = extractXtreamFromM3uUrl(serverUrl);
    const finalHost = normalizeServerUrl(autoFromUrl?.serverUrl || serverUrl);
    const finalUser = username.trim() || autoFromUrl?.username || '';
    const finalPass = password.trim() || autoFromUrl?.password || '';

    if (!finalHost || !finalUser || !finalPass) {
      setErrorMessage('يرجى إدخال رابط السيرفر واسم المستخدم وكلمة المرور.');
      return;
    }

    setIsLoading(true);
    try {
      const candidate = {
        id: editingProfileId || `xtream_${Date.now()}`,
        name: profileName.trim() || 'اشتراكك الرئيسي',
        serverUrl: finalHost,
        username: finalUser,
        password: finalPass,
        type: 'xtream',
      };

      const authResult = await authenticateXtreamAccount(candidate);
      const completeProfile = {
        ...candidate,
        userInfo: authResult.userInfo,
        serverInfo: authResult.serverInfo,
        lastTransport: authResult.transport,
      };

      onSaveNewProfile(completeProfile);
    } catch (err) {
      setErrorMessage(err?.message || 'تعذر الاتصال بالسيرفر، تأكد من البيانات وحاول مجدداً.');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePlaylistUrlSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    const rawUrl = playlistUrl.trim();
    if (!rawUrl) {
      setErrorMessage('يرجى إدخال رابط قائمة التشغيل (M3U Playlist URL).');
      return;
    }

    const finalUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `http://${rawUrl}`;
    setIsLoading(true);
    try {
      // 1) إذا كان رابط الـ Playlist من نوع Xtream (get.php?username=...&password=...) حوّله تلقائياً لاتصال Xtream فائق السرعة!
      const extracted = extractXtreamFromM3uUrl(finalUrl);
      if (extracted) {
        try {
          const xtCandidate = {
            id: editingProfileId || `xtream_${Date.now()}`,
            name: playlistName.trim() || 'قائمة IPTV الرئيسية',
            type: 'xtream',
            serverUrl: extracted.serverUrl,
            username: extracted.username,
            password: extracted.password,
          };
          const authRes = await authenticateXtreamAccount(xtCandidate);
          onSaveNewProfile({
            ...xtCandidate,
            userInfo: authRes.userInfo,
            serverInfo: authRes.serverInfo,
            lastTransport: authRes.transport,
          });
          return;
        } catch {
          // إذا لم يدعم السيرفر player_api.php نكمل كرابط M3U نصي عادي
        }
      }

      const { text } = await smartRequestText(finalUrl);
      const parsedItems = parseM3uContent(text);
      if (!parsedItems.length) {
        throw new Error('لم يتم العثور على قنوات صالحة داخل رابط القائمة المدخل.');
      }

      const newId = editingProfileId || `m3u_url_${Date.now()}`;
      cacheM3uItemsInMemory(newId, parsedItems);
      const m3uProfile = {
        id: newId,
        name: playlistName.trim() || `قائمة Playlist (${parsedItems.length} قناة)`,
        type: 'm3u_url',
        m3uUrl: finalUrl,
        serverUrl: finalUrl,
        userInfo: {
          username: 'M3U URL',
          status: 'Active',
          max_connections: 'Direct',
        },
      };
      onSaveNewProfile(m3uProfile);
    } catch (err) {
      setErrorMessage(err?.message || 'تعذر جلب قائمة M3U من الرابط، تأكد من الرابط أو جرّب رفع الملف مباشرةً.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    if (!m3uName.trim()) {
      setM3uName(file.name.replace(/\.(m3u8?|txt)$/i, ''));
    }
    const reader = new FileReader();
    reader.onload = () => {
      setM3uRawText(String(reader.result || ''));
    };
    reader.readAsText(file);
  };

  const handleM3uImport = (e) => {
    e.preventDefault();
    setErrorMessage('');
    const parsedItems = parseM3uContent(m3uRawText);
    if (!parsedItems.length) {
      setErrorMessage('لم يتم العثور على قنوات صالحة داخل ملف أو نص قائمة M3U.');
      return;
    }

    const newId = `m3u_file_${Date.now()}`;
    cacheM3uItemsInMemory(newId, parsedItems);
    const compactSaved = parsedItems.slice(0, 2500).map((it) => ({
      id: it.id,
      stream_id: it.stream_id,
      name: it.name,
      directUrl: it.directUrl,
      category_id: it.category_id,
      category_name: it.category_name,
      stream_icon: it.stream_icon || '',
      mediaType: it.mediaType || 'live',
      stream_type: it.stream_type || 'live',
    }));
    const m3uProfile = {
      id: newId,
      name: m3uName.trim() || `قائمة M3U (${parsedItems.length} قناة)`,
      type: 'm3u_file',
      customItems: compactSaved,
      userInfo: {
        username: 'M3U File',
        status: 'Active',
        max_connections: 'Direct',
      },
    };
    onSaveNewProfile(m3uProfile);
  };



  const inputClass = isDark
    ? 'bg-slate-950 border-slate-800 text-white'
    : 'bg-amber-50/40 border-amber-200 text-slate-900';

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      style={{
        paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)',
        paddingBottom: '75vh',
      }}
      className={`min-h-screen px-4 flex flex-col items-center justify-start overflow-y-auto transition-colors ${
        isDark ? 'ar-crimson-bg text-slate-100' : 'bg-amber-50/70 text-slate-900'
      }`}
    >
      <div className="w-full max-w-4xl space-y-4">
        {/* شريط حالة تفعيل التطبيق (MAC License Badge) */}
        {appLicense && (
          <div
            className={`rounded-2xl px-4 py-2.5 border flex flex-wrap items-center justify-between gap-2 text-xs ${
              isDark ? 'bg-slate-900/90 border-emerald-500/30' : 'bg-white border-emerald-300'
            }`}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>التطبيق مفعّل بنجاح</span>
              </span>
              <span className="opacity-75">
                MAC: <strong dir="ltr" className="font-mono text-amber-400">{appLicense.macAddress}</strong>
              </span>
              <span className="opacity-75">
                الصلاحية: <strong>{appLicense.expiresAt}</strong>
              </span>
            </div>
            {onDeactivateLicense && (
              <button
                type="button"
                onClick={onDeactivateLicense}
                className="text-[11px] font-bold text-slate-400 hover:text-rose-400 inline-flex items-center gap-1 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>تغيير كود التفعيل</span>
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* بطاقة الهوية والاشتراكات المحفوظة */}
          <div
            className={`lg:col-span-5 rounded-3xl p-6 border shadow-xl ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-amber-200'
            }`}
          >
            <div className="flex items-center gap-3.5 mb-4">
              <img
                src="./logo.png"
                alt="AR Stream Player"
                style={{ width: "54px", height: "54px" }} className="w-14 h-14 rounded-2xl object-contain bg-black/45 p-1.5 shadow-lg border border-amber-500/40 shrink-0"
              />
              <div>
                <h1 className="text-xl font-extrabold tracking-tight">إضافة سيرفر البث</h1>
                <p className={`text-xs mt-0.5 ${isDark ? 'text-amber-400' : 'text-amber-700'}`}>
                  يدعم كل السيرفرات (Xtream Codes / M3U / Playlist)
                </p>
              </div>
            </div>

            <p className={`text-xs leading-relaxed mb-4 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              أضف بيانات سيرفرك الخاص للاتصال المباشر بين السيرفر وراوتر الشبكة بدون أي وسيط، أو اختر اشتراكاً محفوظاً بالأسفل.
            </p>



            {savedProfiles.length > 0 && (
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-amber-500 mb-2.5">
                  سيرفراتك المحفوظة ({savedProfiles.length})
                </h2>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                  {savedProfiles.map((prof) => (
                    <div
                      key={prof.id}
                      className={`flex items-center justify-between gap-2 p-3 rounded-2xl border transition ${
                        isDark
                          ? 'bg-slate-950/60 border-slate-800 hover:border-amber-500/50'
                          : 'bg-amber-50/60 border-amber-200 hover:border-amber-500'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onActivateProfile(prof)}
                        className="flex-1 text-right min-w-0 focus-visible:ring-2 ring-amber-500 rounded-lg"
                      >
                        <div className="font-bold text-sm truncate text-white">{prof.name || 'اشتراك محفوظ'}</div>
                        <div className="text-[11px] text-amber-300/80 font-semibold truncate">
                          {prof.type === 'xtream' ? 'اشتراك Xtream محفوظ' : 'قائمة تشغيل M3U'}
                        </div>
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onActivateProfile(prof)}
                          className="tv-focusable p-2 rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 transition"
                          title="تشغيل هذا الاشتراك"
                        >
                          <PlayCircle className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(prof)}
                          className="tv-focusable p-2 rounded-xl bg-sky-500/20 text-sky-300 hover:bg-sky-500 hover:text-slate-950 transition"
                          title="تعديل بيانات اليوزر أو السيرفر"
                        >
                          <Edit2 className="w-4 h-4" />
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
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* نموذج إدخال السيرفر الاختياري */}
          <div
            className={`lg:col-span-7 rounded-3xl p-6 border shadow-xl ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-amber-200'
            }`}
          >
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-800/40 mb-6">
              <button
                type="button"
                onClick={() => { setTab('xtream'); setErrorMessage(''); }}
                className={`py-2.5 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                  tab === 'xtream' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Server className="w-4 h-4" />
                <span>Xtream Codes</span>
              </button>
              <button
                type="button"
                onClick={() => { setTab('m3u_url'); setErrorMessage(''); }}
                className={`py-2.5 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                  tab === 'm3u_url' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Link2 className="w-4 h-4" />
                <span>رابط Playlist</span>
              </button>
              <button
                type="button"
                onClick={() => { setTab('m3u_file'); setErrorMessage(''); }}
                className={`py-2.5 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                  tab === 'm3u_file' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>ملف M3U</span>
              </button>
            </div>

            {editingProfileId && (
              <div className="mb-4 p-3 rounded-2xl bg-sky-500/15 border border-sky-500/40 text-sky-200 text-xs font-bold flex items-center justify-between gap-2">
                <span>✏️ جاري تعديل بيانات الاشتراك المحفوظ — عدّل اليوزر أو الاسم واضغط حفظ</span>
                <button type="button" onClick={handleCancelEdit} className="px-2.5 py-1 rounded-lg bg-black/40 hover:bg-black/70 text-white text-[11px] inline-flex items-center gap-1">
                  <X className="w-3.5 h-3.5" /> إلغاء
                </button>
              </div>
            )}

            {errorMessage && (
              <div className="mb-4 p-3.5 rounded-2xl bg-red-500/15 border border-red-500/35 text-red-300 text-xs leading-relaxed">
                {errorMessage}
              </div>
            )}

            {tab === 'xtream' ? (
              <form onSubmit={handleXtreamSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5 opacity-85">اسم السيرفر (اكتب أي اسم تحبه)</label>
                  <input
                    type="text"
                    value={profileName}
                    onFocus={(e) => setTimeout(() => e.target?.scrollIntoView?.({ behavior: "auto", block: "start" }), 220)}
                    onChange={(e) => setProfileName(e.target.value)}
                    placeholder="مثال: اشتراك البيت أو سيرفر VIP"
                    className={`w-full px-4 py-3 rounded-2xl border text-sm outline-none transition focus:border-amber-500 ${inputClass}`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5 opacity-85">رابط السيرفر (Host / URL)</label>
                  <div className="relative">
                    <Server className="w-4 h-4 text-amber-500 absolute top-3.5 right-3.5" />
                    <input
                      type="text"
                      dir="ltr"
                      value={serverUrl}
                      onFocus={(e) => setTimeout(() => e.target?.scrollIntoView?.({ behavior: "auto", block: "start" }), 220)}
                      onChange={(e) => setServerUrl(e.target.value)}
                      placeholder="http://line.example.com:8080"
                      className={`w-full pr-10 pl-4 py-3 rounded-2xl border text-sm outline-none transition focus:border-amber-500 ${inputClass}`}
                    />
                  </div>
                  {normalizedPreview && (
                    <p className="mt-1.5 text-[11px] text-emerald-400 flex items-center gap-1" dir="ltr">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Direct URL: {normalizedPreview}</span>
                    </p>
                  )}
                </div>

                <div className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold mb-1.5 opacity-85">اسم المستخدم (Username)</label>
                    <div className="relative">
                      <User className="w-4 h-4 text-amber-500 absolute top-3.5 right-3.5" />
                      <input
                        type="text"
                        dir="ltr"
                        value={username}
                        onFocus={(e) => setTimeout(() => e.target?.scrollIntoView?.({ behavior: "auto", block: "start" }), 220)}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Username"
                        className={`w-full pr-10 pl-4 py-3 rounded-2xl border text-sm outline-none transition focus:border-amber-500 ${inputClass}`}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1.5 opacity-85">كلمة المرور (Password)</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-amber-500 absolute top-3.5 right-3.5" />
                      <input
                        type="password"
                        dir="ltr"
                        value={password}
                        onFocus={(e) => setTimeout(() => e.target?.scrollIntoView?.({ behavior: "auto", block: "start" }), 220)}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className={`w-full pr-10 pl-4 py-3 rounded-2xl border text-sm outline-none transition focus:border-amber-500 ${inputClass}`}
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 disabled:opacity-60 transition"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>جاري الاتصال المباشر بالسيرفر...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-5 h-5" />
                      <span>اتصال مباشر ودخول المشغل</span>
                    </>
                  )}
                </button>

                <div className="flex items-center gap-2 text-[11px] text-slate-400 pt-1">
                  <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>اتصال مباشر 100% من راوتر المستخدم إلى السيرفر بدون وسيط لتخطي مشاكل HTTP وCORS.</span>
                </div>
              </form>
            ) : tab === 'm3u_url' ? (
              <form onSubmit={handlePlaylistUrlSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5 opacity-85">اسم القائمة (اختياري)</label>
                  <input
                    type="text"
                    value={playlistName}
                    onFocus={(e) => setTimeout(() => e.target?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 220)}
                    onChange={(e) => setPlaylistName(e.target.value)}
                    placeholder="مثال: قائمة القنوات الرياضية"
                    className={`w-full px-4 py-3 rounded-2xl border text-sm outline-none transition focus:border-amber-500 ${inputClass}`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5 opacity-85">رابط قائمة التشغيل (M3U / Playlist URL)</label>
                  <div className="relative">
                    <Link2 className="w-4 h-4 text-amber-500 absolute top-3.5 right-3.5" />
                    <input
                      type="text"
                      dir="ltr"
                      value={playlistUrl}
                      onFocus={(e) => setTimeout(() => e.target?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 220)}
                      onChange={(e) => setPlaylistUrl(e.target.value)}
                      placeholder="http://server:port/get.php?username=...&type=m3u_plus"
                      className={`w-full pr-10 pl-4 py-3 rounded-2xl border text-sm font-mono outline-none transition focus:border-amber-500 ${inputClass}`}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 disabled:opacity-60 transition"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>جاري تحميل القنوات من الرابط...</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-5 h-5" />
                      <span>تحميل وتشغيل القائمة</span>
                    </>
                  )}
                </button>
              </form>
            ) : (
              <form onSubmit={handleM3uImport} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5 opacity-85">اسم القائمة</label>
                  <input
                    type="text"
                    value={m3uName}
                    onChange={(e) => setM3uName(e.target.value)}
                    placeholder="مثال: قنواتي المفضلة"
                    className={`w-full px-4 py-3 rounded-2xl border text-sm outline-none transition focus:border-amber-500 ${inputClass}`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5 opacity-85">اختيار ملف M3U جاهز من الجهاز</label>
                  <label
                    className={`flex items-center justify-center gap-2 w-full py-3 px-4 rounded-2xl border-2 border-dashed cursor-pointer text-xs font-bold transition ${
                      isDark
                        ? 'border-slate-700 hover:border-amber-500 text-slate-300 bg-slate-950/60'
                        : 'border-amber-300 hover:border-amber-500 text-slate-700 bg-amber-50/50'
                    }`}
                  >
                    <Upload className="w-4 h-4 text-amber-500" />
                    <span>{uploadedFileName ? `تم اختيار: ${uploadedFileName}` : 'اضغط لاختيار ملف .m3u أو .m3u8'}</span>
                    <input type="file" accept=".m3u,.m3u8,.txt" onChange={handleFileUpload} className="hidden" />
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5 opacity-85">أو الصق محتوى M3U (#EXTM3U)</label>
                  <textarea
                    rows={5}
                    dir="ltr"
                    value={m3uRawText}
                    onChange={(e) => setM3uRawText(e.target.value)}
                    placeholder={'#EXTM3U\n#EXTINF:-1 group-title="News",Channel 1\nhttps://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'}
                    className={`w-full p-3.5 rounded-2xl border text-xs font-mono outline-none transition focus:border-amber-500 ${inputClass}`}
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3.5 px-5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm transition"
                >
                  استيراد وتشغيل القائمة
                </button>
              </form>
            )}
          </div>
        </div>
        <div style={{ height: "55vh" }} aria-hidden="true" />
      </div>
    </div>
  );
}
