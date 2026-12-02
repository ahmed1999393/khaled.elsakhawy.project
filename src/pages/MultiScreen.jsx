/**
 * AR Stream Player — Multi-Screen Simultaneous Live TV Viewer (2x1 & 2x2 Grid)
 * src/pages/MultiScreen.jsx
 *
 * يتيح مشاهدة قناتين أو 4 قنوات مباشرة في وقت واحد مع:
 * - محرك تشغيل مستقل لكل نافذة (hls.js -> mpegts.js -> HTML5 Native)
 * - تركيز صوتي ذكي (Active Audio Tile): تفعيل الصوت في الشاشة المحددة فقط وكتم البقية تلقائياً لمنع تداخل الأصوات
 * - اختيار أو تبديل القناة في أي مربع بضغطة واحدة، أو تكبير أي مربع لملء الشاشة الكاملة
 * - دعم كامل للتنقل بريموت الشاشات الذكية (TV D-Pad Navigation)
 */

import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import {
  LayoutGrid,
  Columns2,
  Volume2,
  VolumeX,
  Maximize2,
  Plus,
  X,
  Tv,
  RefreshCw,
} from 'lucide-react';
import { resolveMediaPlaybackRoutes } from '../lib/playbackRoutes';

function MultiTilePlayer({
  slotIndex,
  profile,
  channel,
  isAudioActive,
  isDark,
  onFocusAudio,
  onOpenChannelPicker,
  onExpandFull,
  onClearSlot,
}) {
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const mpegtsRef = useRef(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [buffering, setBuffering] = useState(false);

  useEffect(() => {
    setStepIdx(0);
  }, [channel]);

  // مزامنة كتم الصوت بحيث ينطق المربع النشط فقط
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = !isAudioActive;
    }
  }, [isAudioActive]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !channel) return undefined;

    const cleanup = () => {
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch {
          // تجاهل
        }
        hlsRef.current = null;
      }
      if (mpegtsRef.current) {
        try {
          mpegtsRef.current.unload();
          mpegtsRef.current.detachMediaElement();
          mpegtsRef.current.destroy();
        } catch {
          // تجاهل
        }
        mpegtsRef.current = null;
      }
      video.removeAttribute('src');
    };

    cleanup();
    const routes = resolveMediaPlaybackRoutes(profile, channel);
    if (!routes.length) return undefined;

    const hlsRoute = routes.find((r) => r.format === 'hls' || /\.m3u8(\?|$)/i.test(r.url));
    const tsRoute = routes.find((r) => r.format === 'mpegts' || /\.ts(\?|$)/i.test(r.url));

    const plan = [];
    if (hlsRoute) plan.push({ engine: 'hls', url: hlsRoute.url });
    if (tsRoute) plan.push({ engine: 'mpegts', url: tsRoute.url });
    routes.forEach((r) => plan.push({ engine: 'native', url: r.url }));

    const current = plan[stepIdx];
    if (!current) {
      setBuffering(false);
      return cleanup;
    }

    setBuffering(true);
    video.muted = !isAudioActive;

    const playSafe = () => {
      setBuffering(false);
      video.play?.().catch(() => {});
    };

    const nextFallback = () => {
      if (stepIdx + 1 < plan.length) {
        setStepIdx((s) => s + 1);
      } else {
        setBuffering(false);
      }
    };

    if (current.engine === 'hls' && Hls?.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        manifestLoadingTimeOut: 9000,
      });
      hlsRef.current = hls;
      hls.on(Hls.Events.MANIFEST_PARSED, playSafe);
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data?.fatal) nextFallback();
      });
      hls.loadSource(current.url);
      hls.attachMedia(video);
    } else if (current.engine === 'mpegts' && mpegts?.isSupported()) {
      try {
        const mp = mpegts.createPlayer(
          { type: 'mse', isLive: true, url: current.url, cors: true },
          { enableWorker: true, enableStashBuffer: false, stashInitialSize: 128 }
        );
        mpegtsRef.current = mp;
        mp.attachMediaElement(video);
        mp.load();
        mp.on(mpegts.Events.ERROR, nextFallback);
        video.onloadeddata = playSafe;
        video.play?.().catch(() => {});
      } catch {
        nextFallback();
      }
    } else {
      video.removeAttribute('crossorigin');
      video.crossOrigin = null;
      video.src = current.url;
      video.onloadedmetadata = playSafe;
      video.onerror = nextFallback;
    }

    return cleanup;
  }, [profile, channel, stepIdx, isAudioActive]);

  if (!channel) {
    return (
      <button
        type="button"
        onClick={() => onOpenChannelPicker(slotIndex)}
        className={`tv-focusable relative aspect-video rounded-3xl border-2 border-dashed flex flex-col items-center justify-center gap-2 transition focus-visible:ring-2 ring-amber-500 ${
          isDark
            ? 'bg-slate-900/60 border-slate-800 hover:border-amber-500/60 text-slate-400 hover:text-amber-400'
            : 'bg-white border-amber-200 hover:border-amber-500 text-slate-600'
        }`}
      >
        <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
          <Plus className="w-6 h-6" />
        </div>
        <span className="text-xs font-extrabold">شاشة {slotIndex + 1} — اختر قناة مباشرة</span>
      </button>
    );
  }

  return (
    <div
      onClick={() => onFocusAudio(slotIndex)}
      className={`relative aspect-video rounded-3xl overflow-hidden bg-black border-2 transition cursor-pointer group ${
        isAudioActive
          ? 'border-amber-500 shadow-lg shadow-amber-500/20'
          : 'border-slate-800 hover:border-slate-600'
      }`}
    >
      <video
        ref={videoRef}
        playsInline
        autoPlay
        muted={!isAudioActive}
        className="w-full h-full object-contain bg-black"
      />

      {buffering && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50 pointer-events-none">
          <div className="w-8 h-8 rounded-full border-3 border-amber-500/30 border-t-amber-500 animate-spin" />
        </div>
      )}

      {/* شريط معلومات وأزرار الشاشة المصغرة */}
      <div className="absolute inset-x-0 top-0 p-2.5 bg-gradient-to-b from-black/80 to-transparent flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onFocusAudio(slotIndex);
            }}
            className={`tv-focusable px-2 py-1 rounded-lg text-[10px] font-extrabold flex items-center gap-1 ${
              isAudioActive
                ? 'bg-amber-500 text-slate-950'
                : 'bg-black/60 text-slate-300 hover:bg-black/80'
            }`}
            title="تفعيل صوت هذه الشاشة"
          >
            {isAudioActive ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{isAudioActive ? 'الصوت نشط' : 'مكتوم'}</span>
          </button>
          <span className="text-xs font-bold text-white truncate drop-shadow">
            {channel.name}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenChannelPicker(slotIndex);
            }}
            className="tv-focusable p-1.5 rounded-lg bg-black/60 hover:bg-amber-500 hover:text-slate-950 text-white transition"
            title="تبديل القناة"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onExpandFull(channel);
            }}
            className="tv-focusable p-1.5 rounded-lg bg-black/60 hover:bg-amber-500 hover:text-slate-950 text-white transition"
            title="تكبير لملء الشاشة"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClearSlot(slotIndex);
            }}
            className="tv-focusable p-1.5 rounded-lg bg-black/60 hover:bg-red-500 text-white transition"
            title="إغلاق الشاشة"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function MultiScreen({
  profile,
  channels = [],
  isDark = true,
  isAr = true,
  onExpandChannel,
}) {
  const [layoutCount, setLayoutCount] = useState(2); // 2 | 4
  const [slots, setSlots] = useState(() => [
    channels[0] || null,
    channels[1] || null,
    channels[2] || null,
    channels[3] || null,
  ]);
  const [activeAudioSlot, setActiveAudioSlot] = useState(0);
  const [pickerSlot, setPickerSlot] = useState(null);
  const [pickerSearch, setPickerSearch] = useState('');

  // تعبئة أول قناتين تلقائياً بمجرد وصول قائمة القنوات
  useEffect(() => {
    if (channels.length > 0 && !slots[0] && !slots[1]) {
      setSlots([
        channels[0] || null,
        channels[1] || null,
        channels[2] || null,
        channels[3] || null,
      ]);
    }
  }, [channels, slots]);

  const filteredPickerChannels = channels.filter((c) =>
    !pickerSearch.trim()
      ? true
      : String(c.name || '').toLowerCase().includes(pickerSearch.trim().toLowerCase())
  );

  return (
    <div className="w-full space-y-4">
      {/* شريط التحكم العلوي لتقسيم الشاشة */}
      <div
        className={`p-4 rounded-3xl border flex flex-wrap items-center justify-between gap-3 ${
          isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-amber-200 shadow-xs'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
            <LayoutGrid className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold">
              {isAr ? 'تقسيم الشاشة المتعدد (Multi-Screen Live)' : 'Multi-Screen Live View'}
            </h2>
            <p className="text-[11px] opacity-70">
              {isAr
                ? 'اضغط على أي شاشة لتفعيل صوتها وكتم البقية تلقائياً'
                : 'Tap any screen to focus its audio'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLayoutCount(2)}
            className={`tv-focusable px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition ${
              layoutCount === 2
                ? 'bg-amber-500 text-slate-950 shadow'
                : isDark
                ? 'bg-slate-950 border border-slate-800 text-slate-300'
                : 'bg-amber-50 border border-amber-200 text-slate-700'
            }`}
          >
            <Columns2 className="w-4 h-4" />
            <span>{isAr ? 'شاشتان (2×1)' : '2 Screens'}</span>
          </button>

          <button
            type="button"
            onClick={() => setLayoutCount(4)}
            className={`tv-focusable px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition ${
              layoutCount === 4
                ? 'bg-amber-500 text-slate-950 shadow'
                : isDark
                ? 'bg-slate-950 border border-slate-800 text-slate-300'
                : 'bg-amber-50 border border-amber-200 text-slate-700'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            <span>{isAr ? '4 شاشات (2×2)' : '4 Screens'}</span>
          </button>
        </div>
      </div>

      {/* شبكة المشغلات المتزامنة */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {Array.from({ length: layoutCount }).map((_, idx) => (
          <MultiTilePlayer
            key={idx}
            slotIndex={idx}
            profile={profile}
            channel={slots[idx]}
            isAudioActive={activeAudioSlot === idx}
            isDark={isDark}
            onFocusAudio={setActiveAudioSlot}
            onOpenChannelPicker={(sIdx) => {
              setPickerSearch('');
              setPickerSlot(sIdx);
            }}
            onExpandFull={(ch) => onExpandChannel(ch, channels)}
            onClearSlot={(sIdx) =>
              setSlots((prev) => prev.map((item, i) => (i === sIdx ? null : item)))
            }
          />
        ))}
      </div>

      {/* نافذة اختيار القناة لمربع محدد */}
      {pickerSlot !== null && (
        <div
          onClick={() => setPickerSlot(null)}
          className="fixed inset-0 z-50 bg-black/80  flex items-center justify-center p-4"
        >
          <div
            dir={isAr ? 'rtl' : 'ltr'}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md max-h-[80vh] rounded-3xl border p-5 flex flex-col shadow-2xl ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-amber-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-extrabold flex items-center gap-2">
                <Tv className="w-4 h-4 text-amber-500" />
                <span>اختيار قناة للشاشة رقم {pickerSlot + 1}</span>
              </h3>
              <button
                type="button"
                onClick={() => setPickerSlot(null)}
                className="p-1.5 rounded-xl bg-amber-500/15 text-amber-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder="ابحث عن اسم القناة..."
              className={`w-full px-3.5 py-2.5 rounded-xl border text-xs mb-3 outline-none focus:border-amber-500 ${
                isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-amber-50 border-amber-200'
              }`}
            />

            <div className="flex-1 overflow-y-auto space-y-1.5">
              {filteredPickerChannels.slice(0, 80).map((ch) => (
                <button
                  key={ch.stream_id ?? ch.id}
                  type="button"
                  onClick={() => {
                    setSlots((prev) =>
                      prev.map((old, i) => (i === pickerSlot ? ch : old))
                    );
                    setActiveAudioSlot(pickerSlot);
                    setPickerSlot(null);
                  }}
                  className={`tv-focusable w-full text-right px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between transition ${
                    isDark ? 'hover:bg-slate-800 text-slate-200' : 'hover:bg-amber-100 text-slate-800'
                  }`}
                >
                  <span className="truncate">{ch.name}</span>
                  <span className="text-[10px] text-amber-500">اختيار</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
