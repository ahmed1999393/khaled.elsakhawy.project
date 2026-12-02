/**
 * AR Stream Player — Universal Multi-Engine Video Player
 * src/pages/Player.jsx
 *
 * محرك تشغيل متعدد الطبقات مع استشفاء تلقائي صامت (Auto-Recovery Engine):
 * 1) المحاولة 1: hls.js لبث .m3u8 مع enableWorker: true و lowLatencyMode: true
 * 2) المحاولة 2: mpegts.js لبث القنوات المباشرة .ts أو عند تعذر hls.js
 * 3) المحاولة 3: وسم HTML5 <video> المباشر مع crossOrigin = null لتجاوز قيود XHR CORS في أندرويد
 * 4) المحاولة 4: زر المشغل الخارجي عبر بروتوكول intent:// لفتح البث في مشغل الهاتف أو VLC أو MX Player
 */

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import {
  ArrowRight,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  PictureInPicture2,
  Minimize2,
  Smartphone,
  RefreshCw,
  ListVideo,
  SkipForward,
  SkipBack,
  Copy,
  Check,
  Radio,
  Cpu,
  AlertCircle,
} from 'lucide-react';
import {
  resolveMediaPlaybackRoutes,
  buildAndroidIntentTargets,
  launchExternalAndroidPlayer,
} from '../lib/playbackRoutes';
import { fetchChannelShortEpg } from '../lib/xtreamClient';
import { savePlaybackProgress, incrementMostWatched } from '../lib/storageStore';
import { IS_TV_BUILD } from '../config/panelConfig';
import { focusElementNow } from '../lib/tvRemoteNav';
import ChannelListOverlay from '../components/ChannelListOverlay';


function getCachedFastEngine(profileId, isLive) {
  try {
    return localStorage.getItem(`ar_fast_engine_${profileId || 'def'}_${isLive ? 'live' : 'vod'}`) || '';
  } catch {
    return '';
  }
}

function saveCachedFastEngine(profileId, isLive, engineName) {
  try {
    if (engineName) {
      localStorage.setItem(`ar_fast_engine_${profileId || 'def'}_${isLive ? 'live' : 'vod'}`, engineName);
    }
  } catch {}
}

export default function Player({
  profile,
  mediaItem,
  resumePositionSec = 0,
  channelList = [],
  episodeList = [],
  onSelectMedia,
  onMinimizePip,
  onClose,
  preferredEngine = 'auto',
  lang = 'ar',
  backHandlerRef,
}) {
  const videoRef = useRef(null);
  const containerRef = useRef(null);
  const hlsInstanceRef = useRef(null);
  const mpegtsInstanceRef = useRef(null);
  const recoveryLockedRef = useRef(false);
  const progressTimerRef = useRef(null);
  const channelListBtnRef = useRef(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [activeEngineLabel, setActiveEngineLabel] = useState('جاري التهيئة...');

  // تفعيل وضع ملء الشاشة الحقيقي (إخفاء شريط الحالة والتنقل وتغطية النوتش بالكامل) طوال مدة التشغيل
  useEffect(() => {
    try {
      window.AndroidBridge?.setImmersiveFullscreen?.(true);
    } catch {}
    try {
      const el = document.documentElement;
      if (el?.requestFullscreen && !document.fullscreenElement) {
        el.requestFullscreen().catch(() => {});
      }
    } catch {}
    return () => {
      try {
        window.AndroidBridge?.setImmersiveFullscreen?.(false);
      } catch {}
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      } catch {}
    };
  }, []);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [playbackExhausted, setPlaybackExhausted] = useState(false);
  const [aspectMode, setAspectMode] = useState(() => {
    try { return localStorage.getItem('ar_player_aspect_mode') || 'contain'; } catch { return 'contain'; }
  });
  const cycleAspectMode = () => {
    setAspectMode((prev) => {
      const next = prev === 'contain' ? 'fill' : prev === 'fill' ? 'cover' : 'contain';
      try { localStorage.setItem('ar_player_aspect_mode', next); } catch {}
      return next;
    });
  }; // 'contain' | 'cover' | 'fill'
  const [showControls, setShowControls] = useState(true);
  const [showChannelDrawer, setShowChannelDrawer] = useState(false);
  const [showExternalMenu, setShowExternalMenu] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [epgEntries, setEpgEntries] = useState([]);
  const [previousChannel, setPreviousChannel] = useState(null);
  const lastMediaRef = useRef(mediaItem);
  const [showInfoBanner, setShowInfoBanner] = useState(false);
  const [channelDigits, setChannelDigits] = useState('');
  const digitTimerRef = useRef(null);
  const [lastChToast, setLastChToast] = useState('');

  // Track previous live channel & show 4-second Info Banner on channel change
  useEffect(() => {
    const prev = lastMediaRef.current;
    if (
      prev &&
      mediaItem &&
      String(prev.stream_id ?? prev.id ?? '') !== String(mediaItem.stream_id ?? mediaItem.id ?? '')
    ) {
      setPreviousChannel(prev);
    }
    lastMediaRef.current = mediaItem;
    if ((mediaItem?.mediaType || mediaItem?.stream_type || 'live') === 'live') {
      setShowInfoBanner(true);
      const t = setTimeout(() => setShowInfoBanner(false), 4000);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [mediaItem]);

  // Prevent screen saver / screen sleep during active playback (Samsung Tizen + Web WakeLock)
  useEffect(() => {
    let wakeLockSentinel = null;
    try {
      window.webapis?.appcommon?.setScreenSaver?.(0);
    } catch {}
    try {
      if (navigator.wakeLock?.request) {
        navigator.wakeLock.request('screen').then((s) => { wakeLockSentinel = s; }).catch(() => {});
      }
    } catch {}
    return () => {
      try { window.webapis?.appcommon?.setScreenSaver?.(1); } catch {}
      try { wakeLockSentinel?.release?.(); } catch {}
    };
  }, []);

  const isLive = (mediaItem?.mediaType || mediaItem?.stream_type || 'live') === 'live';
  const routes = useMemo(
    () => resolveMediaPlaybackRoutes(profile, mediaItem),
    [profile, mediaItem]
  );

  // بناء خطة محاولات التشغيل المتسلسلة (Engine Plan) حسب نوع البث والمسارات المتوفرة
  const enginePlan = useMemo(() => {
    if (!routes.length) return [];
    const plan = [];

    const hlsRoute = routes.find((r) => r.format === 'hls' || /\.m3u8(\?|$)/i.test(r.url));
    const tsRoute = routes.find((r) => r.format === 'mpegts' || /\.ts(\?|$)/i.test(r.url));
    const primaryRoute = routes[0];

    const rememberedEngine = preferredEngine === 'auto' ? getCachedFastEngine(profile?.id, isLive) : preferredEngine;

    // للأفلام والمسلسلات (MP4/MKV): البدء الفوري بـ HTML5 Native لتسريع الفتح لأقل من ثانيتين
    if (!isLive && primaryRoute && primaryRoute.format !== 'hls') {
      plan.push({ engine: 'native', route: primaryRoute, label: 'Fast Native Direct' });
    }
    if (rememberedEngine === 'mpegts' && tsRoute) {
      plan.push({ engine: 'mpegts', route: tsRoute, label: 'MPEGTS.js (أسرع مسار محفوظ)' });
    }
    if (rememberedEngine === 'native' && primaryRoute) {
      plan.push({ engine: 'native', route: primaryRoute, label: 'HTML5 Native (أسرع مسار محفوظ)' });
    }
    if (rememberedEngine === 'hls' && hlsRoute) {
      plan.push({ engine: 'hls', route: hlsRoute, label: 'HLS.js (أسرع مسار محفوظ)' });
    }

    // المحاولة 1: hls.js لروابط .m3u8
    if (hlsRoute) {
      plan.push({ engine: 'hls', route: hlsRoute, label: 'HLS.js Engine' });
    }

    // المحاولة 2: mpegts.js للبث الحي .ts أو عند فشل HLS
    if (tsRoute) {
      plan.push({ engine: 'mpegts', route: tsRoute, label: 'MPEGTS.js Live Engine' });
    } else if (isLive && primaryRoute) {
      plan.push({ engine: 'mpegts', route: primaryRoute, label: 'MPEGTS.js Live Stream' });
    }

    // المحاولة 3: HTML5 Native <video> بدون crossOrigin لجميع المسارات المتاحة
    routes.forEach((routeItem, idx) => {
      plan.push({
        engine: 'native',
        route: routeItem,
        label: idx === 0 ? 'HTML5 Native Direct' : `HTML5 Native (${routeItem.label})`,
      });
    });

    // إزالة أي تكرار متطابق في الخطة
    const seen = new Set();
    return plan.filter((step) => {
      const key = `${step.engine}::${step.route.url}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [routes, isLive, preferredEngine, profile?.id]);

  const currentStreamUrl =
    enginePlan[activeStepIndex]?.route?.url || routes[0]?.url || '';

  const intentTargets = useMemo(
    () => buildAndroidIntentTargets(currentStreamUrl, mediaItem?.name || mediaItem?.title || 'AR Stream'),
    [currentStreamUrl, mediaItem]
  );

  // تنظيف المحركات النشطة بأمان قبل التبديل أو الخروج
  const destroyEngines = useCallback(() => {
    if (hlsInstanceRef.current) {
      try {
        hlsInstanceRef.current.destroy();
      } catch {
        // تجاهل خطأ التدمير المتكرر
      }
      hlsInstanceRef.current = null;
    }

    if (mpegtsInstanceRef.current) {
      try {
        mpegtsInstanceRef.current.unload();
        mpegtsInstanceRef.current.detachMediaElement();
        mpegtsInstanceRef.current.destroy();
      } catch {
        // تجاهل خطأ التدمير المتكرر
      }
      mpegtsInstanceRef.current = null;
    }

    const video = videoRef.current;
    if (video) {
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      try {
        video.load();
      } catch {
        // تجاهل
      }
    }
  }, []);

  // الانتقال التلقائي السلس للمحرك التالي عند فشل المحرك الحالي
  const advanceToNextEngine = useCallback(() => {
    if (recoveryLockedRef.current) return;
    recoveryLockedRef.current = true;

    setActiveStepIndex((prev) => {
      const next = prev + 1;
      if (next < enginePlan.length) {
        setTimeout(() => {
          recoveryLockedRef.current = false;
        }, 250);
        return next;
      }
      setIsBuffering(false);
      setPlaybackExhausted(true);
      setActiveEngineLabel('جاهز للتشغيل عبر مشغل الهاتف');
      return prev;
    });
  }, [enginePlan.length]);

  // تسجيل المشاهدة وجلب دليل البرامج للقنوات المباشرة
  useEffect(() => {
    if (!mediaItem) return;
    incrementMostWatched(profile?.id, mediaItem);
    setActiveStepIndex(0);
    setPlaybackExhausted(false);
    recoveryLockedRef.current = false;

    let epgTimer = null;
    if (isLive) {
      epgTimer = setTimeout(() => {
        fetchChannelShortEpg(profile, mediaItem.stream_id, 3).then(setEpgEntries);
      }, 1500);
    } else {
      setEpgEntries([]);
    }
    return () => { if (epgTimer) clearTimeout(epgTimer); };
  }, [profile, mediaItem, isLive]);

  // تشغيل المحرك الموافق للخطوة الحالية في خطة الاستشفاء
  useEffect(() => {
    // على أندرويد APK: تشغيل فوري داخل مشغل ExoPlayer Media3 الأصلي (بدون تقطيع + دعم كامل لـ H265 وTS وHLS)
    if (
      routes.length > 0 &&
      typeof window !== 'undefined' &&
      window.AndroidBridge &&
      typeof window.AndroidBridge.playNativeExoPlayer === 'function'
    ) {
      const primary = routes[0]?.url || '';
      const fallback = routes[1]?.url || routes[0]?.url || '';
      const label = mediaItem?.name || mediaItem?.title || 'AR TV Player';

      if (typeof window.AndroidBridge.playNativeExoPlayerWithList === 'function') {
        const sourceList = (Array.isArray(episodeList) && episodeList.length > 0)
          ? episodeList
          : (Array.isArray(channelList) && channelList.length > 0 ? channelList : [mediaItem]);
        const curId = String(mediaItem?.stream_id ?? mediaItem?.id ?? '');
        const foundIdx = Math.max(0, sourceList.findIndex((x) => String(x?.stream_id ?? x?.id ?? '') === curId));
        const start = Math.max(0, foundIdx - 60);
        const end = Math.min(sourceList.length, start + 120);
        const slice = sourceList.slice(start, end);
        const packed = slice.map((entry) => {
          const r = resolveMediaPlaybackRoutes(profile, entry);
          return {
            title: entry?.name || entry?.title || 'AR TV',
            primaryUrl: r[0]?.url || '',
            fallbackUrl: r[1]?.url || r[0]?.url || '',
          };
        }).filter((x) => x.primaryUrl);
        const relIdx = Math.max(0, foundIdx - start);
        window.AndroidBridge.playNativeExoPlayerWithList(JSON.stringify(packed), relIdx, Boolean(isLive));
      } else {
        window.AndroidBridge.playNativeExoPlayer(primary, fallback, label, Boolean(isLive));
      }
      if (typeof onClose === 'function') {
        setTimeout(() => onClose(), 200);
      }
      return undefined;
    }

    const video = videoRef.current;
    if (!video || !enginePlan.length || playbackExhausted) return undefined;

    const currentStep = enginePlan[activeStepIndex];
    if (!currentStep) {
      setPlaybackExhausted(true);
      setIsBuffering(false);
      return undefined;
    }

    destroyEngines();
    setIsBuffering(true);
    setActiveEngineLabel(currentStep.label);

    const targetUrl = currentStep.route.url;
    let fallbackWatchdog = null;

    const applyResumeIfNeeded = () => {
      if (!isLive && resumePositionSec > 3 && video.currentTime < 2) {
        try {
          video.currentTime = resumePositionSec;
        } catch {
          // تجاهل في حال عدم جاهزية المؤشر الزمني بعد
        }
      }
    };

    const startPlayback = () => {
      applyResumeIfNeeded();
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          setIsPlaying(false);
          setIsBuffering(false);
        });
      }
    };

    // المحرك 1: HLS.js
    if (currentStep.engine === 'hls') {
      if (Hls && Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          startFragPrefetch: true,
          liveSyncDurationCount: 4,
          liveMaxLatencyDurationCount: 10,
          maxBufferLength: 30,
          maxMaxBufferLength: 60,
          backBufferLength: 30,
          manifestLoadingTimeOut: 7000,
          manifestLoadingMaxRetry: 2,
          levelLoadingTimeOut: 7000,
          fragLoadingTimeOut: 10000,
          fragLoadingMaxRetry: 4,
        });
        hlsInstanceRef.current = hls;

        let mediaRecoveredOnce = false;

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (fallbackWatchdog) clearTimeout(fallbackWatchdog);
          saveCachedFastEngine(profile?.id, isLive, 'hls');
          setIsBuffering(false);
          startPlayback();
        });

        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data?.fatal) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRecoveredOnce) {
            mediaRecoveredOnce = true;
            hls.recoverMediaError();
            return;
          }
          if (fallbackWatchdog) clearTimeout(fallbackWatchdog);
          advanceToNextEngine();
        });

        hls.loadSource(targetUrl);
        hls.attachMedia(video);

        fallbackWatchdog = setTimeout(() => {
          if (video.readyState < 2) {
            advanceToNextEngine();
          }
        }, 4500);
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        // دعم Safari / iOS الأصلي لبث HLS
        video.removeAttribute('crossorigin');
        video.crossOrigin = null;
        video.src = targetUrl;
        video.onloadedmetadata = () => {
          setIsBuffering(false);
          startPlayback();
        };
        video.onerror = () => advanceToNextEngine();
      } else {
        advanceToNextEngine();
      }
    }

    // المحرك 2: MPEGTS.js للبث الحي (.ts)
    else if (currentStep.engine === 'mpegts') {
      if (mpegts && mpegts.isSupported()) {
        try {
          const player = mpegts.createPlayer(
            {
              type: 'mse',
              isLive: true,
              url: targetUrl,
              cors: true,
            },
            {
              enableWorker: true,
              enableStashBuffer: true,
              stashInitialSize: 512,
              autoCleanupSourceBuffer: true,
              liveBufferLatencyChasing: false,
            }
          );
          mpegtsInstanceRef.current = player;
          player.attachMediaElement(video);
          player.load();

          player.on(mpegts.Events.ERROR, () => {
            if (fallbackWatchdog) clearTimeout(fallbackWatchdog);
            advanceToNextEngine();
          });

          video.onloadeddata = () => {
            if (fallbackWatchdog) clearTimeout(fallbackWatchdog);
            saveCachedFastEngine(profile?.id, isLive, 'mpegts');
            setIsBuffering(false);
          };

          startPlayback();

          fallbackWatchdog = setTimeout(() => {
            if (video.readyState < 2) {
              advanceToNextEngine();
            }
          }, 4500);
        } catch {
          advanceToNextEngine();
        }
      } else {
        advanceToNextEngine();
      }
    }

    // المحرك 3: HTML5 Native <video> بدون crossOrigin (يشغل روابط HTTP المباشرة في أندرويد)
    else {
      video.removeAttribute('crossorigin');
      video.crossOrigin = null;
      video.preload = 'auto';
      video.src = targetUrl;

      const onNativeReady = () => {
        if (fallbackWatchdog) clearTimeout(fallbackWatchdog);
        saveCachedFastEngine(profile?.id, isLive, 'native');
        setIsBuffering(false);
        startPlayback();
      };
      video.onloadedmetadata = onNativeReady;
      video.oncanplay = onNativeReady;
      video.onplaying = () => setIsBuffering(false);
      video.ontimeupdate = () => { if (video.currentTime > 0.2) setIsBuffering(false); };

      video.onerror = () => {
        if (fallbackWatchdog) clearTimeout(fallbackWatchdog);
        advanceToNextEngine();
      };

      fallbackWatchdog = setTimeout(() => {
        if (video.readyState < 1) {
          advanceToNextEngine();
        }
      }, 5500);
    }

    return () => {
      if (fallbackWatchdog) clearTimeout(fallbackWatchdog);
      destroyEngines();
    };
  }, [activeStepIndex, enginePlan, playbackExhausted, isLive, resumePositionSec, destroyEngines, advanceToNextEngine]);

  // حفظ موضع التوقف كل 5 ثوانٍ للأفلام والمسلسلات والظهور في قسم "متابعة المشاهدة"
  useEffect(() => {
    progressTimerRef.current = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.paused || !mediaItem) return;
      savePlaybackProgress(
        profile?.id,
        mediaItem,
        video.currentTime || 0,
        isLive ? 0 : video.duration || 0
      );
    }, 5000);

    return () => {
      if (progressTimerRef.current) clearInterval(progressTimerRef.current);
    };
  }, [profile?.id, mediaItem, isLive]);

  // إخفاء شريط الأدوات تلقائياً أثناء المشاهدة النشطة
  useEffect(() => {
    if (!showControls || !isPlaying || playbackExhausted || showChannelDrawer || showExternalMenu) {
      return undefined;
    }
    const timer = setTimeout(() => setShowControls(false), 4500);
    return () => clearTimeout(timer);
  }, [showControls, isPlaying, playbackExhausted, showChannelDrawer, showExternalMenu]);

  const closeChannelOverlay = useCallback(() => {
    setShowChannelDrawer(false);
    setShowControls(true);
    setTimeout(() => {
      if (channelListBtnRef.current) focusElementNow(channelListBtnRef.current);
    }, 40);
  }, []);

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (showChannelDrawer) {
        closeChannelOverlay();
        return true;
      }
      if (showExternalMenu) {
        setShowExternalMenu(false);
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [backHandlerRef, showChannelDrawer, showExternalMenu, closeChannelOverlay]);

  // دعم أزرار ريموت الشاشات الذكية (TV D-Pad Navigation) داخل المشغل
  useEffect(() => {
    const handleKeyDown = (e) => {
      setShowControls(true);
      const video = videoRef.current;
      const code = e.keyCode || e.which;

      if (e.key === 'Escape' || e.key === 'Backspace' || code === 461 || code === 10009) {
        if (showChannelDrawer) {
          e.preventDefault();
          e.stopPropagation();
          closeChannelOverlay();
          return;
        }
        if (showExternalMenu) {
          e.preventDefault();
          setShowExternalMenu(false);
          return;
        }
        e.preventDefault();
        onClose();
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (document.activeElement && document.activeElement.tagName === 'BUTTON') {
          return;
        }
        e.preventDefault();
        if (video) {
          if (video.paused) video.play().catch(() => {});
          else video.pause();
        }
      } else if (e.key === 'MediaPlayPause' || code === 179 || code === 10252) {
        e.preventDefault();
        if (video) {
          if (video.paused) video.play().catch(() => {});
          else video.pause();
        }
      } else if (isLive && channelList.length > 1 && (e.key === 'PageUp' || code === 427 || code === 33)) {
        e.preventDefault();
        const idx = channelList.findIndex((c) => String(c.stream_id ?? c.id) === String(mediaItem?.stream_id ?? mediaItem?.id));
        const nextIdx = idx >= 0 ? (idx + 1) % channelList.length : 0;
        onSelectMedia?.(channelList[nextIdx]);
      } else if (isLive && channelList.length > 1 && (e.key === 'PageDown' || code === 428 || code === 34)) {
        e.preventDefault();
        const idx = channelList.findIndex((c) => String(c.stream_id ?? c.id) === String(mediaItem?.stream_id ?? mediaItem?.id));
        const prevIdx = idx >= 0 ? (idx - 1 + channelList.length) % channelList.length : 0;
        onSelectMedia?.(channelList[prevIdx]);
      } else if (isLive && channelList.length > 0 && /^[0-9]$/.test(e.key) && !showChannelDrawer) {
        e.preventDefault();
        setChannelDigits((prev) => {
          const next = (prev + e.key).slice(-4);
          if (digitTimerRef.current) clearTimeout(digitTimerRef.current);
          digitTimerRef.current = setTimeout(() => {
            const num = parseInt(next, 10);
            if (num >= 1 && num <= channelList.length) {
              onSelectMedia?.(channelList[num - 1]);
            }
            setChannelDigits('');
          }, 1400);
          return next;
        });
      } else if (!isLive && video && e.key === 'ArrowRight') {
        video.currentTime = Math.max(0, (video.currentTime || 0) - 10);
      } else if (!isLive && video && e.key === 'ArrowLeft') {
        video.currentTime = Math.min(video.duration || 0, (video.currentTime || 0) + 10);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLive, onClose, showChannelDrawer, showExternalMenu]);

  const togglePlayPause = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  const handleActivatePip = async () => {
    const video = videoRef.current;
    if (typeof window !== 'undefined' && window.AndroidBridge?.enterPiP) {
      window.AndroidBridge.enterPiP();
      return;
    }
    if (video && document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') {
      try {
        await video.requestPictureInPicture();
        return;
      } catch {
        // التبديل للنافذة العائمة داخل التطبيق عند تعذر PiP الخارجي
      }
    }
    onMinimizePip?.(mediaItem, video?.currentTime || 0);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const cycleAspectRatio = () => {
    const modes = ['contain', 'cover', 'fill'];
    const next = modes[(modes.indexOf(aspectMode) + 1) % modes.length];
    setAspectMode(next);
  };

  const handleCopyStreamLink = () => {
    if (!currentStreamUrl) return;
    try {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(currentStreamUrl);
      } else {
        const area = document.createElement('textarea');
        area.value = currentStreamUrl;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      // تجاهل
    }
  };

  const currentEpisodeIdx = useMemo(() => {
    if (!episodeList?.length || !mediaItem) return -1;
    return episodeList.findIndex((ep) => String(ep.id) === String(mediaItem.id));
  }, [episodeList, mediaItem]);

  const formatClock = (seconds) => {
    if (!Number.isFinite(seconds) || seconds <= 0) return '00:00';
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const objectFitClass =
    aspectMode === 'cover'
      ? 'object-cover'
      : aspectMode === 'fill'
      ? 'object-fill'
      : 'object-contain';

  return (
    <div
      ref={containerRef}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      onMouseMove={() => setShowControls(true)}
      onClick={() => setShowControls(true)}
      className="fixed inset-0 w-screen h-screen z-[9999] bg-black text-white flex flex-col justify-between select-none overflow-hidden"
    >
      {/* عنصر الفيديو الأساسي */}
      <video
        ref={videoRef}
        playsInline
        autoPlay
        controls={playbackExhausted}
        onPlay={() => {
          setIsPlaying(true);
          setIsBuffering(false);
        }}
        onPause={() => setIsPlaying(false)}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => setIsBuffering(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration || 0)}
        className={`absolute inset-0 w-full h-full bg-black ${objectFitClass}`}
      />

      {/* مؤشر التحميل والتبديل السلس بين المحركات */}
      {isBuffering && !playbackExhausted && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/55 -xs pointer-events-none">
          <div className="w-14 h-14 rounded-full border-4 border-amber-500/30 border-t-amber-500 animate-spin mb-3" />
          <p className="text-sm font-medium text-amber-400">{activeEngineLabel}</p>
          <p className="text-xs text-slate-300 mt-1">جاري تجهيز البث بأفضل مسار متاح...</p>
        </div>
      )}

      {/* شاشة الإنقاذ الأنيقة عند حظر المتصفح للبث مع زر المشغل الخارجي للـ APK */}
      {playbackExhausted && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/90  p-6"
        >
          <div className="max-w-md w-full bg-slate-900 border border-amber-500/30 rounded-2xl p-6 text-center shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-400 flex items-center justify-center mx-auto mb-4">
              <AlertCircle className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-bold text-white mb-2">
              تشغيل البث عبر مشغل الهاتف الأصلي
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed mb-5">
              يتطلب هذا البث تشغيلاً مباشراً خارج قيود المتصفح. يمكنك فتح القناة فوراً بضغطة واحدة في مشغل النظام أو VLC أو MX Player.
            </p>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() =>
                  launchExternalAndroidPlayer(
                    currentStreamUrl,
                    mediaItem?.name || 'AR Stream',
                    'systemChooser'
                  )
                }
                className="w-full py-3.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition focus-visible:ring-2 ring-white"
              >
                <Smartphone className="w-5 h-5" />
                <span>تشغيل عبر مشغل الهاتف (VLC / MX / Native)</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    launchExternalAndroidPlayer(currentStreamUrl, mediaItem?.name, 'vlcIntent')
                  }
                  className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold transition focus-visible:ring-2 ring-amber-500"
                >
                  فتح في VLC مباشرة
                </button>
                <button
                  type="button"
                  onClick={() =>
                    launchExternalAndroidPlayer(currentStreamUrl, mediaItem?.name, 'mxIntent')
                  }
                  className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-semibold transition focus-visible:ring-2 ring-amber-500"
                >
                  فتح في MX Player
                </button>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPlaybackExhausted(false);
                    setActiveStepIndex(0);
                    recoveryLockedRef.current = false;
                  }}
                  className="flex-1 py-2.5 px-3 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>إعادة المحاولة داخلياً</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyStreamLink}
                  className="flex-1 py-2.5 px-3 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5"
                >
                  {copiedUrl ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedUrl ? 'تم نسخ الرابط' : 'نسخ رابط البث'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* الشريط العلوي مع مراعاة APK Safe Area */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 14px)' }}
        className={`relative z-20 px-4 pb-4 bg-gradient-to-b from-black/85 via-black/45 to-transparent transition-opacity duration-300 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="tv-focusable p-2.5 rounded-xl bg-white/10 hover:bg-amber-500 hover:text-slate-950 transition focus:ring-4 focus:ring-amber-400"
              title="رجوع"
            >
              <ArrowRight className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {isLive && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-500/90 text-white">
                    <Radio className="w-3 h-3 animate-pulse" />
                    مباشر
                  </span>
                )}
                <h2 className="text-sm sm:text-base font-bold truncate">
                  {mediaItem?.name || mediaItem?.title || 'بث الفيديو'}
                </h2>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-300 mt-0.5">
                <span className="inline-flex items-center gap-1 text-amber-400">
                  <Cpu className="w-3.5 h-3.5" />
                  {activeEngineLabel}
                </span>
                {epgEntries[0]?.title && (
                  <span className="truncate opacity-80">• الآن: {epgEntries[0].title}</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* زر المشغل الخارجي لنسخة الأندرويد فقط */}
            {!IS_TV_BUILD && <div className="relative">
              <button
                type="button"
                onClick={() => setShowExternalMenu((v) => !v)}
                className="tv-focusable px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-500/40 text-base font-bold flex items-center gap-1.5 transition focus:ring-4 focus:ring-amber-400"
              >
                <Smartphone className="w-4 h-4" />
                <span className="hidden sm:inline">تشغيل عبر مشغل الهاتف (VLC / MX / Native)</span>
                <span className="sm:hidden">مشغل الهاتف</span>
              </button>

              {showExternalMenu && (
                <div className="absolute left-0 mt-2 w-64 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-2 z-40 space-y-1">
                  <a
                    href={intentTargets.systemChooser || '#'}
                    onClick={(e) => {
                      if (!intentTargets.systemChooser) e.preventDefault();
                      setShowExternalMenu(false);
                    }}
                    className="block w-full text-right px-3 py-2.5 rounded-xl hover:bg-amber-500/20 text-xs font-bold text-amber-300"
                  >
                    مشغل النظام الافتراضي (Android Intent)
                  </a>
                  <a
                    href={intentTargets.vlcIntent || '#'}
                    onClick={(e) => {
                      if (!intentTargets.vlcIntent) e.preventDefault();
                      setShowExternalMenu(false);
                    }}
                    className="block w-full text-right px-3 py-2 rounded-xl hover:bg-slate-800 text-xs text-slate-200"
                  >
                    تشغيل في تطبيق VLC Player
                  </a>
                  <a
                    href={intentTargets.mxIntent || '#'}
                    onClick={(e) => {
                      if (!intentTargets.mxIntent) e.preventDefault();
                      setShowExternalMenu(false);
                    }}
                    className="block w-full text-right px-3 py-2 rounded-xl hover:bg-slate-800 text-xs text-slate-200"
                  >
                    تشغيل في تطبيق MX Player
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyStreamLink}
                    className="w-full text-right px-3 py-2 rounded-xl hover:bg-slate-800 text-xs text-slate-300 flex items-center justify-between"
                  >
                    <span>{copiedUrl ? 'تم نسخ رابط البث المباشر' : 'نسخ رابط البث المباشر'}</span>
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>}

            {isLive && channelList.length > 1 && (
              <button
                ref={channelListBtnRef}
                id="ar-player-channels-btn"
                type="button"
                onClick={() => setShowChannelDrawer((v) => !v)}
                className={`tv-focusable px-4 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-200 hover:text-slate-950 border-2 border-amber-400/60 font-black flex items-center gap-2 transition focus:ring-4 focus:ring-white ${IS_TV_BUILD ? 'text-xl' : 'text-xs sm:text-sm'}`}
                title={lang === 'en' ? 'Channel List' : 'قائمة القنوات'}
              >
                <ListVideo className="w-6 h-6 shrink-0" />
                <span>{lang === 'en' ? 'Channels' : 'قائمة القنوات'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* بانر معلومات القناة لمدة 4 ثوانٍ عند التبديل (اسم القناة + EPG الآن والقادم) */}
      {showInfoBanner && isLive && !showChannelDrawer && (
        <div
          dir={lang === 'en' ? 'ltr' : 'rtl'}
          className="fixed bottom-28 left-8 right-8 z-30 max-w-3xl mx-auto rounded-3xl bg-[#0a0f1f]/95 border-2 border-amber-400/70 px-6 py-4 shadow-2xl pointer-events-none"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="text-2xl font-black text-white truncate">{mediaItem?.name || 'Live TV'}</div>
            <span className="px-3 py-1 rounded-xl bg-red-600 text-white text-xl font-black shrink-0">LIVE</span>
          </div>
          {epgEntries[0]?.title && (
            <div className="text-xl text-amber-300 font-bold mt-1 truncate">
              {lang === 'en' ? 'Now:' : 'الآن:'} {epgEntries[0].title}
            </div>
          )}
          {epgEntries[1]?.title && (
            <div className="text-xl text-slate-300 mt-0.5 truncate">
              {lang === 'en' ? 'Next:' : 'التالي:'} {epgEntries[1].title}
            </div>
          )}
        </div>
      )}

      {/* مؤشر إدخال رقم القناة عبر أرقام الريموت (0-9) */}
      {channelDigits && (
        <div className="fixed top-20 left-8 z-40 px-6 py-3 rounded-2xl bg-black/95 border-2 border-amber-400 text-amber-300 font-mono text-4xl font-black shadow-2xl">
          #{channelDigits}
        </div>
      )}

      {/* بانر العودة لآخر قناة */}
      {lastChToast && (
        <div className="fixed top-20 right-8 z-40 px-5 py-3 rounded-2xl bg-black/95 border-2 border-cyan-400 text-cyan-200 text-xl font-bold shadow-2xl">
          {lastChToast}
        </div>
      )}

      {/* قائمة القنوات الكاملة أثناء التشغيل المباشر (بدون إيقاف البث) */}
      <ChannelListOverlay
        isOpen={Boolean(showChannelDrawer && isLive)}
        channelList={channelList}
        currentChannel={mediaItem}
        lang={lang}
        onSelectChannel={(ch) => onSelectMedia?.(ch)}
        onClose={closeChannelOverlay}
      />

      {/* الشريط السفلي للتحكم بالمشغل مع مراعاة APK Safe Area */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 14px)' }}
        className={`relative z-20 px-4 pt-6 bg-gradient-to-t from-black/90 via-black/50 to-transparent transition-opacity duration-300 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* شريط التقدم الزمني للأفلام والمسلسلات */}
        {!isLive && duration > 0 && (
          <div className="mb-3 flex items-center gap-3">
            <span className="text-xs font-mono text-slate-300">{formatClock(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={Math.floor(duration)}
              value={Math.floor(currentTime)}
              onChange={(e) => {
                const nextTime = Number(e.target.value);
                if (videoRef.current) {
                  videoRef.current.currentTime = nextTime;
                }
                setCurrentTime(nextTime);
              }}
              className="flex-1 accent-amber-500 h-1.5 bg-white/25 rounded-lg cursor-pointer"
            />
            <span className="text-xs font-mono text-slate-300">{formatClock(duration)}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlayPause}
              className={`tv-focusable ${IS_TV_BUILD ? 'min-w-[75px] min-h-[75px] px-5 text-xl font-black' : 'p-3'} rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center justify-center gap-2 transition focus:ring-4 focus:ring-white`}
              title={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
            >
              {isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6" />}
              {IS_TV_BUILD && <span>{isPlaying ? (lang === 'en' ? 'Pause' : 'إيقاف') : (lang === 'en' ? 'Play' : 'تشغيل')}</span>}
            </button>

            {!isLive && (
              <>
                <button
                  type="button"
                  onClick={() => { if (videoRef.current) videoRef.current.currentTime = Math.max(0, (videoRef.current.currentTime || 0) - 10); }}
                  className={`tv-focusable ${IS_TV_BUILD ? 'min-w-[75px] min-h-[75px] px-4 text-xl' : 'px-3 py-2 text-xs'} rounded-2xl bg-white/10 hover:bg-white/20 font-black`}
                  title="-10s"
                >
                  -10s
                </button>
                <button
                  type="button"
                  onClick={() => { if (videoRef.current) videoRef.current.currentTime = Math.min(videoRef.current.duration || 0, (videoRef.current.currentTime || 0) + 10); }}
                  className={`tv-focusable ${IS_TV_BUILD ? 'min-w-[75px] min-h-[75px] px-4 text-xl' : 'px-3 py-2 text-xs'} rounded-2xl bg-white/10 hover:bg-white/20 font-black`}
                  title="+10s"
                >
                  +10s
                </button>
              </>
            )}

            {isLive && previousChannel && (
              <button
                type="button"
                onClick={() => {
                  const target = previousChannel;
                  setLastChToast(`${lang === 'en' ? 'Previous:' : 'آخر قناة:'} ${target.name}`);
                  setTimeout(() => setLastChToast(''), 2500);
                  onSelectMedia?.(target);
                }}
                className={`tv-focusable ${IS_TV_BUILD ? 'min-w-[75px] min-h-[75px] px-4 text-xl' : 'px-3 py-2 text-xs'} rounded-2xl bg-cyan-500/20 hover:bg-cyan-500 hover:text-slate-950 border border-cyan-400/50 text-cyan-200 font-black`}
                title={lang === 'en' ? 'Last Channel' : 'آخر قناة'}
              >
                {lang === 'en' ? 'Last CH' : 'آخر قناة'}
              </button>
            )}

            <button
              type="button"
              onClick={toggleMute}
              className="tv-focusable p-2.5 rounded-xl bg-white/10 hover:bg-white/20 transition focus:ring-4 focus:ring-amber-400"
              title="كتم / تشغيل الصوت"
            >
              {isMuted ? <VolumeX className="w-5 h-5 text-red-400" /> : <Volume2 className="w-5 h-5" />}
            </button>

            {/* أزرار الحلقة السابقة والتالية للمسلسلات */}
            {currentEpisodeIdx !== -1 && (
              <div className="flex items-center gap-1.5 mr-1">
                <button
                  type="button"
                  disabled={currentEpisodeIdx <= 0}
                  onClick={() => onSelectMedia?.(episodeList[currentEpisodeIdx - 1])}
                  className="tv-focusable p-2.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 transition focus:ring-4 focus:ring-amber-400"
                  title="الحلقة السابقة"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={currentEpisodeIdx >= episodeList.length - 1}
                  onClick={() => onSelectMedia?.(episodeList[currentEpisodeIdx + 1])}
                  className="tv-focusable p-2.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 transition focus:ring-4 focus:ring-amber-400"
                  title="الحلقة التالية"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* التبديل اليدوي بين محركات البث عند الرغبة */}
            {enginePlan.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  recoveryLockedRef.current = false;
                  setPlaybackExhausted(false);
                  setActiveStepIndex((idx) => (idx + 1) % enginePlan.length);
                }}
                className="tv-focusable px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-base font-bold flex items-center gap-1.5 transition focus:ring-4 focus:ring-amber-400"
                title="تغيير محرك البث"
              >
                <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                <span>تبديل المسار ({activeStepIndex + 1}/{enginePlan.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={cycleAspectRatio}
              className="tv-focusable px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-base font-bold transition focus:ring-4 focus:ring-amber-400"
            >
              الأبعاد: {aspectMode === 'contain' ? 'تلقائي' : aspectMode === 'cover' ? 'تكبير' : 'ملء الشاشة'}
            </button>

            <button
              type="button"
              onClick={handleActivatePip}
              className="tv-focusable px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-500/40 text-base font-bold flex items-center gap-1.5 transition focus:ring-4 focus:ring-amber-400"
              title="صورة داخل صورة (PiP)"
            >
              <PictureInPicture2 className="w-4 h-4" />
              <span>PiP</span>
            </button>

            {onMinimizePip && (
              <button
                type="button"
                onClick={() => onMinimizePip(mediaItem, videoRef.current?.currentTime || 0)}
                className="tv-focusable p-2.5 rounded-xl bg-white/10 hover:bg-white/20 transition focus:ring-4 focus:ring-amber-400"
                title="تصغير لنافذة عائمة داخل التطبيق"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={toggleFullscreen}
              className="tv-focusable p-2.5 rounded-xl bg-white/10 hover:bg-white/20 transition focus:ring-4 focus:ring-amber-400"
              title="ملء الشاشة"
            >
              <Maximize className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
