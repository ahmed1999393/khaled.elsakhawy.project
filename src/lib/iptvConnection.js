/**
 * AR Stream Player — Smart Hybrid Connection Layer
 * src/lib/iptvConnection.js
 *
 * يتولى تطبيع روابط سيرفرات Xtream Codes وتنفيذ تسلسل الجلب الذكي (Auto-Fallback Waterfall):
 * 1) الجسر الأصلي للأندرويد (CapacitorHttp أو AndroidBridge.fetchUrl) لتخطي CORS و Mixed Content مع الحفاظ على IP المستخدم.
 * 2) الاتصال المباشر النظيف (Direct Clean Fetch) بدون ترويسات مخصصة لتجنب طلبات OPTIONS Preflight.
 * 3) الوسيط الذكي الاختياري (Smart Proxy Fallback) لطلبات JSON فقط عند حظر المتصفح (إن سُمح به في الإعدادات).
 */

const CONNECTION_SETTINGS_KEY = 'ar_stream_connection_settings_v1';

export const DEFAULT_CONNECTION_SETTINGS = {
  directConnectionOnly: true, // مفعل افتراضياً للسيرفرات التي ترفض الوسطاء (Data Center / Proxy IPs)
  autoProxyFallback: true,    // التبديل التلقائي لوسيط JSON عند فشل المتصفح بسبب CORS/Mixed Content (عند إيقاف الحصر المباشر أو تفعيل الإنقاذ)
  customProxyUrl: '',         // رابط وسيط مخصص اختياري بصيغة https://your-worker.dev/?url={url}
  requestTimeoutMs: 14000,
};

/**
 * قراءة إعدادات الاتصال المحفوظة بأمان
 */
export function getConnectionSettings() {
  try {
    const raw = localStorage.getItem(CONNECTION_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_CONNECTION_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_CONNECTION_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_CONNECTION_SETTINGS };
  }
}

/**
 * حفظ إعدادات الاتصال
 */
export function saveConnectionSettings(nextSettings) {
  const merged = { ...getConnectionSettings(), ...nextSettings };
  try {
    localStorage.setItem(CONNECTION_SETTINGS_KEY, JSON.stringify(merged));
  } catch {
    // تجاهل أخطاء مساحة التخزين المقيدة
  }
  return merged;
}

/**
 * 1. تطبيع رابط السيرفر (URL Normalization)
 * - إزالة المسافات الزائدة وعلامات الاقتباس
 * - إضافة http:// تلقائياً عند غياب البروتوكول (دون ترقية قسرية إلى https://)
 * - إزالة المسارات الزائدة مثل /player_api.php أو /get.php أو /xmltv.php أو / النهائية
 * - الحفاظ التام على رقم المنفذ (مثل :8080 أو :25461) وأي مسار فرعي للسيرفر
 */
export function normalizeServerUrl(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') {
    return '';
  }

  let cleaned = rawInput
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/\s+/g, '');

  if (!cleaned) return '';

  // إضافة http:// افتراضياً دون إجبار السيرفر على https://
  if (!/^https?:\/\//i.test(cleaned)) {
    cleaned = `http://${cleaned}`;
  } else {
    // توحيد حالة أحرف البروتوكول إلى حروف صغيرة فقط مع الحفاظ على http أو https كما أدخله المستخدم
    cleaned = cleaned.replace(/^HTTP:\/\//i, 'http://').replace(/^HTTPS:\/\//i, 'https://');
  }

  try {
    const parsed = new URL(cleaned);
    let pathname = parsed.pathname || '';

    // إزالة ملفات Xtream الشائعة إذا لصقها المستخدم داخل خانة السيرفر
    pathname = pathname
      .replace(/\/player_api\.php.*$/i, '')
      .replace(/\/panel_api\.php.*$/i, '')
      .replace(/\/get\.php.*$/i, '')
      .replace(/\/xmltv\.php.*$/i, '')
      .replace(/\/+$/, '');

    // إعادة تركيب الرابط مع البروتوكول الأصلي والمنفذ والمسار الفرعي النظيف
    return `${parsed.protocol}//${parsed.host}${pathname}`;
  } catch {
    // معالجة احتياطية في حال احتوى الرابط على صيغة غير قياسية
    return cleaned
      .replace(/\?.*$/, '')
      .replace(/\/(player_api|panel_api|get|xmltv)\.php.*$/i, '')
      .replace(/\/+$/, '');
  }
}

/**
 * فحص توفر الجسر الأصلي داخل بيئة Android APK (Capacitor أو Android WebView)
 */
export function detectNativeBridge() {
  if (typeof window === 'undefined') {
    return { available: false, type: 'none' };
  }

  const capHttp = window.Capacitor?.Plugins?.CapacitorHttp;
  if (capHttp && typeof capHttp.get === 'function') {
    return { available: true, type: 'capacitor-http', bridge: capHttp };
  }

  const androidBridge = window.AndroidBridge;
  if (androidBridge && typeof androidBridge.fetchUrl === 'function') {
    return { available: true, type: 'android-webview-bridge', bridge: androidBridge };
  }

  return { available: false, type: 'none' };
}

/**
 * تحليل استجابة النص إلى JSON بأمان مع معالجة الحالات التي تعيد فيها السيرفرات BOM أو مسافات
 */
function parseJsonSafely(payload) {
  if (payload === null || payload === undefined) {
    throw new Error('EMPTY_RESPONSE');
  }
  if (typeof payload === 'object') {
    return payload;
  }
  const text = String(payload).replace(/^\uFEFF/, '').trim();
  if (!text) {
    throw new Error('EMPTY_RESPONSE');
  }
  return JSON.parse(text);
}

/**
 * المحاولة 1: الجلب عبر الجسر الأصلي للأندرويد (Native APK Bridge)
 * يتخطى قيود CORS و Mixed Content بالكامل ويخرج مباشرة من راوتر المستخدم الحقيقي
 */
async function fetchViaNativeBridge(targetUrl, timeoutMs) {
  const nativeInfo = detectNativeBridge();
  if (!nativeInfo.available) {
    throw new Error('NATIVE_BRIDGE_UNAVAILABLE');
  }

  if (nativeInfo.type === 'capacitor-http') {
    const response = await nativeInfo.bridge.get({
      url: targetUrl,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      responseType: 'text',
    });

    if (!response || (response.status && response.status >= 400)) {
      throw new Error(`NATIVE_HTTP_${response?.status || 'ERROR'}`);
    }
    return parseJsonSafely(response.data);
  }

  if (nativeInfo.type === 'android-webview-bridge') {
    const rawResult = await Promise.resolve(nativeInfo.bridge.fetchUrl(targetUrl));
    if (!rawResult || String(rawResult).startsWith('__BRIDGE_ERROR__:')) {
      throw new Error(String(rawResult || 'ANDROID_BRIDGE_FAILED'));
    }
    return parseJsonSafely(rawResult);
  }

  throw new Error('NATIVE_BRIDGE_UNSUPPORTED');
}

/**
 * المحاولة 2: الاتصال المباشر الخفيف بدون أي Headers مخصصة (Direct Clean Fetch)
 * لا يرسل Content-Type أو Authorization لتجنب طلبات OPTIONS Preflight التي تسقط في سيرفرات Xtream
 */
async function fetchViaDirectClean(targetUrl, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;

  try {
    const response = await fetch(targetUrl, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });

    if (!response.ok) {
      throw new Error(`DIRECT_HTTP_${response.status}`);
    }

    const rawText = await response.text();
    return parseJsonSafely(rawText);
  } finally {
    if (timerId) clearTimeout(timerId);
  }
}

/**
 * بناء قائمة روابط الوسطاء الاختيارية لطلبات JSON فقط عند حظر المتصفح
 */
function buildProxyCandidates(targetUrl, customProxyUrl) {
  const encoded = encodeURIComponent(targetUrl);
  const candidates = [];

  if (customProxyUrl && customProxyUrl.trim()) {
    const cleanCustom = customProxyUrl.trim();
    if (cleanCustom.includes('{url}')) {
      candidates.push(cleanCustom.replace('{url}', encoded));
    } else {
      const separator = cleanCustom.includes('?') ? '&' : '?';
      candidates.push(`${cleanCustom}${separator}url=${encoded}`);
    }
  }

  // وسطاء عامة احتياطية لبيئة المتصفح فقط في حال تفعيل خيار الوسيط
  candidates.push(`https://api.allorigins.win/raw?url=${encoded}`);
  candidates.push(`https://corsproxy.io/?${encoded}`);

  return candidates;
}

/**
 * المحاولة 3: التبديل التلقائي للوسيط عند الفشل فقط (Smart Proxy Fallback)
 * يمرر طلب الـ JSON فقط دون المساس بروابط الفيديو المباشرة
 */
async function fetchViaSmartProxy(targetUrl, timeoutMs, customProxyUrl) {
  const proxyUrls = buildProxyCandidates(targetUrl, customProxyUrl);
  let lastErr = null;

  for (const proxyEndpoint of proxyUrls) {
    try {
      const data = await fetchViaDirectClean(proxyEndpoint, timeoutMs);
      return data;
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error('PROXY_FALLBACK_FAILED');
}

/**
 * الدالة المركزية لجلب JSON بنظام التبديل التلقائي الذكي (Auto-Fallback Waterfall)
 * لا تُظهر رسائل تقنية معقدة، وتعيد البيانات مع معلومات المسار المستخدم للتشخيص السلس
 */
export async function smartRequestJson(targetUrl, options = {}) {
  const settings = { ...getConnectionSettings(), ...options };
  const timeoutMs = settings.requestTimeoutMs || 14000;
  const nativeStatus = detectNativeBridge();

  // المحاولة 1: الجسر الأصلي للـ APK (CapacitorHttp / AndroidBridge)
  if (nativeStatus.available) {
    try {
      const data = await fetchViaNativeBridge(targetUrl, timeoutMs);
      return {
        data,
        transport: nativeStatus.type,
        usedProxy: false,
      };
    } catch {
      // انتقال صامت وتلقائي للمحاولة الثانية دون إزعاج المستخدم
    }
  }

  // المحاولة 2: الاتصال المباشر النظيف بدون أي Headers مخصصة
  let directError = null;
  try {
    const data = await fetchViaDirectClean(targetUrl, timeoutMs);
    return {
      data,
      transport: 'direct-fetch',
      usedProxy: false,
    };
  } catch (err) {
    directError = err;
  }

  // المحاولة 3: التبديل التلقائي للوسيط عند حظر المتصفح (CORS / Mixed Content)
  // إذا كان المستخدم على متصفح HTTPS والسيرفر HTTP، أو إذا فعّل المستخدم خيار الوسيط/الإنقاذ التلقائي
  const isHttpsPageCallingHttp =
    typeof window !== 'undefined' &&
    window.location?.protocol === 'https:' &&
    /^http:\/\//i.test(targetUrl);

  const shouldTryProxy =
    !nativeStatus.available &&
    (!settings.directConnectionOnly || (settings.autoProxyFallback && isHttpsPageCallingHttp) || Boolean(settings.customProxyUrl));

  if (shouldTryProxy) {
    try {
      const data = await fetchViaSmartProxy(targetUrl, timeoutMs, settings.customProxyUrl);
      return {
        data,
        transport: 'smart-proxy-fallback',
        usedProxy: true,
      };
    } catch {
      // في حال فشل الوسيط أيضاً نعيد رسالة مبسطة وواضحة للمستخدم
    }
  }

  // صياغة رسالة ودية واضحة باللغة العربية بدون مصطلحات معقدة
  const friendlyMessage = isHttpsPageCallingHttp && settings.directConnectionOnly
    ? 'تعذر الوصول المباشر للسيرفر من المتصفح الحالي. يعمل هذا الاشتراك بكامل طاقته داخل تطبيق الـ APK، أو يمكنك إيقاف خيار "الاتصال المباشر فقط" من الإعدادات للتجربة.'
    : 'تعذر الاتصال بالسيرفر حالياً. يرجى التأكد من صحة رابط السيرفر وبيانات الاشتراك أو اتصال الإنترنت.';

  const finalError = new Error(friendlyMessage);
  finalError.cause = directError;
  throw finalError;
}

/**
 * جلب نص خام (مثل قوائم M3U Playlist URLs) عبر الاتصال المباشر بدون وسيط
 * 1) CapacitorHttp -> 2) AndroidBridge.fetchUrl -> 3) Direct Clean Fetch
 */
export async function smartRequestText(targetUrl) {
  if (!targetUrl || typeof targetUrl !== 'string') {
    throw new Error('رابط القائمة غير صالح.');
  }

  // 1) CapacitorHttp
  try {
    const capHttp = window?.Capacitor?.Plugins?.CapacitorHttp;
    if (capHttp && typeof capHttp.get === 'function') {
      const res = await capHttp.get({ url: targetUrl, connectTimeout: 14000, readTimeout: 14000 });
      const text = typeof res?.data === 'string' ? res.data : JSON.stringify(res?.data ?? '');
      if (text) return { text, transport: 'capacitor-http' };
    }
  } catch {
    // الانتقال للمحاولة التالية
  }

  // 2) AndroidBridge.fetchUrl
  try {
    if (window?.AndroidBridge && typeof window.AndroidBridge.fetchUrl === 'function') {
      const raw = window.AndroidBridge.fetchUrl(targetUrl);
      if (typeof raw === 'string' && !raw.startsWith('__BRIDGE_ERROR__:')) {
        return { text: raw, transport: 'android-bridge' };
      }
    }
  } catch {
    // الانتقال للمحاولة التالية
  }

  // 3) Direct Clean Fetch
  const response = await fetch(targetUrl, {
    method: 'GET',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`فشل تحميل القائمة (HTTP ${response.status}).`);
  }
  const text = await response.text();
  return { text, transport: 'direct-fetch' };
}

/**
 * استخراج بيانات Xtream تلقائياً من روابط M3U من نوع get.php?username=...&password=...
 */
export function extractXtreamFromM3uUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const cleaned = rawUrl.trim();
  const withProto = /^https?:\/\//i.test(cleaned) ? cleaned : `http://${cleaned}`;
  try {
    const u = new URL(withProto);
    const username = (u.searchParams.get('username') || '').trim();
    const password = (u.searchParams.get('password') || '').trim();
    if (username && password) {
      const basePath = (u.pathname || '')
        .replace(/\/get\.php.*$/i, '')
        .replace(/\/player_api\.php.*$/i, '')
        .replace(/\/+$/, '');
      return {
        serverUrl: `${u.protocol}//${u.host}${basePath}`,
        username,
        password,
      };
    }
  } catch {}
  return null;
}
