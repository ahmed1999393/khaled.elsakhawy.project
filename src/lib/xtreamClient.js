/**
 * AR Stream Player — Xtream Codes API Client & Demo Catalog
 * src/lib/xtreamClient.js
 *
 * يدير جميع عمليات المصادقة وجلب التصنيفات والقنوات والأفلام والمسلسلات ودليل البرامج (EPG)
 * عبر طبقة الاتصال الذكية (iptvConnection.js)، مع توفير كتالوج تجريبي متكامل يعمل ببث HLS حقيقي.
 */

import { normalizeServerUrl, smartRequestJson, smartRequestText } from './iptvConnection';

/**
 * بناء رابط player_api.php القياسي مع المعاملات المطلوبة
 */
export function buildPlayerApiUrl(profile, extraParams = {}) {
  const baseUrl = normalizeServerUrl(profile?.serverUrl || '');
  if (!baseUrl) {
    throw new Error('يرجى إدخال رابط سيرفر صحيح.');
  }

  const username = String(profile?.username || '').trim();
  const password = String(profile?.password || '').trim();

  if (!username || !password) {
    throw new Error('يرجى إدخال اسم المستخدم وكلمة المرور.');
  }

  const query = new URLSearchParams({
    username,
    password,
    ...extraParams,
  });

  return `${baseUrl}/player_api.php?${query.toString()}`;
}

/**
 * بيانات العرض التجريبي المدمجة (تستخدم روابط بث HLS قياسية عبر HTTPS للتجربة الفورية)
 */
export const DEMO_PROFILE = {
  id: 'demo-ar-stream',
  name: 'الباقة التجريبية (بث حي وأفلام)',
  serverUrl: 'http://demo.arstream.tv:8080',
  username: 'demo_user',
  password: 'demo_pass',
  isDemo: true,
};

export const DEMO_CATALOG = {
  userInfo: {
    username: 'demo_user',
    status: 'Active',
    exp_date: '1893456000',
    is_trial: '0',
    active_cons: '1',
    created_at: '1704067200',
    max_connections: '3',
    allowed_output_formats: ['m3u8', 'ts'],
  },
  serverInfo: {
    url: 'demo.arstream.tv',
    port: '8080',
    https_port: '8443',
    server_protocol: 'http',
    timezone: 'Asia/Riyadh',
  },
  liveCategories: [
    { category_id: 'news', category_name: 'الإخبارية المباشرة' },
    { category_id: 'sports', category_name: 'الرياضية HD' },
    { category_id: 'doc', category_name: 'الوثائقية والطبيعة' },
    { category_id: 'family', category_name: 'العائلة والترفيه' },
  ],
  liveStreams: [
    {
      num: 1,
      name: 'AR Live HD — البث الإخباري المباشر',
      stream_type: 'live',
      stream_id: 101,
      category_id: 'news',
      rating: '9.4',
      added: '1762000000',
      direct_url: 'https://cph-msl.akamaized.net/hls/live/2000341/test/master.m3u8',
      epg_now: 'تغطية إخبارية مباشرة على مدار الساعة',
    },
    {
      num: 2,
      name: 'AR Sports 1 FHD — الاستوديو التحليلي',
      stream_type: 'live',
      stream_id: 102,
      category_id: 'sports',
      rating: '9.6',
      added: '1762100000',
      direct_url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
      epg_now: 'البث الرياضي فائق الجودة 60fps',
    },
    {
      num: 3,
      name: 'AR Documentary 4K — عالم الطبيعة',
      stream_type: 'live',
      stream_id: 103,
      category_id: 'doc',
      rating: '9.2',
      added: '1761900000',
      direct_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      epg_now: 'رحلة استكشافية في الغابات المطيرة',
    },
    {
      num: 4,
      name: 'AR Cinema Live — روائع الخيال العلمي',
      stream_type: 'live',
      stream_id: 104,
      category_id: 'family',
      rating: '8.9',
      added: '1761800000',
      direct_url: 'https://test-streams.mux.dev/tos_ismc/main.m3u8',
      epg_now: 'عرض متواصل لأفلام الخيال والمغامرة',
    },
  ],
  vodCategories: [
    { category_id: 'scifi', category_name: 'أفلام الخيال العلمي' },
    { category_id: 'anim', category_name: 'أفلام التحريك العائلية' },
    { category_id: 'adult_locked', category_name: 'محتوى مقيد بقفل عائلي +18' },
  ],
  vodStreams: [
    {
      num: 1,
      name: 'دموع الفولاذ — Tears of Steel (نسخة المخرج)',
      stream_type: 'movie',
      stream_id: 201,
      category_id: 'scifi',
      container_extension: 'm3u8',
      rating: '8.8',
      added: '1762500000',
      year: '2024',
      duration_label: '12 دقيقة',
      plot: 'مجموعة من العلماء والمقاتلين في أمستردام المستقبلية يحاولون إنقاذ العالم من روبوتات عملاقة في تجربة سينمائية مفتوحة المصدر فائقة الدقة.',
      direct_url: 'https://test-streams.mux.dev/tos_ismc/main.m3u8',
    },
    {
      num: 2,
      name: 'مغامرة الأرنب العملاق — Big Buck Bunny FHD',
      stream_type: 'movie',
      stream_id: 202,
      category_id: 'anim',
      container_extension: 'm3u8',
      rating: '9.1',
      added: '1762400000',
      year: '2023',
      duration_label: '10 دقائق',
      plot: 'فيلم تحريك ثلاثي الأبعاد يروي مغامرة طريفة في الغابة بجودة بث متكيفة متعددة المستويات.',
      direct_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    },
    {
      num: 3,
      name: 'عرض فحص التزامن الصوتي والمرئي — BipBop Master',
      stream_type: 'movie',
      stream_id: 203,
      category_id: 'adult_locked',
      isAdult: true,
      container_extension: 'm3u8',
      rating: '8.3',
      added: '1762200000',
      year: '2025',
      duration_label: '30 دقيقة',
      plot: 'نموذج مقيد لاختبار نظام الرمز السري لقفل الأطفال (PIN) المكون من 4 أرقام قبل السماح بفتح التصنيف أو التشغيل.',
      direct_url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
    },
  ],
  seriesCategories: [
    { category_id: 'tech_series', category_name: 'مسلسلات الوثائقيات والتقنية' },
    { category_id: 'adv_series', category_name: 'مسلسلات المغامرات' },
  ],
  seriesList: [
    {
      num: 1,
      name: 'سلسلة آفاق المستقبل (Future Horizons)',
      series_id: 301,
      category_id: 'tech_series',
      rating: '9.3',
      last_modified: '1762600000',
      releaseDate: '2025',
      plot: 'سلسلة وثائقية قصيرة تستعرض تقنيات البث الحديثة وهندسة الفضاء والذكاء الاصطناعي عبر مواسم متتالية.',
      episodesBySeason: {
        '1': [
          {
            id: 30101,
            episode_num: 1,
            season: 1,
            title: 'الحلقة 1: انطلاق البث الرقمي المتكيف',
            container_extension: 'm3u8',
            duration: '09:56',
            direct_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
          },
          {
            id: 30102,
            episode_num: 2,
            season: 1,
            title: 'الحلقة 2: مواجهة الآلات في أمستردام',
            container_extension: 'm3u8',
            duration: '12:14',
            direct_url: 'https://test-streams.mux.dev/tos_ismc/main.m3u8',
          },
        ],
        '2': [
          {
            id: 30201,
            episode_num: 1,
            season: 2,
            title: 'الحلقة 1: معايير الترميز الحديثة fMP4',
            container_extension: 'm3u8',
            duration: '18:00',
            direct_url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
          },
        ],
      },
    },
    {
      num: 2,
      name: 'يوميات الطبيعة الحية (Wild Chronicles)',
      series_id: 302,
      category_id: 'adv_series',
      rating: '8.9',
      last_modified: '1762300000',
      releaseDate: '2024',
      plot: 'رحلات ميدانية مصورة بدقة عالية عبر القارات لرصد الحياة البرية.',
      episodesBySeason: {
        '1': [
          {
            id: 30301,
            episode_num: 1,
            season: 1,
            title: 'الحلقة 1: الصباح في المروج الخضراء',
            container_extension: 'm3u8',
            duration: '09:56',
            direct_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
          },
        ],
      },
    },
  ],
};

/**
 * 1. التحقق من الحساب وتسجيل الدخول (Authenticate)
 */
export async function authenticateXtreamAccount(profile) {
  if (profile?.isDemo) {
    return {
      userInfo: DEMO_CATALOG.userInfo,
      serverInfo: DEMO_CATALOG.serverInfo,
      transport: 'demo-local',
      normalizedUrl: normalizeServerUrl(profile.serverUrl),
    };
  }

  const normalizedUrl = normalizeServerUrl(profile?.serverUrl);
  const apiUrl = buildPlayerApiUrl({ ...profile, serverUrl: normalizedUrl });
  const { data, transport, usedProxy } = await smartRequestJson(apiUrl);

  const userInfo = data?.user_info;
  if (!userInfo || Number(userInfo.auth) === 0) {
    throw new Error('بيانات الاشتراك غير صحيحة أو انتهت صلاحية الحساب.');
  }

  if (userInfo.status && String(userInfo.status).toLowerCase() === 'expired') {
    throw new Error('انتهت صلاحية هذا الاشتراك لدى مزود الخدمة.');
  }

  return {
    userInfo,
    serverInfo: data?.server_info || {},
    transport,
    usedProxy,
    normalizedUrl,
  };
}

/**
 * 2. جلب الكتالوج الكامل أو حسب القسم (Live / VOD / Series)
 */
const sectionCatalogCache = new Map();
const seriesDetailsCache = new Map();

const m3uMemoryCache = new Map();

export function cacheM3uItemsInMemory(profileId, items) {
  if (profileId && Array.isArray(items)) {
    m3uMemoryCache.set(String(profileId), items);
  }
}

export function clearCatalogCache(profileId = null) {
  if (profileId) m3uMemoryCache.delete(String(profileId)); else m3uMemoryCache.clear();
  if (!profileId) {
    sectionCatalogCache.clear();
    seriesDetailsCache.clear();
    return;
  }
  for (const k of Array.from(sectionCatalogCache.keys())) {
    if (k.startsWith(`${profileId}:`)) sectionCatalogCache.delete(k);
  }
  for (const k of Array.from(seriesDetailsCache.keys())) {
    if (k.startsWith(`${profileId}:`)) seriesDetailsCache.delete(k);
  }
}

export async function fetchSectionCatalog(profile, section = 'live', forceRefresh = false) {
  const cacheKey = `${profile?.id || 'default'}:${section}`;
  if (!forceRefresh && sectionCatalogCache.has(cacheKey)) {
    return sectionCatalogCache.get(cacheKey);
  }
  const isM3uProfile =
    profile?.type === 'm3u' ||
    profile?.type === 'm3u_url' ||
    profile?.type === 'm3u_file' ||
    Boolean(profile?.m3uUrl && !profile?.username);

  if (isM3uProfile) {
    const pid = String(profile.id || 'm3u');
    let allItems =
      (!forceRefresh && m3uMemoryCache.get(pid)) ||
      (Array.isArray(profile.customItems) && profile.customItems.length > 0 ? profile.customItems : null);

    if (!allItems || forceRefresh) {
      const targetM3uUrl = profile.m3uUrl || profile.serverUrl || '';
      if (targetM3uUrl) {
        const resTxt = await smartRequestText(targetM3uUrl);
        allItems = parseM3uContent(resTxt?.text || '');
        if (allItems.length > 0) {
          m3uMemoryCache.set(pid, allItems);
        }
      }
    }
    allItems = Array.isArray(allItems) ? allItems : [];
    const filtered = allItems.filter((item) => {
      const mt = item.mediaType || 'live';
      if (section === 'vod') return mt === 'vod';
      if (section === 'series') return mt === 'series';
      return mt === 'live';
    });
    const catSet = new Map();
    filtered.forEach((item) => {
      const cid = item.category_id || 'عام';
      if (!catSet.has(cid)) {
        catSet.set(cid, { category_id: cid, category_name: item.category_name || cid });
      }
    });
    const result = {
      categories: Array.from(catSet.values()),
      items: filtered,
      transport: 'm3u-direct',
    };
    sectionCatalogCache.set(cacheKey, result);
    return result;
  }

  if (profile?.isDemo) {
    if (section === 'vod') {
      return {
        categories: DEMO_CATALOG.vodCategories,
        items: DEMO_CATALOG.vodStreams.map((item) => ({ ...item, mediaType: 'vod' })),
      };
    }
    if (section === 'series') {
      return {
        categories: DEMO_CATALOG.seriesCategories,
        items: DEMO_CATALOG.seriesList.map((item) => ({ ...item, mediaType: 'series' })),
      };
    }
    return {
      categories: DEMO_CATALOG.liveCategories,
      items: DEMO_CATALOG.liveStreams.map((item) => ({ ...item, mediaType: 'live' })),
    };
  }

  const actionMap = {
    live: { catAction: 'get_live_categories', listAction: 'get_live_streams', mediaType: 'live' },
    vod: { catAction: 'get_vod_categories', listAction: 'get_vod_streams', mediaType: 'vod' },
    series: { catAction: 'get_series_categories', listAction: 'get_series', mediaType: 'series' },
  };

  const target = actionMap[section] || actionMap.live;
  const categoriesUrl = buildPlayerApiUrl(profile, { action: target.catAction });
  const streamsUrl = buildPlayerApiUrl(profile, { action: target.listAction });

  const [catRes, listRes] = await Promise.all([
    smartRequestJson(categoriesUrl),
    smartRequestJson(streamsUrl),
  ]);

  const categories = Array.isArray(catRes.data) ? catRes.data : [];
  const rawItems = Array.isArray(listRes.data) ? listRes.data : [];

  // تقليل استهلاك الذاكرة بنسبة 75% على شاشات أندرويد (الاحتفاظ بالحقول المطلوبة فقط لمنع خروج التطبيق OOM)
  const items = rawItems.map((entry) => ({
    id: entry.stream_id ?? entry.series_id ?? entry.id,
    stream_id: entry.stream_id,
    series_id: entry.series_id,
    name: entry.name || entry.title || '',
    category_id: entry.category_id,
    stream_icon: entry.stream_icon || '',
    cover: entry.cover || '',
    rating: entry.rating || '',
    container_extension: entry.container_extension || '',
    mediaType: target.mediaType,
  }));

  const payload = {
    categories,
    items,
    transport: listRes.transport,
  };
  if (typeof window !== 'undefined' && window.AndroidBridge && sectionCatalogCache.size >= 1) {
    sectionCatalogCache.clear();
  }
  sectionCatalogCache.set(cacheKey, payload);
  return payload;
}

/**
 * 3. جلب تفاصيل الفيلم (VOD Info)
 */
export async function fetchVodDetails(profile, vodId) {
  if (profile?.isDemo) {
    const found = DEMO_CATALOG.vodStreams.find(
      (m) => String(m.stream_id) === String(vodId)
    );
    return {
      info: {
        plot: found?.plot || '',
        rating: found?.rating || '',
        releasedate: found?.year || '',
        duration: found?.duration_label || '',
      },
      movie_data: found || {},
    };
  }

  const url = buildPlayerApiUrl(profile, {
    action: 'get_vod_info',
    vod_id: String(vodId),
  });
  const { data } = await smartRequestJson(url);
  return data || {};
}

/**
 * 4. جلب تفاصيل وحلقات المسلسل (Series Info)
 */
export async function fetchSeriesDetails(profile, seriesId) {
  const sKey = `${profile?.id || 'default'}:${seriesId}`;
  if (seriesDetailsCache.has(sKey)) {
    return seriesDetailsCache.get(sKey);
  }
  if (profile?.isDemo) {
    const found = DEMO_CATALOG.seriesList.find(
      (s) => String(s.series_id) === String(seriesId)
    );
    return {
      info: found || {},
      episodes: found?.episodesBySeason || {},
    };
  }

  const url = buildPlayerApiUrl(profile, {
    action: 'get_series_info',
    series_id: String(seriesId),
  });
  const { data } = await smartRequestJson(url);
  const serPayload = {
    info: data?.info || {},
    episodes: data?.episodes || {},
  };
  seriesDetailsCache.set(sKey, serPayload);
  return serPayload;
}

/**
 * 5. جلب دليل البرامج المختصر للقناة المباشرة (Short EPG)
 */
export async function fetchChannelShortEpg(profile, streamId, limit = 4) {
  if (profile?.isDemo) {
    const found = DEMO_CATALOG.liveStreams.find(
      (s) => String(s.stream_id) === String(streamId)
    );
    return found?.epg_now ? [{ title: found.epg_now, isPlainText: true }] : [];
  }

  try {
    const url = buildPlayerApiUrl(profile, {
      action: 'get_short_epg',
      stream_id: String(streamId),
      limit: String(limit),
    });
    const { data } = await smartRequestJson(url);
    const listings = Array.isArray(data?.epg_listings) ? data.epg_listings : [];
    return listings.map((entry) => {
      let decodedTitle = entry.title || '';
      try {
        decodedTitle = decodeURIComponent(escape(atob(entry.title)));
      } catch {
        decodedTitle = entry.title || '';
      }
      return {
        ...entry,
        title: decodedTitle,
      };
    });
  } catch {
    return [];
  }
}

/**
 * 6. محلل ملفات M3U / M3U8 النصية للاستيراد السريع
 */
export function parseM3uContent(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];
  const lines = rawText.split(/\r?\n/);
  const items = [];
  let pendingMeta = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
      const commaIdx = line.lastIndexOf(',');
      const title = commaIdx !== -1 ? line.slice(commaIdx + 1).trim() : `قناة ${items.length + 1}`;
      pendingMeta = {
        name: title || `قناة ${items.length + 1}`,
        categoryName: groupMatch?.[1]?.trim() || 'قنوات مستوردة',
        stream_icon: logoMatch?.[1]?.trim() || '',
      };
    } else if (!line.startsWith('#') && /^https?:\/\//i.test(line)) {
      const lower = line.toLowerCase();
      const isVod = /\.(mp4|mkv|avi)(\?|$)/i.test(lower);
      const extMatch = lower.match(/\.([a-z0-9]{2,4})(?:\?|$)/);
      items.push({
        stream_id: `m3u_${items.length + 1}`,
        name: pendingMeta?.name || `بث ${items.length + 1}`,
        category_id: pendingMeta?.categoryName || 'قنوات مستوردة',
        category_name: pendingMeta?.categoryName || 'قنوات مستوردة',
        stream_icon: pendingMeta?.stream_icon || '',
        direct_url: line,
        mediaType: isVod ? 'vod' : 'live',
        container_extension: extMatch ? extMatch[1] : 'm3u8',
        rating: '8.5',
        added: String(Math.floor(Date.now() / 1000) - items.length),
      });
      pendingMeta = null;
    }
  }

  return items;
}
