/**
 * AR TV Player v2.1 — Pixel-Matched Horizontal Landscape Browser (VOD / LIVE TV / SERIES / EPG / Multi-Screen)
 * src/pages/Browser.jsx
 *
 * مطابق تماماً للتصميم المعتمد:
 * - شريط علوي: شعار AR TV + اسم القسم + أيقونات البحث والحساب والساعة الحية + مسار التصفح (VOD > Category)
 * - قائمة جانبية زجاجية للتصنيفات (ALL, Categories..., Favorites) بتوهج برتقالي عند التحديد
 * - شريط بحث + أزرار الترتيب + عداد العناصر
 * - شبكة بطاقات أفقية (4 أعمدة) بشارة التقييم (★ 8.5) وشارة الجودة (4K / HD) وتوهج أزرق/برتقالي
 * - شريط سفلي: تاريخ الانتهاء + تلميحات (Search | Back | Info) + رابط الموقع
 */

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Search,
  User,
  SlidersHorizontal,
  Filter,
  Star,
  Lock,
  Play,
  ArrowLeft,
  Info,
  Loader2,
  RefreshCw,
  Sun,
  Moon,
} from 'lucide-react';
import EpgGuide from './EpgGuide';
import MultiScreen from './MultiScreen';
import LivePreviewPanel from '../components/LivePreviewPanel';
import {
  FAVORITES_ENABLED,
  SidebarFavoritesButton,
  CardFavoriteHeartButton,
} from '@favorite-ui';
import { formatAppLicenseInfo, formatServerExpiryInfo } from '../lib/subscriptionInfo';
import { focusElementNow } from '../lib/tvRemoteNav';
import { fetchSectionCatalog, fetchSeriesDetails } from '../lib/xtreamClient';
import {
  buildMediaKey,
  isAdultRestrictedItem,
  getParentalSettings,
  getContinueWatchingList,
  getRecentChannels,
  recordRecentChannel,
  getHiddenCategories,
  toggleHiddenCategory,
  clearHiddenCategories,
  getPinnedCategories,
  togglePinnedCategory,
  getWatchedEpisodes,
  markEpisodeWatched,
} from '../lib/storageStore';

export default function Browser({
  profile,
  appLicense,
  remoteConfig,
  initialNav = 'vod',
  uiPrefs,
  favoritesMap = {},
  backHandlerRef,
  onFavAction,
  onPlayMedia,
  onToggleTheme,
  onOpenSettings,
  onSwitchServer,
  onReturnHome,
  autoFocusSearch = false,
  onConsumeAutoFocusSearch,
}) {
  const [activeNav, setActiveNav] = useState(!FAVORITES_ENABLED && initialNav === 'favorites' ? 'vod' : (initialNav || 'vod'));
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [hiddenCats, setHiddenCats] = useState(() => getHiddenCategories(profile?.id));
  const [pinnedCats, setPinnedCats] = useState(() => getPinnedCategories(profile?.id));
  const [watchedEps, setWatchedEps] = useState(() => getWatchedEpisodes(profile?.id));
  const [voiceListening, setVoiceListening] = useState(false);
  const recentChannels = useMemo(() => getRecentChannels(profile?.id), [profile?.id, activeNav, selectedCategory]);
  const continueItems = useMemo(
    () => getContinueWatchingList(profile?.id).filter((x) => (activeNav === 'series' ? x.mediaType === 'series' : x.mediaType === 'vod')),
    [profile?.id, activeNav, selectedCategory]
  ); // 'newest' | 'name' | 'rating'
  const [searchQuery, setSearchQuery] = useState('');
  const focusSearchBox = useCallback(() => {
    setSelectedCategory('all');
    setTimeout(() => {
      const el = document.getElementById('ar-media-search');
      if (el) {
        el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        el.focus();
        try { el.click(); } catch {}
      }
    }, 120);
  }, []);

  useEffect(() => {
    if (autoFocusSearch) {
      focusSearchBox();
      onConsumeAutoFocusSearch?.();
    }
  }, [autoFocusSearch, focusSearchBox, onConsumeAutoFocusSearch]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [focusedId, setFocusedId] = useState(null);
  const [previewChannel, setPreviewChannel] = useState(null);
  const [visibleLimit, setVisibleLimit] = useState(36);
  const [selectedSeries, setSelectedSeries] = useState(null);
  const [seriesDetails, setSeriesDetails] = useState(null);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [activeSeasonKey, setActiveSeasonKey] = useState('1');
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  );

  const [pinPromptTarget, setPinPromptTarget] = useState(null);
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState('');
  const [unlockedSession, setUnlockedSession] = useState(false);
  const isDark = uiPrefs?.theme !== 'light';

  useEffect(() => {
    const id = setInterval(() => {
      setClockText(new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }));
    }, 15000);
    return () => clearInterval(id);
  }, []);

  const loadCatalog = useCallback(async (forceRefresh = false) => {
    if (!profile || (FAVORITES_ENABLED && activeNav === 'favorites')) return;
    const sectionKey = activeNav === 'epg' || activeNav === 'multiscreen' ? 'live' : activeNav;
    if (forceRefresh || items.length === 0) setIsLoading(true);
    setLoadError('');
    try {
      const res = await fetchSectionCatalog(profile, sectionKey, forceRefresh);
      setCategories(res.categories || []);
      setItems(res.items || []);
    } catch (err) {
      setLoadError(err?.message || 'تعذر تحميل المحتوى من السيرفر.');
      setCategories([]);
      setItems([]);
    } finally {
      setIsLoading(false);
    }
  }, [profile, activeNav]);

  useEffect(() => {
    setSelectedCategory('all');
    setVisibleLimit(36);
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    setVisibleLimit(36);
  }, [selectedCategory, searchQuery, sortBy]);

  // إيقاف المعاينة عند الخروج من LIVE TV أو تغيير التصنيف لتخفيف استهلاك الذاكرة على الشاشات
  useEffect(() => {
    setPreviewChannel(null);
  }, [activeNav, selectedCategory]);

  // تسجيل زر الرجوع الذكي: PIN -> البحث -> التصنيف -> العودة للشاشة الرئيسية HomeHub
  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (pinPromptTarget) {
        setPinPromptTarget(null);
        return true;
      }
      if (selectedSeries) {
        setSelectedSeries(null);
        setSeriesDetails(null);
        return true;
      }
      if (searchQuery.trim()) {
        setSearchQuery('');
        return true;
      }
      if (selectedCategory !== 'all') {
        setSelectedCategory('all');
        setTimeout(() => focusElementNow(document.getElementById('ar-cat-all')), 50);
        return true;
      }
      return false; // يدع App.jsx يرجع إلى HomeHub ذات الـ 4 بطاقات
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [backHandlerRef, pinPromptTarget, selectedSeries, searchQuery, selectedCategory]);

  const sectionTitleMap = {
    live: 'LIVE TV',
    vod: 'VOD',
    series: 'SERIES',
    epg: 'EPG GUIDE',
    multiscreen: 'MULTI-SCREEN',
    favorites: 'FAVORITES',
  };
  const sectionTitle = sectionTitleMap[activeNav] || 'VOD';

  const activeCategoryName = useMemo(() => {
    if (selectedCategory === 'all') return 'ALL';
    if (FAVORITES_ENABLED && selectedCategory === 'favorites') return 'Favorites';
    const found = categories.find((c) => String(c.category_id) === String(selectedCategory));
    return found?.category_name || 'ALL';
  }, [selectedCategory, categories]);

  const categoryCounts = useMemo(() => {
    const map = {};
    for (const it of items) {
      const cid = String(it.category_id ?? '');
      if (cid) map[cid] = (map[cid] || 0) + 1;
    }
    return map;
  }, [items]);

  const favoritesCount = useMemo(() => {
    if (!FAVORITES_ENABLED) return 0;
    let cnt = 0;
    for (const it of items) {
      if (favoritesMap[buildMediaKey(profile?.id, it)]) cnt++;
    }
    return cnt;
  }, [items, favoritesMap, profile?.id]);

  const displayedItems = useMemo(() => {
    let list = items;
    if (FAVORITES_ENABLED && (activeNav === 'favorites' || selectedCategory === 'favorites')) {
      const favEntries = Object.values(favoritesMap || {});
      list = favEntries.length > 0 ? favEntries : items.filter((it) => Boolean(favoritesMap[buildMediaKey(profile?.id, it)]));
    } else if (selectedCategory !== 'all') {
      list = items.filter((it) => String(it.category_id) === String(selectedCategory));
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((it) => String(it.name || '').toLowerCase().includes(q));
    }

    const sorted = [...list];
    if (sortBy === 'name') {
      sorted.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    } else if (sortBy === 'rating') {
      sorted.sort((a, b) => parseFloat(b.rating || 0) - parseFloat(a.rating || 0));
    }
    return sorted;
  }, [items, activeNav, selectedCategory, favoritesMap, profile?.id, searchQuery, sortBy]);

  const openSeriesSeasonsView = async (seriesItem) => {
    setSelectedSeries(seriesItem);
    setSeriesDetails(null);
    setLoadingSeries(true);
    try {
      const sid = seriesItem.series_id ?? seriesItem.stream_id ?? seriesItem.id;
      const details = await fetchSeriesDetails(profile, sid);
      const epsObj = details?.episodes || {};
      const seasonKeys = Object.keys(epsObj).sort((a, b) => Number(a) - Number(b));
      setSeriesDetails(details);
      setActiveSeasonKey(seasonKeys[0] || '1');
    } catch {
      setSeriesDetails({ info: {}, episodes: {} });
    } finally {
      setLoadingSeries(false);
    }
  };

  const handleOpenItem = (item) => {
    const parental = getParentalSettings();
    if (parental.enabled && parental.pin && !unlockedSession && isAdultRestrictedItem(item)) {
      setPinPromptTarget(item);
      setPinEntry('');
      setPinError('');
      return;
    }
    const isSeries =
      activeNav === 'series' ||
      item.mediaType === 'series' ||
      (item.series_id !== undefined && item.series_id !== null && !item.episode_num);
    if (isSeries) {
      openSeriesSeasonsView(item);
      return;
    }
    if (activeNav === 'live') { recordRecentChannel(profile?.id, item); }
    const catLookup = new Map(categories.map((c) => [String(c.category_id), c.category_name]));
    const enrichedList = displayedItems.map((ch) => (
      ch.category_name ? ch : { ...ch, category_name: catLookup.get(String(ch.category_id)) || '' }
    ));
    onPlayMedia(item, 0, enrichedList, []);
  };

  const cycleSort = () => {
    setSortBy((prev) => (prev === 'newest' ? 'rating' : prev === 'rating' ? 'name' : 'newest'));
  };

  const appLicInfo = formatAppLicenseInfo(appLicense);
  const serverExpInfo = formatServerExpiryInfo(profile);
  const websiteFooter = remoteConfig?.websiteFooter || 'www.ar-stream-player.com';

  // Auto-focus first episode (or back button) cleanly when Series screen opens or season changes
  useEffect(() => {
    if (!selectedSeries || loadingSeries) return;
    const t = setTimeout(() => {
      const target =
        document.getElementById('ar-ep-0') ||
        document.getElementById('ar-season-0') ||
        document.getElementById('ar-series-back');
      if (target && typeof target.focus === 'function') {
        target.focus({ preventScroll: false });
      }
    }, 80);
    return () => clearTimeout(t);
  }, [selectedSeries, loadingSeries, activeSeasonKey]);

  // Dedicated full-screen Series Seasons & Episodes View (completely unmounts underlying Series grid & Search input so TV remote NEVER jumps to hidden inputs!)
  if (selectedSeries) {
    const epsMap = seriesDetails?.episodes || {};
    const seasonKeys = Object.keys(epsMap).sort((a, b) => Number(a) - Number(b));
    const rawEps = Array.isArray(epsMap[activeSeasonKey]) ? epsMap[activeSeasonKey] : [];
    const formattedEpisodes = rawEps.map((ep, i) => ({
      ...ep,
      id: ep.id ?? ep.stream_id ?? `${selectedSeries.series_id}_${activeSeasonKey}_${i + 1}`,
      stream_id: ep.id ?? ep.stream_id,
      name: ep.title || `${selectedSeries.name} - الموسم ${activeSeasonKey} الحلقة ${ep.episode_num || i + 1}`,
      mediaType: 'series',
      stream_type: 'series',
      container_extension: ep.container_extension || 'mp4',
    }));

    return (
      <div
        dir="rtl"
        style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          paddingTop: 'max(env(safe-area-inset-top, 0px), 12px)',
          paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 10px)',
          paddingLeft: 'max(env(safe-area-inset-left, 0px), 20px)',
          paddingRight: 'max(env(safe-area-inset-right, 0px), 20px)',
        }}
        className={`z-40 flex flex-col overflow-hidden select-none ${isDark ? 'ar-crimson-bg text-white' : 'ar-light-bg text-slate-900'}`}
      >
        {/* Series Top Bar */}
        <header className="shrink-0 flex items-center justify-between pb-2.5 border-b border-white/15">
          <div className="flex items-center min-w-0">
            <button
              id="ar-series-back"
              type="button"
              onClick={() => { setSelectedSeries(null); setSeriesDetails(null); }}
              style={{ marginLeft: '14px' }}
              className="tv-focusable px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs inline-flex items-center shrink-0"
            >
              <ArrowLeft className="w-4 h-4 rotate-180" style={{ marginLeft: '6px' }} />
              <span>رجوع للمسلسلات</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center flex-wrap">
                <h2 className="text-base sm:text-xl font-black truncate" style={{ marginLeft: '10px' }}>
                  {selectedSeries.name}
                </h2>
                {seasonKeys.length > 0 && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[11px] font-extrabold shrink-0">
                    الموسم {activeSeasonKey} • {formattedEpisodes.length} حلقة
                  </span>
                )}
              </div>
              {seriesDetails?.info?.plot && (
                <p className="text-[11px] opacity-75 truncate max-w-2xl mt-0.5">{seriesDetails.info.plot}</p>
              )}
            </div>
          </div>
          <img src="./logo.png" alt="AR TV" className="h-9 w-auto object-contain shrink-0" />
        </header>

        {/* Seasons Sidebar + Compact Episodes Grid */}
        {loadingSeries ? (
          <div className="flex-1 flex items-center justify-center text-amber-400 text-sm font-bold">
            <Loader2 className="w-6 h-6 animate-spin" style={{ marginLeft: '8px' }} />
            <span>جاري تحميل المواسم والحلقات...</span>
          </div>
        ) : seasonKeys.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center">
            <p className="text-sm font-bold opacity-80 mb-3">لم تتوفر قائمة حلقات لهذا المسلسل من السيرفر.</p>
            <button
              type="button"
              onClick={() => { setSelectedSeries(null); setSeriesDetails(null); }}
              className="tv-focusable px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-extrabold text-xs"
            >
              العودة للمسلسلات
            </button>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex pt-3 overflow-hidden">
            {/* Seasons Right Sidebar (RTL) */}
            <aside
              style={{ marginLeft: '16px' }}
              className={`w-40 sm:w-48 h-full shrink-0 rounded-2xl border p-2.5 flex flex-col overflow-y-auto overscroll-contain ar-scroll ${
                isDark ? 'bg-black/50 border-white/15' : 'bg-white/90 border-orange-200'
              }`}
            >
              <div className="text-[11px] font-black opacity-65 px-2 pb-2 mb-1 border-b border-white/10">
                المواسم ({seasonKeys.length})
              </div>
              {seasonKeys.map((sk, sIdx) => {
                const isAct = String(activeSeasonKey) === String(sk);
                const epCount = Array.isArray(epsMap[sk]) ? epsMap[sk].length : 0;
                return (
                  <button
                    key={sk}
                    id={`ar-season-${sIdx}`}
                    type="button"
                    onClick={() => setActiveSeasonKey(sk)}
                    style={{ marginBottom: '6px' }}
                    className={`tv-focusable shrink-0 min-h-[40px] w-full px-3 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-between transition ${
                      isAct
                        ? 'border-2 border-amber-400 bg-gradient-to-l from-orange-600 to-amber-500 text-slate-950 font-black'
                        : isDark
                        ? 'bg-[#16080f] border border-white/10 text-white/85 hover:bg-white/10'
                        : 'bg-white border border-orange-200 text-slate-800 hover:bg-orange-100'
                    }`}
                  >
                    <span>الموسم {sk}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-black ${isAct ? 'bg-black/25 text-slate-950' : 'bg-black/45 text-amber-300'}`}>
                      {epCount}
                    </span>
                  </button>
                );
              })}
            </aside>

            {/* Compact 4-Column Episodes Grid (No giant stretched posters) */}
            <div className="flex-1 h-full min-w-0 overflow-y-auto overscroll-contain ar-scroll pl-1">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 pb-6">
                {formattedEpisodes.map((ep, idx) => {
                  const epThumb = ep.info?.movie_image || selectedSeries.cover || '';
                  return (
                    <button
                      key={`${ep.id}-${idx}`}
                      id={`ar-ep-${idx}`}
                      type="button"
                      onClick={() => { setWatchedEps(markEpisodeWatched(profile?.id, ep.id)); onPlayMedia(ep, 0, [], formattedEpisodes); }}
                      className={`tv-focusable text-right rounded-2xl overflow-hidden border-2 transition ${
                        isDark
                          ? 'bg-[#14070d] border-white/15 hover:border-amber-400'
                          : 'bg-white border-orange-200 hover:border-orange-500'
                      }`}
                    >
                      <div className="relative h-28 sm:h-32 w-full bg-black overflow-hidden">
                        {epThumb ? (
                          <img src={epThumb} alt={ep.name} loading="lazy" className="w-full h-full object-cover object-top opacity-90" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-red-950 to-slate-950">
                            <Play className="w-8 h-8 text-amber-400" />
                          </div>
                        )}
                        <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-black shadow">
                          {watchedEps[String(ep.id)] ? '✓ ' : ''}الحلقة {ep.episode_num || idx + 1}
                        </span>
                        {ep.info?.duration && (
                          <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono font-bold">
                            {ep.info.duration}
                          </span>
                        )}
                      </div>
                      <div className="p-2">
                        <div className="text-xs font-extrabold truncate">{ep.name}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Clean Series Footer */}
        <footer dir="ltr" className="shrink-0 flex items-center justify-between pt-2 mt-1 border-t border-white/15 text-[11px] font-bold text-white/85">
          <div className="flex items-center shrink-0">
            <span dir="rtl" className={`px-2 py-0.5 rounded border text-[10px] font-black ${appLicInfo.pillClass}`} style={{ marginRight: '8px' }}>
              {appLicInfo.shortLabel}
            </span>
            <span dir="rtl" className={`text-[10px] font-bold ${serverExpInfo.isExpired ? 'text-rose-400' : 'text-slate-300'}`} style={{ marginRight: '8px' }}>
              السيرفر: {serverExpInfo.label}
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 font-mono text-[10px] font-black">v7.6</span>
          </div>
          <div className="hidden sm:flex items-center shrink-0" dir="rtl">
            <span className="px-2.5 py-0.5 rounded-md bg-black/55 border border-white/15 text-white/90" style={{ marginLeft: '12px' }}>
              OK : تشغيل الحلقة
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-black/55 border border-white/15 text-white/90">
              Back : رجوع للمسلسلات
            </span>
          </div>
          <span dir="ltr" className="font-mono text-amber-300 shrink-0">{websiteFooter}</span>
        </footer>
      </div>
    );
  }

  return (
    <div
      dir="ltr"
      style={{
        paddingTop: 'max(env(safe-area-inset-top, 0px), 10px)',
        paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 10px)',
        paddingLeft: 'max(env(safe-area-inset-left, 0px), 16px)',
        paddingRight: 'max(env(safe-area-inset-right, 0px), 16px)',
      }}
      className={`h-screen w-screen flex flex-col justify-between relative overflow-hidden transition-colors ${isDark ? "ar-crimson-bg text-white" : "ar-light-bg text-slate-900"}`}
    >
      {/* Decorative subtle crimson orbital arc */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[105vw] h-[48vh] rounded-[100%] border border-orange-500/20 shadow-[0_0_70px_rgba(239,68,68,0.22)] -rotate-6" />
      </div>

      {/* Top Header matching Attachment 2 */}
      <header className="relative z-10 flex items-center justify-between gap-3 pb-2">
        <div className="flex items-center gap-3.5">
          <button type="button" data-tv-skip="true" tabIndex={-1} onClick={onReturnHome} className="rounded-xl p-0.5 transition" title="الرئيسية">
            <img src="./logo.png" alt="AR TV" className="h-11 sm:h-13 w-auto object-contain " />
          </button>
          <h1 className="text-xl sm:text-2xl font-black tracking-wide">{sectionTitle}</h1>
        </div>

        <div className="flex flex-col items-end">
          <div className="flex items-center gap-2.5">
            {(activeNav === 'vod' || activeNav === 'series') && (
              <button
                id="ar-sort-btn"
                type="button"
                onClick={cycleSort}
                className="tv-focusable px-2.5 py-2 rounded-xl bg-[#1a0a10] border border-white/15 text-amber-300 text-[11px] font-extrabold hover:border-amber-400 transition"
                title="تغيير الترتيب"
              >
                {sortBy === 'newest' ? 'فرز: الأحدث' : sortBy === 'rating' ? 'فرز: التقييم' : 'فرز: أ-ي'}
              </button>
            )}
            {selectedCategory !== 'all' && selectedCategory !== 'favorites' && selectedCategory !== '__recent__' && selectedCategory !== '__continue__' && (
              <>
              <button
                type="button"
                onClick={() => setPinnedCats(togglePinnedCategory(profile?.id, selectedCategory))}
                className={`tv-focusable px-2.5 py-2 rounded-xl border text-[11px] font-extrabold transition ${
                  pinnedCats.includes(String(selectedCategory))
                    ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                    : 'bg-[#1a0a10] border-white/15 text-slate-200 hover:border-amber-400'
                }`}
                title="تثبيت هذه الباقة في الأعلى"
              >
                {pinnedCats.includes(String(selectedCategory)) ? '📌 مثبّتة' : '📌 تثبيت'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = toggleHiddenCategory(profile?.id, selectedCategory);
                  setHiddenCats(next);
                  setSelectedCategory('all');
                }}
                className="tv-focusable px-2.5 py-2 rounded-xl bg-[#1a0a10] border border-rose-500/30 text-rose-300 text-[11px] font-extrabold hover:border-rose-400 transition"
                title="إخفاء هذه الباقة"
              >
                إخفاء الباقة
              </button>
              </>
            )}
            {hiddenCats.length > 0 && (
              <button
                type="button"
                onClick={() => setHiddenCats(clearHiddenCategories(profile?.id))}
                className="tv-focusable px-2.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-extrabold"
                title="إظهار كل الباقات المخفية"
              >
                إظهار المخفي ({hiddenCats.length})
              </button>
            )}
            {typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition) && (
              <button
                type="button"
                onClick={() => {
                  try {
                    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
                    const rec = new SR();
                    rec.lang = 'ar-EG';
                    setVoiceListening(true);
                    rec.onresult = (ev) => {
                      const txt = ev?.results?.[0]?.[0]?.transcript || '';
                      if (txt) setSearchQuery(txt);
                      setVoiceListening(false);
                    };
                    rec.onerror = () => setVoiceListening(false);
                    rec.onend = () => setVoiceListening(false);
                    rec.start();
                  } catch {
                    setVoiceListening(false);
                  }
                }}
                className={`tv-focusable px-2.5 py-2 rounded-xl border text-xs font-extrabold transition ${
                  voiceListening ? 'bg-rose-600 border-rose-400 text-white' : 'bg-[#1a0a10] border-white/15 text-cyan-300 hover:border-cyan-400'
                }`}
                title="بحث صوتي"
              >
                {voiceListening ? '🎙️ استماع...' : '🎙️'}
              </button>
            )}
            <button
              type="button"
              onClick={focusSearchBox}
              className="tv-focusable p-2 rounded-xl bg-[#1a0a10] border border-white/15 text-white hover:border-amber-400 transition"
              title="بحث"
            >
              <Search className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className={`tv-focusable p-2 rounded-xl border transition ${isDark ? 'bg-[#1a0a10] border-white/15 text-amber-300 hover:border-amber-400' : 'bg-white border-orange-200 text-orange-600 hover:bg-orange-100'}`}
              title={isDark ? 'الوضع النهاري' : 'الوضع المظلم'}
            >
              {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={onSwitchServer}
              className="tv-focusable p-2 rounded-xl bg-[#1a0a10] border border-white/15 text-white hover:border-amber-400 transition"
              title="تبديل السيرفر"
            >
              <User className="w-5 h-5" />
            </button>
            <span className="text-sm sm:text-base font-extrabold font-mono ">{clockText}</span>
          </div>
          <div className="text-[11px] sm:text-xs font-semibold opacity-75 mt-0.5">
            {sectionTitle} &gt; {activeCategoryName}
          </div>
        </div>
      </header>

      {/* Main Horizontal Workspace: Left Glass Sidebar + Right Search & 4-Col Grid */}
      {activeNav === 'epg' ? (
        <div className="relative z-10 flex-1 py-2 overflow-y-auto">
          <EpgGuide
            channels={items}
            profile={profile}
            isDark={true}
            onPlayChannel={(ch) => onPlayMedia(ch, 0, items, [])}
          />
        </div>
      ) : activeNav === 'multiscreen' ? (
        <div className="relative z-10 flex-1 py-2 overflow-y-auto">
          <MultiScreen channels={items} profile={profile} isDark={true} />
        </div>
      ) : (
        <div className="relative z-10 flex-1 flex gap-4 sm:gap-5 min-h-0 overflow-hidden py-2">
          {/* Left Vertical Categories Sidebar */}
          <aside className={`w-44 sm:w-56 h-full shrink-0 rounded-2xl border p-2.5 flex flex-col gap-1.5 overflow-y-auto overscroll-contain ar-scroll ${isDark ? "bg-black/45 border-white/10" : "bg-white/80 border-orange-200"}`}>
            <button
              type="button"
              id="ar-cat-all"
              data-tv-autofocus="true"
              onClick={() => setSelectedCategory('all')}
              className={`tv-focusable shrink-0 min-h-[36px] w-full py-1.5 px-2.5 rounded-xl text-xs font-extrabold leading-snug flex items-center justify-between gap-1.5 transition ${
                selectedCategory === 'all'
                  ? 'border-2 border-amber-400 bg-gradient-to-l from-orange-600 to-amber-500 text-slate-950 font-black shadow-[0_0_20px_rgba(249,115,22,0.65)]'
                  : isDark ? 'bg-[#16080f] border border-white/10 text-slate-100 hover:bg-[#2a0f1c] hover:border-amber-400/50 hover:text-white' : 'bg-white/90 border border-orange-200 text-slate-800 hover:bg-orange-100 hover:text-slate-950'
              }`}
            >
              <span className="truncate">ALL</span>
              <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-black shrink-0 ${selectedCategory === 'all' ? 'bg-black/25 text-slate-950' : 'bg-black/50 text-amber-300'}`}>{items.length}</span>
            </button>

            {activeNav === 'live' && recentChannels.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedCategory('__recent__')}
                className={`tv-focusable shrink-0 min-h-[36px] w-full py-1.5 px-2.5 rounded-xl text-xs font-extrabold leading-snug flex items-center justify-between transition ${
                  selectedCategory === '__recent__'
                    ? 'border-2 border-cyan-400 bg-cyan-500 text-slate-950 font-black'
                    : isDark ? 'bg-[#16080f] border border-cyan-500/30 text-cyan-200 hover:bg-[#2a0f1c]' : 'bg-white/90 border border-cyan-300 text-slate-800'
                }`}
              >
                <span className="truncate">🕒 آخر القنوات</span>
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-black bg-black/35 text-cyan-200">{recentChannels.length}</span>
              </button>
            )}

            {(activeNav === 'vod' || activeNav === 'series') && continueItems.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedCategory('__continue__')}
                className={`tv-focusable shrink-0 min-h-[36px] w-full py-1.5 px-2.5 rounded-xl text-xs font-extrabold leading-snug flex items-center justify-between transition ${
                  selectedCategory === '__continue__'
                    ? 'border-2 border-emerald-400 bg-emerald-500 text-slate-950 font-black'
                    : isDark ? 'bg-[#16080f] border border-emerald-500/30 text-emerald-200 hover:bg-[#2a0f1c]' : 'bg-white/90 border border-emerald-300 text-slate-800'
                }`}
              >
                <span className="truncate">▶ أكمل المشاهدة</span>
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-black bg-black/35 text-emerald-200">{continueItems.length}</span>
              </button>
            )}

            {categories.filter((cat) => !hiddenCats.includes(String(cat.category_id))).sort((a, bb) => (pinnedCats.includes(String(bb.category_id)) ? 1 : 0) - (pinnedCats.includes(String(a.category_id)) ? 1 : 0)).map((cat) => {
              const isAct = String(selectedCategory) === String(cat.category_id);
              return (
                <button
                  key={cat.category_id}
                  type="button"
                  onClick={() => setSelectedCategory(String(cat.category_id))}
                  className={`tv-focusable shrink-0 min-h-[36px] w-full py-1.5 px-2.5 rounded-xl text-xs font-bold leading-snug flex items-center justify-between gap-1.5 transition ${
                    isAct
                      ? 'border-2 border-amber-400 bg-gradient-to-l from-orange-600 to-amber-500 text-slate-950 font-black shadow-[0_0_20px_rgba(249,115,22,0.65)]'
                      : isDark ? 'bg-[#16080f] border border-white/10 text-slate-100 hover:bg-[#2a0f1c] hover:border-amber-400/50 hover:text-white' : 'bg-white/90 border border-orange-200 text-slate-800 hover:bg-orange-100 hover:text-slate-950'
                  }`}
                >
                  <span className="truncate">{cat.category_name}</span>
                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold shrink-0 ${isAct ? 'bg-black/25 text-slate-950' : 'bg-black/45 text-white/75'}`}>{categoryCounts[String(cat.category_id)] || 0}</span>
                </button>
              );
            })}

            {FAVORITES_ENABLED && (
              <SidebarFavoritesButton
                isSelected={selectedCategory === 'favorites'}
                count={favoritesCount}
                isDark={isDark}
                onSelect={() => setSelectedCategory('favorites')}
              />
            )}
          </aside>

          {/* Right Content Column */}
          <section className="flex-1 h-full min-w-0 flex flex-col gap-3 overflow-hidden">
            {/* Search + Sort/Filter + Item Counter Row */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 flex-1 max-w-xl">
                <input
                  id="ar-media-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSearchQuery(v);
                    if (v.trim() && selectedCategory !== 'all') setSelectedCategory('all');
                  }}
                  placeholder={`ابحث في ${sectionTitle}...`}
                  className="tv-focusable flex-1 px-4 py-2 rounded-xl bg-black/55 border border-white/20 text-xs sm:text-sm text-white placeholder-white/50 outline-none focus:border-amber-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="tv-focusable px-2.5 py-2 rounded-xl bg-rose-500/25 border border-rose-400/50 text-rose-200 text-xs font-black"
                    title="مسح البحث"
                  >
                    ✕
                  </button>
                )}
                <button
                  type="button"
                  onClick={cycleSort}
                  className="tv-focusable p-2 rounded-xl bg-black/45 border border-white/15 hover:border-orange-400 transition"
                  title={`الترتيب: ${sortBy}`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => loadCatalog(true)}
                  className="tv-focusable p-2 rounded-xl bg-black/45 border border-white/15 hover:border-orange-400 transition"
                  title="تحديث"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
              <div className="text-xs sm:text-sm font-bold opacity-90">
                {activeCategoryName} - {displayedItems.length} Title
              </div>
            </div>

            {/* Sleek Compact Cards Grid + Side Live Preview Mini-Player in LIVE TV */}
            <div className="flex-1 min-h-0 flex gap-3.5 overflow-hidden">
              <div className="flex-1 min-w-0 h-full overflow-y-auto overscroll-contain ar-scroll pr-1.5">
                {isLoading ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 p-1" aria-label="Loading">
                    {Array.from({ length: 12 }).map((_, sIdx) => (
                      <div key={sIdx} className="rounded-2xl overflow-hidden border border-white/10 bg-[#15080e] p-2 space-y-2">
                        <div className="aspect-[3/4] w-full rounded-xl ar-skeleton" />
                        <div className="h-4 w-3/4 rounded ar-skeleton" />
                      </div>
                    ))}
                  </div>
                ) : loadError ? (
                  <div className="p-5 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-xs font-bold text-rose-200 text-center">
                    {loadError}
                  </div>
                ) : displayedItems.length === 0 ? (
                  <div className="h-56 flex items-center justify-center text-white/55 text-xs font-bold">
                    لا توجد عناصر مطابقة في هذا التصنيف.
                  </div>
                ) : activeNav === 'live' ? (
                  <>
                    {/* Compact 2-Column Live TV Channel Cards alongside Side Live Preview Player */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 pb-4">
                      {displayedItems.slice(0, visibleLimit).map((item, idx) => {
                        const key = buildMediaKey(profile?.id, item);
                        const isFav = Boolean(favoritesMap[key]);
                        const isFocused = focusedId === key || (previewChannel && buildMediaKey(profile?.id, previewChannel) === key);
                        const is4k = /4k|uhd/i.test(String(item.name || ''));
                        const thumb = item.stream_icon || item.cover || '';

                        return (
                          <div
                            key={`${key}-${idx}`}
                            tabIndex={0}

                            onClick={() => {
                              const isAlreadyPreviewing =
                                previewChannel && buildMediaKey(profile?.id, previewChannel) === key;
                              if (isAlreadyPreviewing) {
                                handleOpenItem(item);
                              } else {
                                setFocusedId(key);
                                setPreviewChannel(item);
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ' || e.keyCode === 23) {
                                e.preventDefault();
                                const isAlreadyPreviewing =
                                  previewChannel && buildMediaKey(profile?.id, previewChannel) === key;
                                if (isAlreadyPreviewing) {
                                  handleOpenItem(item);
                                } else {
                                  setFocusedId(key);
                                  setPreviewChannel(item);
                                }
                              }
                            }}
                            className={`tv-focusable group cursor-pointer rounded-xl px-2.5 py-2 flex items-center gap-2.5 border  ${
                              isFocused
                                ? 'bg-gradient-to-l from-amber-500/20 via-[#1f0a12] to-[#14060b] border-amber-400 '
                                : 'bg-[#15080e]/95 border-white/10 hover:border-amber-400/60'
                            }`}
                          >
                            <div className="w-11 h-11 rounded-lg bg-black/65 border border-white/10 flex items-center justify-center overflow-hidden shrink-0">
                              {thumb ? (
                                <img src={thumb} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} className="w-full h-full object-contain p-1" />
                              ) : (
                                <Play className="w-4 h-4 text-amber-400" />
                              )}
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-extrabold text-white truncate">{item.name}</div>
                              <div className="flex items-center gap-1.5 mt-1">
                                <span className="px-1.5 py-0.2 rounded bg-black/70 border border-white/15 text-[9px] font-black text-amber-300">
                                  {is4k ? '4K' : 'HD'}
                                </span>
                                <span className="text-[10px] text-white/45 font-mono">#{idx + 1}</span>
                              </div>
                            </div>

                            {FAVORITES_ENABLED && (
                              <CardFavoriteHeartButton
                                isFav={isFav}
                                variant="live"
                                onToggle={() => onFavAction?.(item)}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {displayedItems.length > visibleLimit && (
                      <div className="flex justify-center pb-5">
                        <button
                          type="button"
                          onClick={() => setVisibleLimit((n) => n + 36)}
                          className="tv-focusable px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs shadow-lg transition"
                        >
                          عرض المزيد ({displayedItems.length - visibleLimit} متبقي)
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {/* Sleek Compact 5–7 Column Poster Grid for VOD & SERIES */}
                    <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-2.5 pb-4">
                      {displayedItems.slice(0, visibleLimit).map((item, idx) => {
                        const key = buildMediaKey(profile?.id, item);
                        const isFav = Boolean(favoritesMap[key]);
                        const isFocused = focusedId === key;
                        const ratingVal = item.rating ? Number(item.rating).toFixed(1) : '8.5';
                        const is4k = /4k|uhd/i.test(String(item.name || ''));
                        const thumb = item.stream_icon || item.cover || '';

                        return (
                          <div
                            key={`${key}-${idx}`}
                            tabIndex={0}

                            onClick={() => handleOpenItem(item)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleOpenItem(item);
                              }
                            }}
                            className={`tv-focusable group cursor-pointer rounded-xl overflow-hidden bg-[#15080e] border  ${
                              isFocused
                                ? 'border-amber-400 '
                                : 'border-white/10 hover:border-amber-400/70'
                            }`}
                          >
                            <div className="relative aspect-[3/4] bg-gradient-to-br from-[#230c16] via-[#12070c] to-black overflow-hidden">
                              {thumb ? (
                                <img src={thumb} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} className="w-full h-full object-cover " />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                  <Play className="w-7 h-7 text-amber-400/75" />
                                </div>
                              )}

                              {FAVORITES_ENABLED && (
                                <CardFavoriteHeartButton
                                  isFav={isFav}
                                  variant="poster"
                                  onToggle={() => onFavAction?.(item)}
                                />
                              )}

                              <div className="absolute inset-x-0 bottom-0 px-1.5 py-1 bg-gradient-to-t from-black/95 via-black/55 to-transparent flex items-center justify-between">
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/75 text-amber-300 text-[9px] font-black">
                                  <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                                  <span>{ratingVal}</span>
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-black/75 border border-white/15 text-white text-[9px] font-black">
                                  {is4k ? '4K' : 'HD'}
                                </span>
                              </div>
                            </div>

                            <div className="px-2 py-1.5 bg-[#12060b]">
                              <div className="text-[11px] font-bold text-slate-100 truncate">{item.name}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {displayedItems.length > visibleLimit && (
                      <div className="flex justify-center pb-5">
                        <button
                          type="button"
                          onClick={() => setVisibleLimit((n) => n + 36)}
                          className="tv-focusable px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs shadow-lg transition"
                        >
                          عرض المزيد ({displayedItems.length - visibleLimit} متبقي)
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Side Live Preview Mini-Player (LIVE TV only) */}
              {activeNav === 'live' && (
                <LivePreviewPanel
                  channel={previewChannel}
                  profile={profile}
                  categoryName={activeCategoryName}
                  isDark={isDark}
                  onPlayFullScreen={(ch) => handleOpenItem(ch)}
                />
              )}
            </div>
          </section>
        </div>
      )}

      {/* Bulletproof Zero-Overlap Footer (Explicit margins for ALL Android TV WebViews) */}
      <footer className="relative z-10 shrink-0 flex items-center justify-between pt-2.5 mt-1 border-t border-white/15 text-[11px] font-bold text-white/85">
        <div className="flex items-center shrink-0">
          <span dir="rtl" className={`px-2 py-0.5 rounded border text-[10px] font-black ${appLicInfo.pillClass}`} style={{ marginRight: '8px' }}>
            {appLicInfo.shortLabel}
          </span>
          <span dir="rtl" className={`text-[10px] font-bold ${serverExpInfo.isExpired ? 'text-rose-400' : 'text-slate-300'}`} style={{ marginRight: '8px' }}>
            السيرفر: {serverExpInfo.label}
          </span>
          <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 font-mono text-[10px] font-black">v7.6</span>
        </div>

        <div className="hidden sm:flex items-center shrink-0" dir="rtl">
          <span
            className="px-2.5 py-0.5 rounded-md bg-black/55 border border-white/15 text-white/90"
            style={{ marginLeft: '14px' }}
          >
            OK : معاينة / تشغيل
          </span>
          <span className="px-2.5 py-0.5 rounded-md bg-black/55 border border-white/15 text-white/90">
            Back : رجوع
          </span>
        </div>

        <span dir="ltr" className="font-mono text-amber-300 shrink-0" style={{ marginLeft: '10px' }}>
          {websiteFooter}
        </span>
      </footer>

      {/* Parental PIN Prompt Modal */}
      {pinPromptTarget && (
        <div dir="rtl" className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl ar-glass p-5 text-center space-y-3">
            <Lock className="w-8 h-8 text-amber-400 mx-auto" />
            <h3 className="text-sm font-extrabold">محتوى محمي برمز PIN</h3>
            {pinError && <p className="text-xs text-rose-400 font-bold">{pinError}</p>}
            <input
              type="password"
              maxLength={4}
              inputMode="numeric"
              dir="ltr"
              value={pinEntry}
              onChange={(e) => setPinEntry(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              className="w-full py-2.5 rounded-xl bg-black/60 border border-white/20 text-center text-lg font-mono tracking-widest"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const p = getParentalSettings();
                  if (pinEntry === p.pin) {
                    setUnlockedSession(true);
                    const target = pinPromptTarget;
                    setPinPromptTarget(null);
                    onPlayMedia(target, 0, displayedItems, []);
                  } else {
                    setPinError('الرمز غير صحيح');
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-extrabold text-xs"
              >
                فتح
              </button>
              <button type="button" onClick={() => setPinPromptTarget(null)} className="px-4 py-2.5 rounded-xl bg-white/10 text-xs font-bold">
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
