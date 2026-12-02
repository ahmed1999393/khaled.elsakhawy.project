/**
 * AR Stream Player — Playback Routes & Android Intent Builder
 * src/lib/playbackRoutes.js
 *
 * مسؤولة عن توليد مسارات البث القياسية والاحتياطية لقنوات البث الحي والأفلام والمسلسلات،
 * بالإضافة إلى بناء روابط Android Intent لتشغيل القنوات عبر مشغلات الهاتف (VLC / MX / Native).
 */

import { normalizeServerUrl } from './iptvConnection';

/**
 * استخراج الامتداد النظيف للملف (مثل mp4 أو mkv) مع قيمة افتراضية آمنة
 */
export function sanitizeContainerExtension(ext, fallback = 'mp4') {
  if (!ext || typeof ext !== 'string') return fallback;
  const cleaned = ext.trim().replace(/^\.+/, '').toLowerCase();
  if (!cleaned || !/^[a-z0-9]{2,5}$/.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

/**
 * بناء مسارات البث المباشر (Live TV)
 * المسار 1: HLS (.m3u8) للتوافق الواسع مع hls.js وHTML5
 * المسار 2: MPEG-TS (.ts) للتشغيل الفوري عبر mpegts.js أو المشغلات الخارجية
 * المسار 3: المسار المختصر التقليدي لبعض لوحات Xtream القديمة
 */
export function buildLivePlaybackRoutes(profile, stream) {
  if (stream?.direct_url) {
    const isTs = /\.ts(\?|$)/i.test(stream.direct_url);
    return [
      {
        id: 'direct-primary',
        url: stream.direct_url,
        format: isTs ? 'mpegts' : 'hls',
        label: isTs ? 'بث مباشر MPEG-TS' : 'بث مباشر HLS',
      },
    ];
  }

  const baseUrl = normalizeServerUrl(profile?.serverUrl || '');
  const username = encodeURIComponent(String(profile?.username || '').trim());
  const password = encodeURIComponent(String(profile?.password || '').trim());
  const streamId = stream?.stream_id ?? stream?.id;

  if (!baseUrl || !username || !password || streamId === undefined || streamId === null) {
    return [];
  }

  return [
    {
      id: 'live-hls',
      url: `${baseUrl}/live/${username}/${password}/${streamId}.m3u8`,
      format: 'hls',
      label: 'HLS (.m3u8)',
    },
    {
      id: 'live-ts',
      url: `${baseUrl}/live/${username}/${password}/${streamId}.ts`,
      format: 'mpegts',
      label: 'MPEG-TS (.ts)',
    },
    {
      id: 'live-raw',
      url: `${baseUrl}/${username}/${password}/${streamId}`,
      format: 'mpegts',
      label: 'Direct Stream',
    },
  ];
}

/**
 * بناء مسارات الأفلام (VOD) باستخدام الامتداد الفعلي القادم من السيرفر (container_extension)
 */
export function buildVodPlaybackRoutes(profile, vodItem) {
  if (vodItem?.direct_url) {
    const ext = sanitizeContainerExtension(vodItem.container_extension, 'mp4');
    return [
      {
        id: 'vod-direct',
        url: vodItem.direct_url,
        format: ext === 'm3u8' ? 'hls' : 'native',
        extension: ext,
        label: `VOD (.${ext.toUpperCase()})`,
      },
    ];
  }

  const baseUrl = normalizeServerUrl(profile?.serverUrl || '');
  const username = encodeURIComponent(String(profile?.username || '').trim());
  const password = encodeURIComponent(String(profile?.password || '').trim());
  const streamId = vodItem?.stream_id ?? vodItem?.id;
  const ext = sanitizeContainerExtension(
    vodItem?.container_extension || vodItem?.movie_data?.container_extension,
    'mp4'
  );

  if (!baseUrl || !username || !password || streamId === undefined || streamId === null) {
    return [];
  }

  const routes = [
    {
      id: `vod-${ext}`,
      url: `${baseUrl}/movie/${username}/${password}/${streamId}.${ext}`,
      format: ext === 'm3u8' ? 'hls' : 'native',
      extension: ext,
      label: `ملف أصلي (.${ext.toUpperCase()})`,
    },
  ];

  // إضافة مسار HLS احتياطي إذا كان الامتداد mkv لتسهيل التشغيل في بعض شاشات الويب إن وفره السيرفر
  if (ext !== 'mp4') {
    routes.push({
      id: 'vod-mp4-fallback',
      url: `${baseUrl}/movie/${username}/${password}/${streamId}.mp4`,
      format: 'native',
      extension: 'mp4',
      label: 'مسار بديل (.MP4)',
    });
  }

  return routes;
}

/**
 * بناء مسارات حلقات المسلسلات (Series Episodes) باستخدام container_extension الفعلي
 */
export function buildSeriesEpisodeRoutes(profile, episode) {
  if (episode?.direct_url) {
    const ext = sanitizeContainerExtension(episode.container_extension, 'mp4');
    return [
      {
        id: 'series-direct',
        url: episode.direct_url,
        format: ext === 'm3u8' ? 'hls' : 'native',
        extension: ext,
        label: `حلقة (.${ext.toUpperCase()})`,
      },
    ];
  }

  const baseUrl = normalizeServerUrl(profile?.serverUrl || '');
  const username = encodeURIComponent(String(profile?.username || '').trim());
  const password = encodeURIComponent(String(profile?.password || '').trim());
  const episodeId = episode?.id ?? episode?.stream_id;
  const ext = sanitizeContainerExtension(episode?.container_extension, 'mp4');

  if (!baseUrl || !username || !password || episodeId === undefined || episodeId === null) {
    return [];
  }

  return [
    {
      id: `series-${ext}`,
      url: `${baseUrl}/series/${username}/${password}/${episodeId}.${ext}`,
      format: ext === 'm3u8' ? 'hls' : 'native',
      extension: ext,
      label: `حلقة أصلية (.${ext.toUpperCase()})`,
    },
  ];
}

/**
 * نقطة موحدة لتوليد مسارات التشغيل لأي عنصر (live | vod | series)
 */
export function resolveMediaPlaybackRoutes(profile, mediaItem) {
  if (!mediaItem) return [];
  const mediaType = mediaItem.mediaType || mediaItem.stream_type || 'live';

  if (mediaType === 'vod' || mediaType === 'movie') {
    return buildVodPlaybackRoutes(profile, mediaItem);
  }
  if (mediaType === 'series' || mediaType === 'episode') {
    return buildSeriesEpisodeRoutes(profile, mediaItem);
  }
  return buildLivePlaybackRoutes(profile, mediaItem);
}

/**
 * توليد روابط Android Intent لتشغيل البث في مشغل النظام أو VLC أو MX Player بضغطة واحدة
 * الصيغة القياسية:
 * intent://${urlWithoutProtocol}#Intent;scheme=http;type=video/*;end
 */
export function buildAndroidIntentTargets(streamUrl, mediaTitle = 'AR Stream Player') {
  if (!streamUrl || typeof streamUrl !== 'string') {
    return {
      systemChooser: '',
      vlcIntent: '',
      mxIntent: '',
      directUrl: '',
    };
  }

  const isHttps = /^https:\/\//i.test(streamUrl.trim());
  const scheme = isHttps ? 'https' : 'http';
  const urlWithoutProtocol = streamUrl.trim().replace(/^https?:\/\//i, '');
  const encodedTitle = encodeURIComponent(mediaTitle);

  return {
    // الصيغة القياسية المطلوبة لفتح قائمة مشغلات الهاتف (VLC / MX / Native Video Player)
    systemChooser: `intent://${urlWithoutProtocol}#Intent;scheme=${scheme};type=video/*;S.title=${encodedTitle};end`,
    // فتح مباشر في تطبيق VLC for Android إن كان مثبتاً
    vlcIntent: `intent://${urlWithoutProtocol}#Intent;package=org.videolan.vlc;scheme=${scheme};type=video/*;S.title=${encodedTitle};end`,
    // فتح مباشر في تطبيق MX Player إن كان مثبتاً
    mxIntent: `intent://${urlWithoutProtocol}#Intent;package=com.mxtech.videoplayer.ad;scheme=${scheme};type=video/*;S.title=${encodedTitle};end`,
    directUrl: streamUrl.trim(),
  };
}

/**
 * فتح رابط البث في مشغل الهاتف الخارجي بأمان
 */
export function launchExternalAndroidPlayer(streamUrl, mediaTitle = 'AR Stream Player', target = 'systemChooser') {
  const intents = buildAndroidIntentTargets(streamUrl, mediaTitle);
  const intentUrl = intents[target] || intents.systemChooser;
  if (!intentUrl) return false;

  try {
    if (typeof window !== 'undefined' && window.AndroidBridge?.openExternalPlayer) {
      window.AndroidBridge.openExternalPlayer(streamUrl, mediaTitle);
      return true;
    }
    window.location.href = intentUrl;
    return true;
  } catch {
    return false;
  }
}
