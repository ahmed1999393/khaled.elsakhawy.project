/**
 * AR TV Player v8.0.0 — Full Live Channel List Overlay (In-Player)
 * src/components/ChannelListOverlay.jsx
 *
 * - Opens over active live playback without pausing or reloading the video.
 * - Displays the FULL channelList (no 60-item cap) using windowed rendering for 60fps TV performance.
 * - Supports category filtering when category metadata is present on channels.
 * - Marks the currently playing channel clearly, focuses it on open, and scrolls it into view.
 * - Traps D-Pad focus inside role="dialog" / data-tv-modal="true".
 * - Selecting another channel switches playback and closes the overlay; selecting current channel closes without restart.
 * - Pressing Back closes the overlay and returns focus to the trigger button in Player.jsx.
 * - Minimum 20px typography at 1920x1080.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Radio, X, ListVideo, ChevronUp, ChevronDown } from 'lucide-react';
import { focusElementNow } from '../lib/tvRemoteNav';

const WINDOW_SIZE = 32;
const WINDOW_STEP = 16;

function getChannelId(ch) {
  return String(ch?.stream_id ?? ch?.id ?? ch?.name ?? '');
}

export default function ChannelListOverlay({
  isOpen,
  channelList = [],
  currentChannel = null,
  lang = 'ar',
  onSelectChannel,
  onClose,
}) {
  const isAr = lang !== 'en';
  const currentId = getChannelId(currentChannel);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [windowStart, setWindowStart] = useState(0);
  const itemRefs = useRef(new Map());

  const categories = useMemo(() => {
    const map = new Map();
    for (const ch of channelList) {
      const cid = String(ch?.category_id || '').trim();
      const cname = String(ch?.category_name || '').trim();
      if (cid && !map.has(cid)) {
        map.set(cid, cname || `${isAr ? 'تصنيف' : 'Category'} ${cid}`);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [channelList, isAr]);

  const filteredChannels = useMemo(() => {
    if (selectedCategory === 'all') return channelList;
    return channelList.filter((ch) => String(ch?.category_id || '') === selectedCategory);
  }, [channelList, selectedCategory]);

  // Center the initial window around the currently playing channel when opened
  useEffect(() => {
    if (!isOpen) return;
    setSelectedCategory('all');
    const idx = channelList.findIndex((ch) => getChannelId(ch) === currentId);
    const start = idx >= 0 ? Math.max(0, idx - Math.floor(WINDOW_SIZE / 2)) : 0;
    setWindowStart(start);

    const timer = setTimeout(() => {
      const targetEl =
        itemRefs.current.get(currentId) ||
        document.querySelector('[data-channel-overlay-item="true"]');
      if (targetEl) focusElementNow(targetEl);
    }, 60);
    return () => clearTimeout(timer);
  }, [isOpen, currentId, channelList]);

  useEffect(() => {
    if (!isOpen) return;
    setWindowStart(0);
  }, [selectedCategory, isOpen]);

  if (!isOpen) return null;

  const visibleEnd = Math.min(filteredChannels.length, windowStart + WINDOW_SIZE);
  const visibleChannels = filteredChannels.slice(windowStart, visibleEnd);
  const hasPrevWindow = windowStart > 0;
  const hasNextWindow = visibleEnd < filteredChannels.length;

  const handleChoose = (ch) => {
    if (getChannelId(ch) === currentId) {
      onClose?.();
      return;
    }
    onSelectChannel?.(ch);
    onClose?.();
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'قائمة القنوات الكاملة' : 'Full Channel List'}
      data-tv-modal="true"
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-y-4 right-4 z-40 w-full max-w-xl rounded-3xl bg-[#0a0f1f] border-2 border-amber-400/60 shadow-2xl flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-white/15 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <ListVideo className="w-7 h-7 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-2xl font-black text-white truncate">
              {isAr ? 'قائمة القنوات' : 'Channel List'}
            </h3>
            <div className="text-xl text-amber-300 font-bold">
              {filteredChannels.length} {isAr ? 'قناة' : 'Channels'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={isAr ? 'إغلاق قائمة القنوات' : 'Close Channel List'}
          className="tv-focusable px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/25 text-white text-xl font-bold flex items-center gap-2 focus:ring-4 focus:ring-amber-400"
        >
          <X className="w-6 h-6" />
          <span>{isAr ? 'إغلاق' : 'Close'}</span>
        </button>
      </div>

      {/* Optional Categories Strip */}
      {categories.length > 1 && (
        <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2 overflow-x-auto ar-scroll shrink-0">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`tv-focusable shrink-0 px-4 py-2 rounded-xl text-xl font-bold border transition ${
              selectedCategory === 'all'
                ? 'bg-amber-500 text-slate-950 border-amber-300'
                : 'bg-white/10 text-white border-white/15 hover:bg-white/20'
            }`}
          >
            {isAr ? 'الكل' : 'All'}
          </button>
          {categories.slice(0, 20).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`tv-focusable shrink-0 px-4 py-2 rounded-xl text-xl font-bold border transition ${
                selectedCategory === cat.id
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : 'bg-white/10 text-white border-white/15 hover:bg-white/20'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {/* Windowed Channel List */}
      <div className="flex-1 overflow-y-auto ar-scroll p-4 space-y-2">
        {hasPrevWindow && (
          <button
            type="button"
            onClick={() => setWindowStart((s) => Math.max(0, s - WINDOW_STEP))}
            className="tv-focusable w-full py-3 px-4 rounded-2xl bg-cyan-500/20 hover:bg-cyan-500 hover:text-slate-950 border border-cyan-400/50 text-cyan-200 text-xl font-black flex items-center justify-center gap-2"
          >
            <ChevronUp className="w-6 h-6" />
            <span>{isAr ? `عرض القنوات السابقة (${windowStart})` : `Previous Channels (${windowStart})`}</span>
          </button>
        )}

        {visibleChannels.map((ch, idx) => {
          const cid = getChannelId(ch);
          const isCurrent = cid === currentId;
          const absoluteNumber = windowStart + idx + 1;
          return (
            <button
              key={`${cid}-${absoluteNumber}`}
              ref={(node) => {
                if (node) itemRefs.current.set(cid, node);
                else itemRefs.current.delete(cid);
              }}
              type="button"
              data-channel-overlay-item="true"
              data-tv-autofocus={isCurrent ? 'true' : undefined}
              onClick={() => handleChoose(ch)}
              className={`tv-focusable w-full text-right px-4 py-3.5 rounded-2xl text-xl font-bold flex items-center justify-between gap-3 border-2 transition focus:ring-4 focus:ring-white ${
                isCurrent
                  ? 'bg-amber-500 text-slate-950 border-white font-black'
                  : 'bg-white/5 hover:bg-white/15 text-white border-white/10'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono text-xl opacity-80 shrink-0">#{absoluteNumber}</span>
                <span className="truncate">{ch.name}</span>
              </div>
              {isCurrent && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-950/20 text-slate-950 text-xl font-black shrink-0">
                  <Radio className="w-5 h-5 animate-pulse" />
                  <span>{isAr ? 'تعمل الآن' : 'Playing'}</span>
                </span>
              )}
            </button>
          );
        })}

        {hasNextWindow && (
          <button
            type="button"
            onClick={() => setWindowStart((s) => Math.min(filteredChannels.length - WINDOW_SIZE, s + WINDOW_STEP))}
            className="tv-focusable w-full py-3 px-4 rounded-2xl bg-cyan-500/20 hover:bg-cyan-500 hover:text-slate-950 border border-cyan-400/50 text-cyan-200 text-xl font-black flex items-center justify-center gap-2"
          >
            <ChevronDown className="w-6 h-6" />
            <span>
              {isAr
                ? `عرض القنوات التالية (${filteredChannels.length - visibleEnd} متبقي)`
                : `Next Channels (${filteredChannels.length - visibleEnd} more)`}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
