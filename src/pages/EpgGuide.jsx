/**
 * AR Stream Player — Full TV Electronic Program Guide Timeline Screen
 * src/pages/EpgGuide.jsx
 *
 * شاشة جدول دليل البرامج التلفزيوني التفاعلي (EPG Timeline Grid):
 * - مسطرة زمنية أفقية بالساعات والأنصاف مع مؤشر حي للوقت الحالي (#F59E0B)
 * - تزامن عمود القنوات مع قوالب البرامج الممتدة حسب مدتها الزمنية الفعلية
 * - نافذة تفاصيل البرنامج مع أزرار: مشاهدة القناة مباشرة، تشغيل الأرشيف (Catch-up)، أو تفعيل التذكير 🔔
 * - متوافقة بالكامل مع شاشات اللمس وريموت التلفاز (TV D-Pad Navigation) ومساحات أمان الأندرويد
 */

import React, { useEffect, useState, useMemo } from 'react';
import {
  CalendarClock,
  ChevronRight,
  ChevronLeft,
  Play,
  Bell,
  BellRing,
  History,
  Radio,
  Clock,
  X,
  Crosshair,
} from 'lucide-react';
import {
  fetchBatchEpgForChannels,
  buildCatchupPlaybackItem,
  getEpgReminders,
  toggleEpgReminder,
} from '../lib/epgService';

const PIXELS_PER_MINUTE = 4.2;
const WINDOW_HOURS = 4; // عرض 4 ساعات في كل نافذة زمنية لسهولة القراءة على الهاتف والتلفاز

export default function EpgGuide({
  profile,
  channels = [],
  categories = [],
  isDark = true,
  isAr = true,
  onPlayChannel,
}) {
  const [selectedCat, setSelectedCat] = useState('all');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [windowStartMs, setWindowStartMs] = useState(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() < 30 ? 0 : 30, 0, 0);
    return d.getTime() - 30 * 60 * 1000;
  });
  const [epgMap, setEpgMap] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [selectedProgram, setSelectedProgram] = useState(null); // { program, channel }
  const [reminders, setReminders] = useState(() => getEpgReminders());

  // تحديث مؤشر الوقت الحي كل 30 ثانية
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const filteredChannels = useMemo(() => {
    const base =
      selectedCat === 'all'
        ? channels
        : channels.filter((c) => String(c.category_id) === String(selectedCat));
    return base.slice(0, 25);
  }, [channels, selectedCat]);

  useEffect(() => {
    let cancelled = false;
    if (!filteredChannels.length) {
      setEpgMap({});
      return undefined;
    }

    setIsLoading(true);
    fetchBatchEpgForChannels(profile, filteredChannels, 25)
      .then((res) => {
        if (!cancelled) setEpgMap(res || {});
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [profile, filteredChannels]);

  const windowEndMs = windowStartMs + WINDOW_HOURS * 3600 * 1000;
  const totalTimelineWidthPx = WINDOW_HOURS * 60 * PIXELS_PER_MINUTE;

  const timeSlots = useMemo(() => {
    const slots = [];
    const stepMs = 30 * 60 * 1000;
    for (let t = windowStartMs; t < windowEndMs; t += stepMs) {
      slots.push(t);
    }
    return slots;
  }, [windowStartMs, windowEndMs]);

  const nowOffsetPx = useMemo(() => {
    if (nowMs < windowStartMs || nowMs > windowEndMs) return -1;
    return ((nowMs - windowStartMs) / 60000) * PIXELS_PER_MINUTE;
  }, [nowMs, windowStartMs, windowEndMs]);

  const formatSlotClock = (ms) =>
    new Date(ms).toLocaleTimeString(isAr ? 'ar-EG' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    });

  const shiftWindowHours = (deltaHours) => {
    setWindowStartMs((prev) => prev + deltaHours * 3600 * 1000);
  };

  const jumpToNow = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() < 30 ? 0 : 30, 0, 0);
    setWindowStartMs(d.getTime() - 30 * 60 * 1000);
  };

  return (
    <div className="space-y-4">
      {/* شريط التحكم العلوي لدليل البرامج التلفزيوني */}
      <div
        className={`p-4 rounded-3xl border flex flex-wrap items-center justify-between gap-3 ${
          isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-amber-200 shadow-xs'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold">
              {isAr ? 'جدول دليل البرامج التلفزيوني (EPG Timeline)' : 'Live TV EPG Timeline'}
            </h2>
            <p className="text-[11px] opacity-70">
              {new Date(windowStartMs).toLocaleDateString(isAr ? 'ar-EG' : 'en-US', {
                weekday: 'long',
                month: 'short',
                day: 'numeric',
              })}
            </p>
          </div>
        </div>

        {/* أزرار تحريك النافذة الزمنية والعودة للوقت الحالي */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => shiftWindowHours(-2)}
            className={`tv-focusable px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1 transition focus-visible:ring-2 ring-amber-500 ${
              isDark
                ? 'bg-slate-950 border-slate-800 hover:border-amber-500'
                : 'bg-amber-50 border-amber-200 hover:border-amber-500'
            }`}
          >
            <ChevronRight className="w-4 h-4" />
            <span>{isAr ? 'ساعتان للخلف' : '-2h'}</span>
          </button>

          <button
            type="button"
            onClick={jumpToNow}
            className="tv-focusable px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 transition focus-visible:ring-2 ring-white"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>{isAr ? 'يُعرض الآن' : 'Now'}</span>
          </button>

          <button
            type="button"
            onClick={() => shiftWindowHours(2)}
            className={`tv-focusable px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1 transition focus-visible:ring-2 ring-amber-500 ${
              isDark
                ? 'bg-slate-950 border-slate-800 hover:border-amber-500'
                : 'bg-amber-50 border-amber-200 hover:border-amber-500'
            }`}
          >
            <span>{isAr ? 'ساعتان للأمام' : '+2h'}</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* فلتر تصنيفات القنوات السريع */}
      {categories.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCat('all')}
            className={`tv-focusable px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition ${
              selectedCat === 'all'
                ? 'bg-amber-500 text-slate-950'
                : isDark
                ? 'bg-slate-900 text-slate-300'
                : 'bg-white border border-amber-200 text-slate-700'
            }`}
          >
            {isAr ? 'جميع القنوات' : 'All Channels'}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.category_id}
              type="button"
              onClick={() => setSelectedCat(cat.category_id)}
              className={`tv-focusable px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                String(selectedCat) === String(cat.category_id)
                  ? 'bg-amber-500 text-slate-950 font-extrabold'
                  : isDark
                  ? 'bg-slate-900 text-slate-300'
                  : 'bg-white border border-amber-200 text-slate-700'
              }`}
            >
              {cat.category_name}
            </button>
          ))}
        </div>
      )}

      {/* شبكة الجدول الزمني التفاعلية */}
      {isLoading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <div className="w-10 h-10 rounded-full border-4 border-amber-500/30 border-t-amber-500 animate-spin" />
          <p className="text-xs font-bold text-amber-500">
            جاري مزامنة جدول دليل البرامج التلفزيوني...
          </p>
        </div>
      ) : filteredChannels.length === 0 ? (
        <div className="py-14 text-center text-sm opacity-70">
          لا توجد قنوات مباشرة متاحة في هذا التصنيف لعرض جدول البرامج.
        </div>
      ) : (
        <div
          dir="ltr"
          className={`rounded-3xl border overflow-hidden shadow-xl ${
            isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-amber-200'
          }`}
        >
          <div className="overflow-x-auto relative">
            <div style={{ width: `${200 + totalTimelineWidthPx}px` }} className="relative">
              {/* رأس المسطرة الزمنية */}
              <div
                className={`flex sticky top-0 z-20 border-b ${
                  isDark ? 'bg-slate-950 border-slate-800' : 'bg-amber-50 border-amber-200'
                }`}
              >
                <div
                  dir={isAr ? 'rtl' : 'ltr'}
                  className={`w-[200px] shrink-0 sticky left-0 z-30 px-3.5 py-3 text-xs font-extrabold border-r flex items-center justify-between ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-amber-400'
                      : 'bg-amber-100/90 border-amber-200 text-amber-900'
                  }`}
                >
                  <span>{isAr ? 'القناة المباشرة' : 'Channel'}</span>
                  <Radio className="w-3.5 h-3.5" />
                </div>

                <div className="flex relative" style={{ width: `${totalTimelineWidthPx}px` }}>
                  {timeSlots.map((slotMs) => (
                    <div
                      key={slotMs}
                      style={{ width: `${30 * PIXELS_PER_MINUTE}px` }}
                      className={`px-2.5 py-3 text-[11px] font-mono font-bold border-r shrink-0 ${
                        isDark
                          ? 'border-slate-800/80 text-slate-300'
                          : 'border-amber-200/70 text-slate-700'
                      }`}
                    >
                      {formatSlotClock(slotMs)}
                    </div>
                  ))}
                </div>
              </div>

              {/* خط الوقت الحي الممتد عمودياً */}
              {nowOffsetPx >= 0 && (
                <div
                  style={{ left: `${200 + nowOffsetPx}px` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-500 z-10 pointer-events-none shadow-[0_0_10px_#F59E0B]"
                >
                  <span className="inline-block -translate-x-1/2 px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-black">
                    LIVE
                  </span>
                </div>
              )}

              {/* صفوف القنوات والبرامج */}
              {filteredChannels.map((ch) => {
                const sid = String(ch.stream_id ?? ch.id);
                const programs = (epgMap[sid] || []).filter(
                  (p) => p.endMs > windowStartMs && p.startMs < windowEndMs
                );

                return (
                  <div
                    key={sid}
                    className={`flex border-b last:border-b-0 ${
                      isDark ? 'border-slate-800/70' : 'border-amber-100'
                    }`}
                  >
                    {/* خلية القناة الثابتة */}
                    <div
                      dir={isAr ? 'rtl' : 'ltr'}
                      className={`w-[200px] shrink-0 sticky left-0 z-20 p-2.5 border-r flex items-center justify-between gap-2 ${
                        isDark
                          ? 'bg-slate-900 border-slate-800'
                          : 'bg-white border-amber-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold truncate">{ch.name}</div>
                        <span className="text-[10px] text-amber-500 font-semibold">HD • مباشر</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onPlayChannel(ch, filteredChannels)}
                        title={isAr ? 'تشغيل القناة' : 'Play Channel'}
                        className="tv-focusable p-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 shrink-0 transition"
                      >
                        <Play className="w-3.5 h-3.5 fill-slate-950" />
                      </button>
                    </div>

                    {/* شريط قوالب البرامج الزمنية */}
                    <div
                      className="relative h-18"
                      style={{ width: `${totalTimelineWidthPx}px`, height: '72px' }}
                    >
                      {programs.map((prog) => {
                        const clampedStart = Math.max(prog.startMs, windowStartMs);
                        const clampedEnd = Math.min(prog.endMs, windowEndMs);
                        const leftPx = ((clampedStart - windowStartMs) / 60000) * PIXELS_PER_MINUTE;
                        const widthPx = Math.max(
                          44,
                          ((clampedEnd - clampedStart) / 60000) * PIXELS_PER_MINUTE - 4
                        );
                        const isLiveNow = nowMs >= prog.startMs && nowMs < prog.endMs;
                        const hasReminder = Boolean(reminders[prog.id]);
                        const livePct = isLiveNow
                          ? Math.min(
                              100,
                              Math.max(
                                4,
                                Math.round(
                                  ((nowMs - prog.startMs) / (prog.endMs - prog.startMs)) * 100
                                )
                              )
                            )
                          : 0;

                        return (
                          <button
                            key={prog.id}
                            type="button"
                            dir={isAr ? 'rtl' : 'ltr'}
                            onClick={() => setSelectedProgram({ program: prog, channel: ch })}
                            style={{ left: `${leftPx + 2}px`, width: `${widthPx}px` }}
                            className={`tv-focusable absolute top-1.5 bottom-1.5 rounded-xl px-2.5 py-1.5 text-right border overflow-hidden flex flex-col justify-between transition focus-visible:ring-2 ring-amber-500 ${
                              isLiveNow
                                ? 'bg-amber-500/20 border-amber-500 text-amber-300 shadow-sm'
                                : isDark
                                ? 'bg-slate-950/75 border-slate-800 hover:border-slate-600 text-slate-200'
                                : 'bg-amber-50/70 border-amber-200 hover:border-amber-400 text-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-extrabold truncate">{prog.title}</span>
                              {hasReminder && <BellRing className="w-3 h-3 text-amber-400 shrink-0" />}
                            </div>

                            <div className="flex items-center justify-between gap-1 text-[10px] opacity-75">
                              <span className="truncate font-mono">
                                {formatSlotClock(prog.startMs)} - {formatSlotClock(prog.endMs)}
                              </span>
                              {isLiveNow && (
                                <span className="px-1.5 rounded bg-amber-500 text-slate-950 font-extrabold text-[9px]">
                                  الآن
                                </span>
                              )}
                            </div>

                            {isLiveNow && (
                              <div className="h-1 w-full bg-black/40 rounded-full overflow-hidden">
                                <div
                                  style={{ width: `${livePct}%` }}
                                  className="h-full bg-amber-500 rounded-full"
                                />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* نافذة تفاصيل البرنامج المحدد وخيارات المشاهدة أو الأرشيف أو التذكير */}
      {selectedProgram && (
        <div
          onClick={() => setSelectedProgram(null)}
          className="fixed inset-0 z-50 bg-black/75  flex items-center justify-center p-4"
        >
          <div
            dir={isAr ? 'rtl' : 'ltr'}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-lg rounded-3xl border p-6 shadow-2xl space-y-4 ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-amber-200 text-slate-900'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-xs font-extrabold text-amber-500">
                  {selectedProgram.channel.name}
                </span>
                <h3 className="text-lg font-extrabold mt-0.5">
                  {selectedProgram.program.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProgram(null)}
                className="p-2 rounded-xl bg-amber-500/15 text-amber-500 hover:bg-amber-500 hover:text-slate-950 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs text-amber-400 font-semibold">
              <Clock className="w-4 h-4" />
              <span className="font-mono">
                {formatSlotClock(selectedProgram.program.startMs)} —{' '}
                {formatSlotClock(selectedProgram.program.endMs)}
              </span>
              <span>
                ({Math.round((selectedProgram.program.endMs - selectedProgram.program.startMs) / 60000)}{' '}
                دقيقة)
              </span>
            </div>

            <p className="text-xs sm:text-sm opacity-85 leading-relaxed">
              {selectedProgram.program.description || 'لا يوجد وصف إضافي مسجل لهذا البرنامج من المصدر.'}
            </p>

            <div className="flex flex-wrap gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  const ch = selectedProgram.channel;
                  setSelectedProgram(null);
                  onPlayChannel(ch, filteredChannels);
                }}
                className="flex-1 py-3 px-4 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                <span>مشاهدة القناة الآن</span>
              </button>

              {selectedProgram.program.endMs <= nowMs && selectedProgram.program.hasArchive && (
                <button
                  type="button"
                  onClick={() => {
                    const catchupItem = buildCatchupPlaybackItem(
                      profile,
                      selectedProgram.channel,
                      selectedProgram.program
                    );
                    setSelectedProgram(null);
                    onPlayChannel(catchupItem, filteredChannels);
                  }}
                  className="py-3 px-4 rounded-2xl border border-amber-500/40 text-amber-400 hover:bg-amber-500/15 font-extrabold text-xs flex items-center justify-center gap-1.5"
                >
                  <History className="w-4 h-4" />
                  <span>تشغيل من الأرشيف (Catch-up)</span>
                </button>
              )}

              {selectedProgram.program.startMs > nowMs && (
                <button
                  type="button"
                  onClick={() => {
                    const nextMap = toggleEpgReminder(
                      selectedProgram.program,
                      selectedProgram.channel
                    );
                    setReminders({ ...nextMap });
                  }}
                  className={`py-3 px-4 rounded-2xl border font-extrabold text-xs flex items-center justify-center gap-1.5 transition ${
                    reminders[selectedProgram.program.id]
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
                      : 'border-amber-500/40 text-amber-400 hover:bg-amber-500/15'
                  }`}
                >
                  {reminders[selectedProgram.program.id] ? (
                    <>
                      <BellRing className="w-4 h-4" />
                      <span>تم تفعيل التذكير ✓</span>
                    </>
                  ) : (
                    <>
                      <Bell className="w-4 h-4" />
                      <span>تذكير بموعد البرنامج</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
