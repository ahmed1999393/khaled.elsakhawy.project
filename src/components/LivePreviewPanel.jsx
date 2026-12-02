/**
 * AR TV Player v5.3 — Native-First Side Live Preview Mini-Player (Zero CORS Block on Android!)
 * src/components/LivePreviewPanel.jsx
 *
 * على أندرويد (Android TV / الهاتف):
 * - يستخدم مشغل <video src="...m3u8"> الأصلي مباشرةً لتجاوز قيود CORS داخل WebView وتشغيل المعاينة الحية فوراً!
 * على الويندوز والشاشات الذكية (LG / Samsung):
 * - يستخدم HLS.js ثم MPEGTS.js مع مهلة أمان 6 ثواني حتى لا يعلّق على شاشة التحميل أبداً.
 */

import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import { Play, Volume2, VolumeX, Maximize2, Radio, Loader2, Tv } from 'lucide-react';
import { buildLivePlaybackRoutes } from '../lib/playbackRoutes';

export default function LivePreviewPanel({
  channel,
  profile,
  categoryName,
  onPlayFullScreen,
  isDark = true,
}) {
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const tsRef = useRef(null);
  const [status, setStatus] = useState('idle'); // idle | loading | playing | fallback
  const [muted, setMuted] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [channel?.stream_id, channel?.id, channel?.stream_icon]);

  useEffect(() => {
    let cancelled = false;
    let stallTimer = null;

    const cleanup = () => {
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
      if (hlsRef.current) {
        try { hlsRef.current.destroy(); } catch {}
        hlsRef.current = null;
      }
      if (tsRef.current) {
        try {
          tsRef.current.pause();
          tsRef.current.unload();
          tsRef.current.detachMediaElement();
          tsRef.current.destroy();
        } catch {}
        tsRef.current = null;
      }
      const v = videoRef.current;
      if (v) {
        try {
          v.onplaying = null;
          v.onerror = null;
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch {}
      }
    };

    cleanup();

    if (!channel || !profile) {
      setStatus('idle');
      return cleanup;
    }

    setStatus('loading');

    // مهلة 400ms عند التنقل السريع بالريموت لمنع التهنيج
    const debounceId = setTimeout(() => {
      if (cancelled) return;
      const video = videoRef.current;
      if (!video) return;

      const routes = buildLivePlaybackRoutes(profile, channel);
      if (!routes.length) {
        setStatus('fallback');
        return;
      }

      const hlsRoute = routes.find((r) => r.format === 'hls') || routes[0];
      const tsRoute = routes.find((r) => r.format === 'mpegts');
      const isAndroidNative = Boolean(
        window.Capacitor?.isNativePlatform?.() || window.AndroidBridge
      );

      let settled = false;
      const markPlaying = () => {
        if (cancelled) return;
        settled = true;
        if (stallTimer) {
          clearTimeout(stallTimer);
          stallTimer = null;
        }
        setStatus('playing');
      };

      const markFallback = () => {
        if (cancelled || settled) return;
        settled = true;
        if (stallTimer) {
          clearTimeout(stallTimer);
          stallTimer = null;
        }
        setStatus('fallback');
      };

      // مهلة أمان 6.5 ثواني حتى لا يبقى مؤشر التحميل يدور للأبد مع قنوات H.265
      stallTimer = setTimeout(() => {
        if (!settled) markFallback();
      }, 6500);

      const safePlay = (onFail) => {
        video.muted = muted;
        const p = video.play();
        if (p && typeof p.then === 'function') {
          p.then(markPlaying).catch(() => {
            if (cancelled) return;
            video.muted = true;
            setMuted(true);
            video.play().then(markPlaying).catch(() => {
              if (onFail) onFail();
            });
          });
        }
      };

      video.onplaying = markPlaying;

      // 1) على أندرويد (Android TV / Phone): تشغيل <video src="...m3u8"> المباشر أولاً لتجاوز CORS!
      if (isAndroidNative) {
        video.onerror = () => {
          if (tsRoute && video.src !== tsRoute.url) {
            video.onerror = markFallback;
            video.src = tsRoute.url;
            video.load();
            safePlay(markFallback);
          } else {
            markFallback();
          }
        };
        video.src = hlsRoute.url;
        video.load();
        safePlay(() => {
          if (tsRoute) {
            video.src = tsRoute.url;
            video.load();
            safePlay(markFallback);
          } else {
            markFallback();
          }
        });
        return;
      }

      // 2) على الويندوز والشاشات الذكية (LG / Samsung)
      const startMpegTs = () => {
        if (cancelled || settled) return;
        if (!tsRoute || !mpegts.isSupported()) {
          markFallback();
          return;
        }
        try {
          const player = mpegts.createPlayer(
            { type: 'mpegts', isLive: true, url: tsRoute.url },
            { enableWorker: false, enableStashBuffer: true, stashInitialSize: 256 * 1024 }
          );
          tsRef.current = player;
          player.attachMediaElement(video);
          player.load();
          player.on(mpegts.Events.ERROR, markFallback);
          safePlay(markFallback);
        } catch {
          markFallback();
        }
      };

      if (hlsRoute.format === 'hls' && Hls.isSupported()) {
        const hls = new Hls({
          lowLatencyMode: false,
          maxBufferLength: 10,
          maxMaxBufferLength: 20,
          enableWorker: true,
        });
        hlsRef.current = hls;
        hls.loadSource(hlsRoute.url);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => safePlay(startMpegTs));
        hls.on(Hls.Events.ERROR, (_ev, data) => {
          if (data?.fatal) {
            try { hls.destroy(); } catch {}
            hlsRef.current = null;
            startMpegTs();
          }
        });
      } else {
        video.onerror = startMpegTs;
        video.src = hlsRoute.url;
        video.load();
        safePlay(startMpegTs);
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(debounceId);
      cleanup();
    };
  }, [channel?.stream_id, channel?.id, channel?.direct_url, profile?.id]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = muted;
    }
  }, [muted]);

  // إيقاف صوت وفيديو المعاينة الجانبية فوراً عند تصغير التطبيق في الخلفية أو استقبال مكالمة
  useEffect(() => {
    const onVisibility = () => {
      const v = videoRef.current;
      if (!v) return;
      if (document.hidden) {
        try { v.pause(); } catch {}
      } else if (v.src) {
        try { v.play().catch(() => {}); } catch {}
      }
    };
    const onBlur = () => {
      const v = videoRef.current;
      if (v) { try { v.pause(); } catch {} }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onBlur);
    };
  }, []);

  const thumb = !imgFailed ? (channel?.stream_icon || channel?.cover || '') : '';
  const is4k = /4k|uhd/i.test(String(channel?.name || ''));

  return (
    <aside
      className={`w-[34%] min-w-[260px] max-w-[420px] h-full shrink-0 rounded-2xl border p-3 flex flex-col gap-2.5 overflow-hidden shadow-2xl ${
        isDark
          ? 'bg-[#12060b]/95 border-amber-500/25 text-white'
          : 'bg-white/95 border-orange-200 text-slate-900'
      }`}
    >
      {/* Preview Header */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 text-xs font-black text-amber-400">
          <Radio className="w-3.5 h-3.5 animate-pulse text-rose-500" />
          <span>معاينة البث المباشر</span>
        </div>
        {channel && (
          <span className="px-2 py-0.5 rounded-md bg-rose-600/90 text-white text-[10px] font-black tracking-wide">
            {is4k ? 'LIVE • 4K' : 'LIVE • HD'}
          </span>
        )}
      </div>

      {/* 16:9 Video Preview Box */}
      <div
        onClick={() => channel && onPlayFullScreen?.(channel)}
        className="relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-white/15 cursor-pointer group shrink-0 shadow-lg"
      >
        <video
          ref={videoRef}
          playsInline
          autoPlay
          className={`w-full h-full object-contain bg-black transition-opacity duration-300 ${
            status === 'playing' ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Idle / Loading / Fallback Overlay */}
        {status !== 'playing' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center bg-gradient-to-br from-[#1f0912] via-[#0d0509] to-black">
            {channel ? (
              <>
                {thumb ? (
                  <img
                    src={thumb}
                    alt=""
                    onError={() => setImgFailed(true)}
                    className="w-14 h-14 object-contain rounded-xl mb-1.5 drop-shadow-lg"
                  />
                ) : (
                  <Tv className="w-9 h-9 text-amber-400/80 mb-1.5" />
                )}
                {status === 'loading' ? (
                  <div className="flex items-center gap-1.5 text-amber-300 text-xs font-bold">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري فتح معاينة القناة...</span>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    <div className="text-xs font-extrabold text-amber-300">
                      القناة جاهزة على ExoPlayer
                    </div>
                    <div className="text-[10px] text-white/65">
                      اضغط OK لفتح البث بملء الشاشة
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-1.5 text-white/60">
                <Tv className="w-9 h-9 mx-auto text-amber-400/60" />
                <div className="text-xs font-bold">قف على أي قناة لعرض معاينتها هنا</div>
              </div>
            )}
          </div>
        )}

        {/* Quick Overlay Controls */}
        {channel && (
          <div className="absolute bottom-2 inset-x-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMuted((m) => !m);
              }}
              className="tv-focusable p-1.5 rounded-lg bg-black/75 border border-white/20 text-white hover:border-amber-400 transition"
              title={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
            >
              {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPlayFullScreen?.(channel);
              }}
              className="tv-focusable px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-black inline-flex items-center gap-1 shadow"
            >
              <Maximize2 className="w-3 h-3" />
              <span>ملء الشاشة</span>
            </button>
          </div>
        )}
      </div>

      {/* Selected Channel Info Card */}
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-2 rounded-xl bg-black/45 border border-white/10 p-3">
        {channel ? (
          <>
            <div className="flex items-center gap-2.5 min-w-0">
              {thumb && (
                <img
                  src={thumb}
                  alt=""
                  onError={() => setImgFailed(true)}
                  className="w-9 h-9 rounded-lg object-contain bg-black/60 border border-white/10 p-1 shrink-0"
                />
              )}
              <div className="min-w-0">
                <div className="text-sm font-black text-white truncate">{channel.name}</div>
                <div className="text-[11px] text-amber-300/90 font-bold truncate">
                  {categoryName || 'LIVE TV'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onPlayFullScreen?.(channel)}
              className="tv-focusable w-full py-2 px-3 rounded-xl bg-gradient-to-l from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5 shadow-lg transition"
            >
              <Play className="w-4 h-4 fill-slate-950" />
              <span>تشغيل القناة بملء الشاشة (OK)</span>
            </button>
          </>
        ) : (
          <div className="my-auto text-center text-xs text-white/50 font-bold">
            اختر قناة من القائمة لبدء المعاينة المباشرة
          </div>
        )}
      </div>
    </aside>
  );
}
