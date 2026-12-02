/**
 * AR Stream Player — Full Electronic Program Guide (EPG) & XMLTV / Catch-up Service
 * src/lib/epgService.js
 *
 * يدير:
 * 1) جلب جدول البرامج الكامل للقنوات عبر Xtream API (get_simple_data_table / get_short_epg) مع فك ترميز Base64 UTF-8.
 * 2) تحليل ملفات XMLTV القياسية (xmltv.php) عند توفرها.
 * 3) بناء روابط أرشيف البث (TV Catch-up / Timeshift) للبرامج السابقة على السيرفرات الداعمة.
 * 4) توليد جدول زمني حي على مدار 24 ساعة للباقة التجريبية متزامن مع الوقت الفعلي للجهاز.
 * 5) حفظ واسترجاع تذكيرات البرامج القادمة في localStorage.
 */

import { normalizeServerUrl, smartRequestJson } from './iptvConnection';
import { buildPlayerApiUrl } from './xtreamClient';

const EPG_REMINDERS_KEY = 'ar_stream_epg_reminders_v1';

/**
 * فك ترميز نصوص Base64 UTF-8 القادمة من جدول EPG في سيرفرات Xtream
 */
export function decodeXtreamBase64(value) {
  if (!value || typeof value !== 'string') return '';
  try {
    const binary = atob(value.trim());
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return value;
  }
}

/**
 * تحويل طوابع XMLTV الزمنية مثل "20261118023000 +0200" إلى ميلي ثانية
 */
export function parseXmltvTimestamp(rawTs) {
  if (!rawTs || typeof rawTs !== 'string') return 0;
  const match = rawTs.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\s*([+-]\d{4})?/);
  if (!match) return 0;
  const [, yr, mo, da, hr, mi, se, tz] = match;
  const isoTz = tz ? `${tz.slice(0, 3)}:${tz.slice(3)}` : 'Z';
  const parsed = Date.parse(`${yr}-${mo}-${da}T${hr}:${mi}:${se}${isoTz}`);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * تحليل مستند XMLTV كامل إلى خريطة برامج مفهرسة بمعرف القناة
 */
export function parseXmltvDocument(xmlString) {
  if (!xmlString || typeof DOMParser === 'undefined') return {};
  try {
    const doc = new DOMParser().parseFromString(xmlString, 'text/xml');
    const programmes = Array.from(doc.getElementsByTagName('programme'));
    const byChannel = {};

    programmes.forEach((node, idx) => {
      const channelId = node.getAttribute('channel') || '';
      const startMs = parseXmltvTimestamp(node.getAttribute('start') || '');
      const stopMs = parseXmltvTimestamp(node.getAttribute('stop') || '');
      if (!channelId || !startMs || !stopMs || stopMs <= startMs) return;

      const titleEl = node.getElementsByTagName('title')[0];
      const descEl = node.getElementsByTagName('desc')[0];

      if (!byChannel[channelId]) byChannel[channelId] = [];
      byChannel[channelId].push({
        id: `xmltv_${channelId}_${idx}_${startMs}`,
        channelId,
        title: titleEl?.textContent?.trim() || 'برنامج تلفزيوني',
        description: descEl?.textContent?.trim() || '',
        startMs,
        endMs: stopMs,
        hasArchive: false,
      });
    });

    Object.keys(byChannel).forEach((cid) => {
      byChannel[cid].sort((a, b) => a.startMs - b.startMs);
    });

    return byChannel;
  } catch {
    return {};
  }
}

/**
 * توليد جدول برامج تفاعلي واقعي ومستمر لمدة 24 ساعة لقنوات الباقة التجريبية
 */
export function buildDemoEpgTimeline(channels = [], referenceNowMs = Date.now()) {
  const anchorHour = new Date(referenceNowMs);
  anchorHour.setMinutes(0, 0, 0);
  const baseStartMs = anchorHour.getTime() - 3 * 3600 * 1000; // يبدأ قبل 3 ساعات ويمتد 18 ساعة للأمام

  const templatesByCategory = {
    news: [
      { title: 'نشرة الأخبار الرئيسية', desc: 'تغطية شاملة لأبرز المستجدات الإقليمية والدولية مع شبكة المراسلين.', durMin: 45 },
      { title: 'الاقتصاد والأسواق العالمية', desc: 'قراءة تحليلية لمؤشرات الأسواق والطاقة والتقنية المالية.', durMin: 45 },
      { title: 'حوار الساعة المباشر', desc: 'نقاش معمق مع المختصين حول ملفات الساعة وتطوراتها.', durMin: 60 },
      { title: 'موجز الأنباء العاجلة', desc: 'ملخص سريع لأهم العناوين والتقارير الميدانية المصورة.', durMin: 30 },
    ],
    sports: [
      { title: 'الاستوديو التحليلي المباشر', desc: 'تحليل فني وتكتيكي لأقوى مواجهات الجولة مع نخبة المحللين.', durMin: 60 },
      { title: 'قمة الجولة — بث مباشر FHD', desc: 'نقل حي فائق الدقة لأحداث المباراة كاملة مع إحصائيات لحظية.', durMin: 90 },
      { title: 'ملخص الأهداف واللقطات الحاسمة', desc: 'استعراض أجمل الأهداف والفرص في البطولات الكبرى.', durMin: 30 },
      { title: 'وثائقي أساطير الملاعب', desc: 'رحلة خاصة في مسيرة أبرز نجوم كرة القدم العالمية.', durMin: 60 },
    ],
    doc: [
      { title: 'أسرار المحيطات العميقة 4K', desc: 'استكشاف الكائنات البحرية النادرة في أعماق المحيط الهادئ.', durMin: 60 },
      { title: 'هندسة الفضاء والمستقبل', desc: 'كيف تعمل التلسكوبات الفضائية الحديثة والمحطات المدارية.', durMin: 45 },
      { title: 'الحياة البرية في السافانا', desc: 'رصد يومي مذهل لرحلة الهجرة الكبرى عبر القارة الأفريقية.', durMin: 45 },
      { title: 'كوكبنا الحي — الغابات المطيرة', desc: 'تصوير جوي فائق الوضوح للتنوع البيئي في غابات الأمازون.', durMin: 60 },
    ],
    default: [
      { title: 'العرض السينمائي الأول', desc: 'سهرة سينمائية مختارة بجودة عالية وصوت محيطي.', durMin: 75 },
      { title: 'ما وراء الكواليس وصناعة السينما', desc: 'نظرة تقنية على المؤثرات البصرية وتصميم المشاهد.', durMin: 45 },
      { title: 'روائع الخيال والمغامرة', desc: 'عرض متواصل لأقوى إنتاجات الخيال العلمي الحديثة.', durMin: 60 },
    ],
  };

  const scheduleByStreamId = {};

  channels.forEach((ch, chIdx) => {
    const sid = String(ch.stream_id ?? ch.id);
    const pool = templatesByCategory[ch.category_id] || templatesByCategory.default;
    const programs = [];
    let cursorMs = baseStartMs - (chIdx % 2) * 15 * 60 * 1000;
    const horizonMs = referenceNowMs + 15 * 3600 * 1000;
    let slotIdx = 0;

    while (cursorMs < horizonMs) {
      const tpl = pool[(slotIdx + chIdx) % pool.length];
      const endMs = cursorMs + tpl.durMin * 60 * 1000;
      programs.push({
        id: `demo_epg_${sid}_${slotIdx}`,
        streamId: sid,
        title: tpl.title,
        description: tpl.desc,
        startMs: cursorMs,
        endMs,
        hasArchive: endMs < referenceNowMs,
      });
      cursorMs = endMs;
      slotIdx += 1;
    }

    scheduleByStreamId[sid] = programs;
  });

  return scheduleByStreamId;
}

/**
 * جلب جدول EPG لقناة محددة من سيرفر Xtream Codes (get_simple_data_table)
 */
export async function fetchChannelFullEpg(profile, stream) {
  const sid = String(stream?.stream_id ?? stream?.id ?? '');
  if (!sid) return [];

  if (profile?.isDemo || profile?.type === 'm3u') {
    const demoMap = buildDemoEpgTimeline([stream]);
    return demoMap[sid] || [];
  }

  try {
    const url = buildPlayerApiUrl(profile, {
      action: 'get_simple_data_table',
      stream_id: sid,
    });
    const { data } = await smartRequestJson(url);
    const rawList = Array.isArray(data?.epg_listings) ? data.epg_listings : [];

    return rawList
      .map((entry, idx) => {
        const startSec = Number(entry.start_timestamp || 0);
        const stopSec = Number(entry.stop_timestamp || 0);
        const startMs = startSec > 0 ? startSec * 1000 : Date.parse(entry.start || '');
        const endMs = stopSec > 0 ? stopSec * 1000 : Date.parse(entry.end || '');
        if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
          return null;
        }

        return {
          id: entry.id || `epg_${sid}_${idx}_${startMs}`,
          streamId: sid,
          title: decodeXtreamBase64(entry.title) || 'برنامج تلفزيوني',
          description: decodeXtreamBase64(entry.description) || '',
          startMs,
          endMs,
          hasArchive: Number(entry.has_archive) === 1 || Number(stream?.tv_archive) === 1,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.startMs - b.startMs);
  } catch {
    return [];
  }
}

/**
 * جلب جدول EPG لمجموعة قنوات بالتوازي لعرض شبكة دليل البرامج التلفزيوني
 */
export async function fetchBatchEpgForChannels(profile, channels = [], maxChannels = 20) {
  const subset = channels.slice(0, maxChannels);
  if (!subset.length) return {};

  if (profile?.isDemo || profile?.type === 'm3u') {
    return buildDemoEpgTimeline(subset);
  }

  const results = await Promise.all(
    subset.map(async (ch) => {
      const sid = String(ch.stream_id ?? ch.id);
      const list = await fetchChannelFullEpg(profile, ch);
      return [sid, list];
    })
  );

  const map = {};
  results.forEach(([sid, list]) => {
    map[sid] = list;
  });
  return map;
}

/**
 * بناء رابط الأرشيف التلفزيوني (Timeshift / Catch-up) للبرامج المنتهية على سيرفرات Xtream
 * الصيغة القياسية:
 * http://server:port/timeshift/username/password/{duration_min}/{YYYY-MM-DD:HH-mm}/{stream_id}.ts
 */
export function buildCatchupPlaybackItem(profile, channel, program) {
  if (!profile || !channel || !program) return channel;
  if (profile.isDemo || channel.direct_url) {
    return {
      ...channel,
      name: `${channel.name} — أرشيف: ${program.title}`,
    };
  }

  const baseUrl = normalizeServerUrl(profile.serverUrl || '');
  const username = encodeURIComponent(String(profile.username || '').trim());
  const password = encodeURIComponent(String(profile.password || '').trim());
  const streamId = channel.stream_id ?? channel.id;
  const durationMin = Math.max(5, Math.round((program.endMs - program.startMs) / 60000));

  const d = new Date(program.startMs);
  const pad = (n) => String(n).padStart(2, '0');
  const startFormatted = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}:${pad(
    d.getHours()
  )}-${pad(d.getMinutes())}`;

  return {
    ...channel,
    name: `${channel.name} — ${program.title}`,
    mediaType: 'live',
    direct_url: `${baseUrl}/timeshift/${username}/${password}/${durationMin}/${startFormatted}/${streamId}.m3u8`,
  };
}

/**
 * إدارة تذكيرات البرامج القادمة في localStorage
 */
export function getEpgReminders() {
  try {
    const raw = localStorage.getItem(EPG_REMINDERS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function toggleEpgReminder(program, channel) {
  const map = getEpgReminders();
  if (map[program.id]) {
    delete map[program.id];
  } else {
    map[program.id] = {
      programId: program.id,
      title: program.title,
      channelName: channel?.name || '',
      streamId: channel?.stream_id ?? channel?.id,
      startMs: program.startMs,
      endMs: program.endMs,
    };
  }
  try {
    localStorage.setItem(EPG_REMINDERS_KEY, JSON.stringify(map));
  } catch {
    // تجاهل أخطاء التخزين المقيد
  }
  return map;
}
